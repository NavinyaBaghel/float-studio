import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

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
  
  constructor() {
    // Basic in-memory store
  }

  createTask(task: Omit<EvalTask, 'id' | 'createdAt'>) {
    const newTask = { ...task, id: uuidv4(), createdAt: Date.now() };
    this.tasks.push(newTask);
    return newTask;
  }

  getTasks() {
    return this.tasks;
  }

  async runEval(taskId: string, modelId: string, agentId: string, providerId: string) {
    const run: EvalRun = {
      id: uuidv4(),
      taskId,
      modelId,
      agentId,
      providerId,
      snapshotId: 'snap-' + uuidv4(),
      status: 'Running',
      startedAt: Date.now(),
      activity: [{ type: 'info', message: 'Evaluation started' }]
    };
    this.runs.push(run);

    // Simulate async evaluation process in background
    setTimeout(() => {
      const task = this.tasks.find(t => t.id === taskId);
      this.executeRun(run.id, task);
    }, 0);

    return run;
  }

  private async executeRun(runId: string, task?: EvalTask) {
    const run = this.runs.find(r => r.id === runId);
    if (!run) return;

    try {
      run.activity?.push({ type: 'info', message: 'Loading snapshot...' });
      await new Promise(r => setTimeout(r, 500));
      
      run.activity?.push({ type: 'info', message: 'Sending prompt to model ' + run.modelId });
      await new Promise(r => setTimeout(r, 1500)); // Simulate LLM latency
      
      run.activity?.push({ type: 'info', message: 'Validating result using ' + (task?.validationMethod || 'Tests') });
      await new Promise(r => setTimeout(r, 800));

      // Calculate pseudo-realistic score based on model capabilities
      // (Normally this would actually run tests and diff the patch)
      let baseScore = 70;
      if (run.modelId.includes('pro') || run.modelId.includes('gpt-4')) baseScore += 20;
      if (run.modelId.includes('flash')) baseScore += 10;
      
      // Random variance
      const score = Math.min(100, Math.max(0, baseScore + Math.floor(Math.random() * 15 - 5)));
      
      const isSuccess = score >= 80;

      run.status = isSuccess ? 'Completed' : 'Failed';
      run.score = score;
      run.completedAt = Date.now();
      run.duration = (run.completedAt - run.startedAt) / 1000;
      
      // Fake metrics
      run.metrics = {
        taskCompletion: score > 60 ? 100 : 50,
        testsPassed: score > 80 ? 100 : 80,
        buildPassed: score > 50 ? 100 : 0,
        typeErrors: score > 90 ? 0 : 2,
        latency: run.duration,
        tokenUsage: {
          input: Math.floor(Math.random() * 500) + 100,
          output: Math.floor(Math.random() * 300) + 50,
        }
      };
      
      if (!isSuccess) {
         run.errors = ['Validation failed: Some tests did not pass.'];
      }
      
      run.activity?.push({ type: 'success', message: 'Evaluation ' + run.status });

    } catch (err: any) {
      run.status = 'Failed';
      run.errors = [err.message];
      run.completedAt = Date.now();
      run.duration = (run.completedAt - run.startedAt) / 1000;
    }
  }

  getRun(id: string) {
    return this.runs.find(r => r.id === id);
  }

  getRuns() {
    return this.runs;
  }
}

export const evalEngine = new EvalEngine();
