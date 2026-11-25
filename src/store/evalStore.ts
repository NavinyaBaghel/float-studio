import { create } from 'zustand';
import { EvalTask, EvalRun, EvaluationSnapshot } from '../types/evals';

interface EvalState {
  tasks: EvalTask[];
  runs: EvalRun[];
  snapshots: EvaluationSnapshot[];
  
  fetchTasks: () => Promise<void>;
  fetchRuns: () => Promise<void>;
  
  addTask: (task: Omit<EvalTask, 'id' | 'createdAt'>) => Promise<void>;
  runEval: (taskId: string, modelId: string, agentId: string, providerId: string) => Promise<void>;
}

export const useEvalStore = create<EvalState>((set, get) => ({
  tasks: [],
  runs: [],
  snapshots: [],
  
  fetchTasks: async () => {
    try {
      const res = await fetch('/api/evals/tasks');
      const data = await res.json();
      set({ tasks: data });
    } catch(e) { console.error('Failed to fetch tasks', e); }
  },
  
  fetchRuns: async () => {
    try {
      const res = await fetch('/api/evals/runs');
      const data = await res.json();
      set({ runs: data });
    } catch(e) { console.error('Failed to fetch runs', e); }
  },
  
  addTask: async (task) => {
    try {
      await fetch('/api/evals/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(task)
      });
      await get().fetchTasks();
    } catch(e) { console.error('Failed to add task', e); }
  },
  
  runEval: async (taskId, modelId, agentId, providerId) => {
    try {
      await fetch('/api/evals/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taskId, modelId, agentId, providerId })
      });
      await get().fetchRuns();
    } catch(e) { console.error('Failed to run eval', e); }
  }
}));
