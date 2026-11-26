import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { workspaceFs, WorkspaceFS } from './fs/workspaceFs';
import { runHeadlessAgentLoop } from './agent/unifiedAgentLoop';

const execFileAsync = promisify(execFile);

function resolveProviderFromModel(modelId?: string): {
  provider: 'google' | 'openai' | 'anthropic' | 'xai';
  model: string;
} {
  const m = modelId || 'gemini-3.5-flash';
  if (m === 'auto' || m === 'composer') return { provider: 'google', model: 'gemini-3.5-flash' };
  if (m.includes('claude')) {
    if (process.env.ANTHROPIC_API_KEY) return { provider: 'anthropic', model: m };
    return { provider: 'google', model: 'gemini-3.5-flash' };
  }
  if (m.includes('gpt')) {
    if (process.env.OPENAI_API_KEY) return { provider: 'openai', model: m };
    return { provider: 'google', model: 'gemini-3.5-flash' };
  }
  if (m.includes('grok')) {
    if (process.env.XAI_API_KEY) return { provider: 'xai', model: m };
    return { provider: 'google', model: 'gemini-3.5-flash' };
  }
  return { provider: 'google', model: m };
}

export class AgentOrchestrator {
  private tasks = new Map<string, any>();
  private events = new Map<string, any[]>();
  private controllers = new Map<string, AbortController>();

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

  createTask(taskData: any) {
    const taskId = uuidv4();
    const task = {
      ...taskData,
      id: taskId,
      status: 'QUEUED',
      progress: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.tasks.set(taskId, task);
    this.events.set(taskId, [
      {
        id: uuidv4(),
        taskId,
        agentId: task.assignedAgentId,
        type: 'task_started',
        message: `Task queued for isolated sandbox execution (${task.assignedAgentId || 'agent'})`,
        timestamp: Date.now(),
      },
    ]);

    void this.processTask(taskId);
    return task;
  }

  private async processTask(taskId: string) {
    const task = this.tasks.get(taskId);
    if (!task || task.status === 'CANCELLED') return;

    const controller = new AbortController();
    this.controllers.set(taskId, controller);

    try {
      this.updateTaskStatus(taskId, 'PLANNING', 15);
      this.logEvent(taskId, 'agent_started', 'Provisioning isolated git worktree sandbox...');

      const { worktreePath, branch, isGitWorktree } = await this.createWorktree(taskId);
      task.worktreePath = worktreePath;
      task.branch = branch;
      task.isGitWorktree = isGitWorktree;
      this.tasks.set(taskId, task);

      if (controller.signal.aborted) return;

      this.updateTaskStatus(taskId, 'EXECUTING', 40);
      this.logEvent(taskId, 'agent_progress', `Worktree ready on branch ${branch}. Running AI agent...`);

      const { provider, model } = resolveProviderFromModel(task.modelId);
      const promptText = `${task.name ? `Task: ${task.name}\n` : ''}${task.description || ''}`;

      const result = await runHeadlessAgentLoop({
        provider,
        model,
        prompt: promptText,
        cwd: worktreePath,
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
    } catch (err: any) {
      if (controller.signal.aborted || this.tasks.get(taskId)?.status === 'CANCELLED') {
        this.logEvent(taskId, 'failed', 'Task cancelled.');
      } else {
        this.updateTaskStatus(taskId, 'FAILED', 100);
        this.logEvent(taskId, 'failed', err?.message || 'Worktree agent execution failed');
      }
    } finally {
      this.controllers.delete(taskId);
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

export function setupAgentOrchestratorRoutes(app: any) {
  app.post('/api/agents/tasks', (req: any, res: any) => {
    const task = orchestrator.createTask(req.body);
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
}
