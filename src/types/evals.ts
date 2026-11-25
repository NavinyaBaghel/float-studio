export type Difficulty = 'Easy' | 'Medium' | 'Hard' | 'Expert';

export type EvalCategory = 'Coding' | 'Debugging' | 'Refactoring' | 'UI' | 'Testing' | 'Documentation' | 'Security' | 'Performance' | 'Codebase Understanding' | 'Agentic';

export type ValidationType = 'Tests' | 'TypeScript' | 'Build' | 'Exact output' | 'Custom script' | 'Manual review';

export interface EvalTask {
  id: string;
  name: string;
  description: string;
  category: EvalCategory;
  prompt: string;
  projectId: string; // The base project snapshot
  expectedBehavior: string;
  validationMethod: ValidationType;
  difficulty: Difficulty;
  createdAt: number;
}

export interface EvaluationSnapshot {
  id: string;
  projectId: string;
  files: any[]; // FileNode[]
  configuration: any;
  dependencies: any;
  environmentMetadata: any;
  createdAt: number;
}

export interface EvaluationMetrics {
  taskCompletion: number;
  testsPassed: number;
  buildPassed: number;
  typeErrors: number;
  toolErrors: number;
  runtimeErrors: number;
  latency: number;
  tokenUsage?: {
    input: number;
    output: number;
    total: number;
  };
  estimatedCost?: number;
}

export type EvalRunStatus = 'Queued' | 'Running' | 'Completed' | 'Failed' | 'Cancelled';

export interface EvalRun {
  id: string;
  taskId: string;
  modelId: string;
  providerId: string;
  agentId: string;
  snapshotId: string;
  status: EvalRunStatus;
  startedAt: number;
  completedAt?: number;
  duration?: number;
  score?: number;
  metrics?: EvaluationMetrics;
  errors?: string[];
  activity?: any[]; // Agent activity logs
}
