export type ProviderId = 'google' | 'openai' | 'anthropic' | 'xai' | 'cursor' | 'auto';
export type ModelStatus = 'AVAILABLE' | 'NOT_CONFIGURED' | 'DISABLED' | 'ERROR';

export interface ModelCapability {
  coding: boolean;
  reasoning: boolean;
  vision: boolean;
  tools: boolean;
  structuredOutput: boolean;
  streaming: boolean;
}

export interface AIModel {
  id: string;
  providerId: ProviderId;
  displayName: string;
  family: string;
  capabilities: ModelCapability;
  contextWindow: number;
  status: ModelStatus;
  speed: 'fast' | 'balanced' | 'slow';
}

export interface AgentPermission {
  readFiles: boolean;
  searchCode: boolean;
  createFiles: boolean;
  modifyFiles: boolean;
  renameFiles: boolean;
  deleteFiles: boolean;
  terminal: boolean;
  webResearch: boolean;
}

export interface Agent {
  id: string;
  name: string;
  description: string;
  icon: string;
  systemInstructions: string;
  defaultModel: string; // model id or 'auto'
  allowedModels: string[]; // array of model ids or '*'
  tools: string[]; // array of tool names
  permissions: AgentPermission;
  mode: 'ask' | 'edit' | 'agent';
}

export interface ProviderStatus {
  enabled: boolean;
  configured: boolean;
  defaultModel: string;
}

export interface ModelPreference {
  preferredModel: string;
  fallbackModel: string;
  speedPreference: 'fast' | 'balanced' | 'slow';
  qualityPreference: 'high' | 'balanced' | 'low';
}

export interface ModelUsage {
  modelId: string;
  providerId: ProviderId;
  requestCount: number;
  inputTokens?: number;
  outputTokens?: number;
  latency?: number;
  success: boolean;
  taskId?: string;
  agentId?: string;
}

export interface ModelPricing {
  inputCost: number; // per 1M tokens
  outputCost: number; // per 1M tokens
  currency: string;
  effectiveDate: string;
}

export interface AIProviderAdapter {
  listModels(): Promise<AIModel[]>;
  generate(request: ModelRequest): Promise<ModelResponse>;
  stream(request: ModelRequest, onEvent: (event: any) => void): Promise<void>;
  supportsTools(): boolean;
  supportsStructuredOutput(): boolean;
}

export interface ModelRequest {
  modelId: string;
  messages: any[]; // standard message format
  systemInstruction?: string;
  tools?: any[];
  agentId?: string;
  taskId?: string;
  conversationId?: string;
}

export interface ModelResponse {
  text: string;
  functionCalls?: any[];
  usage?: { inputTokens: number; outputTokens: number };
}
