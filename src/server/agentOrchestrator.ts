import { execFile } from 'child_process';
import { promisify } from 'util';
import crypto from 'crypto';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { workspaceFs, WorkspaceFS } from './fs/workspaceFs';
import { runHeadlessAgentLoop } from './agent/unifiedAgentLoop';
import { FLOAT_MODEL_ID } from './providers/base';

export interface SandboxRunner {
  readonly mode: 'local-worktree' | 'cloud-webhook';
  execute(taskId: string, task: any, signal: AbortSignal): Promise<void>;
}

const execFileAsync = promisify(execFile);

export class AgentOrchestrator {
  private tasks = new Map<string, any>();
  private events = new Map<string, any[]>();
  private controllers = new Map<string, AbortController>();
  private taskApiKeys = new Map<string, string>();

  private async runGit(args: string[], cwd: string): Promise<string> {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  }

  async createWorktree(taskId: string): Promise<{
    worktreePath: string;
    branch: string;
    isGitWorktree: boolean;
  }> {
    const root = workspaceFs.getRoot();
    const shortId = taskId.slice(0, 8);
    const branch = `float/agent-${shortId}`;
    const worktreesRoot = path.join(root, '.float-worktrees');
    const worktreePath = path.join(worktreesRoot, shortId);

    await fs.mkdir(worktreesRoot, { recursive: true });

    try {
      // Check if repo has a valid HEAD commit for git worktree
      await this.runGit(['rev-parse', '--verify', 'HEAD'], root);
      await this.runGit(['worktree', 'add', '-b', branch, worktreePath, 'HEAD'], root);
      return { worktreePath, branch, isGitWorktree: true };
    } catch {
      // Fallback for fresh/uncommitted repos: isolated workspace copy excluding heavy folders
      await fs.mkdir(worktreePath, { recursive: true });
      const entries = await fs.readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (['node_modules', '.git', 'dist', '.float-worktrees', 'code-oss', '.firebase'].includes(entry.name)) {
          continue;
        }
        await fs.cp(path.join(root, entry.name), path.join(worktreePath, entry.name), {
          recursive: true,
        });
      }
      return { worktreePath, branch: `sandbox-${shortId}`, isGitWorktree: false };
    }
  }

  async cleanupWorktree(task: any): Promise<void> {
    if (!task?.worktreePath) return;
    const root = workspaceFs.getRoot();
    if (task.isGitWorktree) {
      try {
        await this.runGit(['worktree', 'remove', '--force', task.worktreePath], root);
      } catch {
        // Fallback cleanup
      }
      if (task.branch) {
        try {
          await this.runGit(['branch', '-D', task.branch], root);
        } catch {
          // Ignore
        }
      }
    }
    if (fsSync.existsSync(task.worktreePath)) {
      await fs.rm(task.worktreePath, { recursive: true, force: true }).catch(() => {});
    }
  }

  createTask(taskData: any, apiKey?: string) {
    const taskId = uuidv4();
    const { apiKey: _ignored, ...cleanData } = taskData || {};
    const task = {
      ...cleanData,
      modelId: FLOAT_MODEL_ID,
      id: taskId,
      status: 'QUEUED',
      progress: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (apiKey) {
      this.taskApiKeys.set(taskId, apiKey);
    }
    this.tasks.set(taskId, task);
    this.events.set(taskId, [
      {
        id: uuidv4(),
        taskId,
        agentId: task.assignedAgentId,
        type: 'task_started',
        message: `Task queued for isolated sandbox execution (${FLOAT_MODEL_ID})`,
        timestamp: Date.now(),
      },
    ]);

    void this.processTask(taskId);
    return task;
  }

  private async runLocalWorktreeRunner(taskId: string, task: any, controller: AbortController): Promise<void> {
    this.updateTaskStatus(taskId, 'PLANNING', 15);
    this.logEvent(taskId, 'agent_started', 'Provisioning isolated git worktree sandbox...');

    const { worktreePath, branch, isGitWorktree } = await this.createWorktree(taskId);
    task.worktreePath = worktreePath;
    task.branch = branch;
    task.isGitWorktree = isGitWorktree;
    this.tasks.set(taskId, task);

    if (controller.signal.aborted) return;

    this.updateTaskStatus(taskId, 'EXECUTING', 40);
    this.logEvent(taskId, 'agent_progress', `Worktree ready on branch ${branch}. Running ${FLOAT_MODEL_ID}...`);

    const promptText = `${task.name ? `Task: ${task.name}\n` : ''}${task.description || ''}`;

    const result = await runHeadlessAgentLoop({
      provider: 'google',
      model: FLOAT_MODEL_ID,
      prompt: promptText,
      cwd: worktreePath,
      apiKey: this.taskApiKeys.get(taskId),
      autoRunCommands: true,
      signal: controller.signal,
      onEvent: (ev) => {
        this.logEvent(taskId, ev.type, ev.message || ev.type);
      },
    });

    if (controller.signal.aborted) return;

    // Materialize proposed changes directly inside the isolated worktree
    if (result.changeSet?.changes?.length) {
      this.updateTaskStatus(taskId, 'VALIDATING', 80);
      this.logEvent(taskId, 'validation_started', `Applying ${result.changeSet.changes.length} file changes to worktree...`);
      const wtFs = new WorkspaceFS(worktreePath, { watch: false });
      for (const ch of result.changeSet.changes) {
        if (ch.operation === 'delete') {
          await wtFs.deleteEntry(ch.path).catch(() => {});
        } else {
          await wtFs.writeFile(ch.path, ch.proposedContent || '');
        }
      }
      task.changeSet = result.changeSet;
    }

    // Capture real git diff from worktree if git-backed
    if (isGitWorktree) {
      try {
        await this.runGit(['add', '-A'], worktreePath);
        const diff = await this.runGit(['diff', '--cached'], worktreePath);
        task.diff = diff;
      } catch {
        task.diff = '';
      }
    }

    task.summary = result.text;
    this.updateTaskStatus(taskId, 'COMPLETED', 100);
    this.logEvent(taskId, 'task_completed', `Completed in isolated branch ${branch}. Ready to review or merge.`);
  }

  private async runCloudWebhookRunner(taskId: string, task: any, controller: AbortController): Promise<void> {
    const endpoint = process.env.FLOAT_CLOUD_RUNNER_URL?.trim();
    if (!endpoint) {
      throw new Error(
        'FLOAT_CLOUD_RUNNER_URL is not configured. Set FLOAT_CLOUD_RUNNER_URL in .env to dispatch tasks to a remote cloud runner, or use Local Worktree mode.'
      );
    }

    this.updateTaskStatus(taskId, 'PLANNING', 15);
    this.logEvent(taskId, 'agent_started', `Dispatching task to cloud runner ${endpoint}...`);

    let remoteOrigin = '';
    try {
      remoteOrigin = (await this.runGit(['remote', 'get-url', 'origin'], workspaceFs.getRoot())).trim();
    } catch {
      remoteOrigin = '';
    }

    const bodyJson = JSON.stringify({
      taskId,
      name: task.name,
      description: task.description,
      modelId: task.modelId,
      repoUrl: remoteOrigin,
      callbackPath: `/api/agents/tasks/${taskId}/webhook`,
    });

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const secret = process.env.FLOAT_CLOUD_RUNNER_SECRET?.trim();
    if (secret) {
      headers['x-float-signature'] = crypto
        .createHmac('sha256', secret)
        .update(bodyJson)
        .digest('hex');
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: bodyJson,
      signal: controller.signal,
    });

    if (!res.ok) {
      const msg = await res.text().catch(() => res.statusText);
      throw new Error(`Cloud runner returned HTTP ${res.status}: ${msg}`);
    }

    task.branch = `cloud/${taskId.slice(0, 8)}`;
    this.updateTaskStatus(taskId, 'EXECUTING', 35);
    this.logEvent(taskId, 'agent_progress', `Cloud worker accepted job (${task.branch}). Awaiting webhook callback...`);
  }

  private createRunner(runnerMode?: string): SandboxRunner {
    if (runnerMode === 'cloud') {
      return {
        mode: 'cloud-webhook',
        execute: (taskId, task, signal) => {
          const ctrl = this.controllers.get(taskId) || new AbortController();
          if (signal.aborted) ctrl.abort();
          return this.runCloudWebhookRunner(taskId, task, ctrl);
        },
      };
    }
    return {
      mode: 'local-worktree',
      execute: (taskId, task, signal) => {
        const ctrl = this.controllers.get(taskId) || new AbortController();
        if (signal.aborted) ctrl.abort();
        return this.runLocalWorktreeRunner(taskId, task, ctrl);
      },
    };
  }

  ingestWebhookEvent(
    taskId: string,
    payload: {
      status?: string;
      progress?: number;
      eventType?: string;
      message?: string;
      diff?: string;
      summary?: string;
      changes?: any[];
    }
  ) {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error('Task not found');

    if (typeof payload.diff === 'string') task.diff = payload.diff;
    if (typeof payload.summary === 'string') task.summary = payload.summary;
    if (Array.isArray(payload.changes)) {
      task.changeSet = {
        id: task.changeSet?.id || uuidv4(),
        description: task.description || task.name || 'Cloud agent changes',
        status: 'pending',
        changes: payload.changes,
      };
    }
    this.tasks.set(taskId, task);

    if (payload.status) {
      this.updateTaskStatus(taskId, payload.status, payload.progress);
    } else if (payload.progress !== undefined) {
      this.updateTaskStatus(taskId, task.status, payload.progress);
    }

    if (payload.message || payload.eventType) {
      this.logEvent(taskId, payload.eventType || 'agent_progress', payload.message || payload.eventType || 'Webhook update');
    }

    return this.tasks.get(taskId);
  }

  private async processTask(taskId: string) {
    const task = this.tasks.get(taskId);
    if (!task || task.status === 'CANCELLED') return;

    const controller = new AbortController();
    this.controllers.set(taskId, controller);

    try {
      const runner = this.createRunner(task.runnerMode);
      await runner.execute(taskId, task, controller.signal);
    } catch (err: any) {
      const errMessage = err?.message || 'Sandbox agent execution failed';
      if (controller.signal.aborted || this.tasks.get(taskId)?.status === 'CANCELLED') {
        this.logEvent(taskId, 'failed', 'Task cancelled.');
      } else {
        const current = this.tasks.get(taskId);
        if (current) {
          current.error = errMessage;
          this.tasks.set(taskId, current);
        }
        this.updateTaskStatus(taskId, 'FAILED', 100);
        this.logEvent(taskId, 'failed', errMessage);
      }
      await this.cleanupWorktree(task);
    } finally {
      this.controllers.delete(taskId);
      this.taskApiKeys.delete(taskId);
    }
  }

  async mergeTask(taskId: string): Promise<{ mergedFiles: number }> {
    const task = this.tasks.get(taskId);
    if (!task) throw new Error('Task not found');

    let mergedFiles = 0;
    const changes = task.changeSet?.changes || [];
    for (const ch of changes) {
      if (ch.operation === 'delete') {
        await workspaceFs.deleteEntry(ch.path);
      } else {
        await workspaceFs.writeFile(ch.path, ch.proposedContent || '');
      }
      mergedFiles++;
    }

    task.merged = true;
    this.tasks.set(taskId, task);
    await this.cleanupWorktree(task);
    this.logEvent(taskId, 'task_completed', `Merged ${mergedFiles} file(s) into main workspace.`);
    return { mergedFiles };
  }

  async discardTask(taskId: string): Promise<void> {
    const task = this.tasks.get(taskId);
    if (!task) return;
    const ctrl = this.controllers.get(taskId);
    if (ctrl) ctrl.abort();
    await this.cleanupWorktree(task);
    task.status = 'CANCELLED';
    this.tasks.set(taskId, task);
  }

  updateTaskStatus(taskId: string, status: string, progress?: number) {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = status;
      if (progress !== undefined) task.progress = Math.max(task.progress, progress);
      task.updatedAt = Date.now();
      this.tasks.set(taskId, task);
    }
  }

  logEvent(taskId: string, type: string, message: string, payload?: any) {
    const task = this.tasks.get(taskId);
    const event = {
      id: uuidv4(),
      taskId,
      agentId: task?.assignedAgentId,
      type,
      message,
      timestamp: Date.now(),
      payload,
    };
    if (!this.events.has(taskId)) {
      this.events.set(taskId, []);
    }
    this.events.get(taskId)?.push(event);
  }

  getTask(taskId: string) {
    return this.tasks.get(taskId);
  }

  getTasks() {
    return Array.from(this.tasks.values());
  }

  getEvents(taskId: string) {
    return this.events.get(taskId) || [];
  }

  getAllEvents() {
    const all: any[] = [];
    for (const taskEvents of this.events.values()) {
      all.push(...taskEvents);
    }
    return all.sort((a, b) => a.timestamp - b.timestamp);
  }
}

export const orchestrator = new AgentOrchestrator();

export function setupAgentOrchestratorRoutes(app: any, resolveKey?: (req: any) => string | undefined) {
  app.post('/api/agents/tasks', (req: any, res: any) => {
    const task = orchestrator.createTask(req.body, resolveKey?.(req));
    res.json(task);
  });

  app.get('/api/agents/tasks/:id', (req: any, res: any) => {
    const task = orchestrator.getTask(req.params.id);
    if (task) res.json(task);
    else res.status(404).json({ error: 'Not found' });
  });

  app.get('/api/agents/tasks', (_req: any, res: any) => {
    res.json(orchestrator.getTasks());
  });

  app.get('/api/agents/events', (_req: any, res: any) => {
    res.json(orchestrator.getAllEvents());
  });

  app.get('/api/agents/tasks/:id/events', (req: any, res: any) => {
    res.json(orchestrator.getEvents(req.params.id));
  });

  app.post('/api/agents/tasks/:id/merge', async (req: any, res: any) => {
    try {
      const result = await orchestrator.mergeTask(req.params.id);
      res.json({ success: true, ...result });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  app.post('/api/agents/tasks/:id/discard', async (req: any, res: any) => {
    await orchestrator.discardTask(req.params.id);
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/pause', (req: any, res: any) => {
    orchestrator.updateTaskStatus(req.params.id, 'PAUSED');
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/resume', (req: any, res: any) => {
    orchestrator.updateTaskStatus(req.params.id, 'QUEUED');
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/cancel', async (req: any, res: any) => {
    await orchestrator.discardTask(req.params.id);
    res.json({ success: true });
  });

  app.post('/api/agents/tasks/:id/webhook', (req: any, res: any) => {
    const secret = process.env.FLOAT_CLOUD_RUNNER_SECRET?.trim();
    if (secret) {
      const provided = String(req.headers['x-float-signature'] || '');
      const expected = crypto
        .createHmac('sha256', secret)
        .update(JSON.stringify(req.body || {}))
        .digest('hex');
      const a = Buffer.from(provided);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Invalid webhook signature' });
        return;
      }
    }
    try {
      const updated = orchestrator.ingestWebhookEvent(req.params.id, req.body || {});
      res.json({ success: true, task: updated });
    } catch (err: any) {
      res.status(404).json({ error: err.message || 'Task not found' });
    }
  });
}
