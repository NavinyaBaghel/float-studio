import { v4 as uuidv4 } from 'uuid';
import { FLOAT_MODEL_ID } from './providers/base';
import { runHeadlessAgentLoop } from './agent/unifiedAgentLoop';
import { runCommandCaptured } from './terminal/terminalService';
import { workspaceFs } from './fs/workspaceFs';

export interface EvalTask {
  id: string;
  name: string;
  description: string;
  category: string;
  prompt: string;
  projectId: string;
  expectedBehavior: string;
  validationMethod: string;
  difficulty: string;
  createdAt: number;
}

export interface EvalRun {
  id: string;
  taskId: string;
  modelId: string;
  providerId: string;
  agentId: string;
  snapshotId: string;
  status: string;
  startedAt: number;
  completedAt?: number;
  duration?: number;
  score?: number;
  metrics?: any;
  errors?: string[];
  activity?: any[];
}

class EvalEngine {
  private tasks: EvalTask[] = [];
  private runs: EvalRun[] = [];

  createTask(task: Omit<EvalTask, 'id' | 'createdAt'>) {
    const newTask = { ...task, id: uuidv4(), createdAt: Date.now() };
    this.tasks.push(newTask);
    return newTask;
  }

  getTasks() {
    return this.tasks;
  }

  async runEval(taskId: string, _modelId?: string, agentId = 'main-agent', _providerId = 'google', apiKey?: string) {
    const task = this.tasks.find((t) => t.id === taskId);
    const run: EvalRun = {
      id: uuidv4(),
      taskId,
      modelId: FLOAT_MODEL_ID,
      providerId: 'google',
      agentId,
      snapshotId: 'snap-' + uuidv4(),
      status: 'Running',
      startedAt: Date.now(),
      activity: [{ type: 'info', message: `Evaluation started with ${FLOAT_MODEL_ID}` }],
    };
    this.runs.push(run);

    setTimeout(() => {
      void this.executeRun(run.id, task, apiKey);
    }, 0);

    return run;
  }

  private async executeRun(runId: string, task?: EvalTask, apiKey?: string) {
    const run = this.runs.find((r) => r.id === runId);
    if (!run) return;

    try {
      if (!task) {
        throw new Error(`Evaluation task "${run.taskId}" not found.`);
      }

      run.activity?.push({ type: 'info', message: `Dispatching prompt to ${FLOAT_MODEL_ID}...` });

      const result = await runHeadlessAgentLoop({
        provider: 'google',
        model: FLOAT_MODEL_ID,
        prompt: `${task.prompt}\n\nExpected behavior: ${task.expectedBehavior || 'Accurate engineering output.'}`,
        apiKey,
        autoRunCommands: false,
        onEvent: (ev) => {
          run.activity?.push({ type: 'info', message: ev.message || ev.type });
        },
      });

      run.activity?.push({ type: 'info', message: `Running workspace validation (${task.validationMethod || 'Lint/TSC'})...` });
      const tscCheck = await runCommandCaptured('npx tsc --noEmit', workspaceFs.getRoot(), 30000);
      const passedTsc = tscCheck.exitCode === 0;
      const hasOutput = Boolean(result.text?.trim() || result.changeSet?.changes?.length);

      const score = passedTsc && hasOutput ? 100 : hasOutput ? 65 : 0;
      run.status = score >= 80 ? 'Completed' : 'Failed';
      run.score = score;
      run.completedAt = Date.now();
      run.duration = Number(((run.completedAt - run.startedAt) / 1000).toFixed(2));
      run.metrics = {
        taskCompletion: hasOutput ? 100 : 0,
        buildPassed: passedTsc ? 100 : 0,
        typeErrors: passedTsc ? 0 : 1,
        latency: run.duration,
      };
      if (!passedTsc) {
        run.errors = [tscCheck.stderr || tscCheck.stdout || 'TypeScript check failed'];
      }
      run.activity?.push({ type: 'success', message: `Evaluation ${run.status} (Score: ${score})` });
    } catch (err: any) {
      run.status = 'Failed';
      run.score = 0;
      run.errors = [err?.message || 'Evaluation execution failed'];
      run.completedAt = Date.now();
      run.duration = Number(((run.completedAt - run.startedAt) / 1000).toFixed(2));
      run.activity?.push({ type: 'error', message: err?.message || 'Evaluation failed' });
    }
  }

  getRun(id: string) {
    return this.runs.find((r) => r.id === id);
  }

  getRuns() {
    return this.runs;
  }
}

export const evalEngine = new EvalEngine();
