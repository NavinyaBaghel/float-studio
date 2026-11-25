import { AIModel, Agent } from '../../types/ai';

export const INITIAL_MODELS: AIModel[] = [
  { id: 'auto', providerId: 'auto', displayName: 'Auto', family: 'auto', capabilities: { coding: true, reasoning: true, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 0, status: 'AVAILABLE', speed: 'balanced' },
  { id: 'gemini-3.5-pro', providerId: 'google', displayName: 'Gemini Pro', family: 'gemini', capabilities: { coding: true, reasoning: true, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 2000000, status: 'AVAILABLE', speed: 'balanced' },
  { id: 'gemini-3.5-flash', providerId: 'google', displayName: 'Gemini Flash', family: 'gemini', capabilities: { coding: true, reasoning: false, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 1000000, status: 'AVAILABLE', speed: 'fast' },
  { id: 'gpt-6-astra', providerId: 'openai', displayName: 'GPT-6 Astra', family: 'gpt', capabilities: { coding: true, reasoning: true, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 128000, status: 'NOT_CONFIGURED', speed: 'balanced' },
  { id: 'claude-sonnet', providerId: 'anthropic', displayName: 'Claude Sonnet', family: 'claude', capabilities: { coding: true, reasoning: true, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 200000, status: 'NOT_CONFIGURED', speed: 'balanced' },
  { id: 'claude-opus', providerId: 'anthropic', displayName: 'Claude Opus', family: 'claude', capabilities: { coding: true, reasoning: true, vision: true, tools: true, structuredOutput: true, streaming: true }, contextWindow: 200000, status: 'NOT_CONFIGURED', speed: 'slow' },
  { id: 'grok', providerId: 'xai', displayName: 'Grok', family: 'grok', capabilities: { coding: true, reasoning: true, vision: false, tools: true, structuredOutput: true, streaming: true }, contextWindow: 128000, status: 'NOT_CONFIGURED', speed: 'fast' },
  { id: 'composer', providerId: 'cursor', displayName: 'Composer', family: 'cursor', capabilities: { coding: true, reasoning: true, vision: false, tools: true, structuredOutput: false, streaming: true }, contextWindow: 100000, status: 'NOT_CONFIGURED', speed: 'fast' },
];

export const INITIAL_AGENTS: Agent[] = [
  {
    id: 'main-agent',
    name: 'Main Agent',
    description: 'General purpose AI assistant',
    icon: 'Bot',
    systemInstructions: 'You are the main Float Studio assistant.',
    defaultModel: 'auto',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files', 'create_file', 'modify_file', 'rename_file', 'delete_file'],
    permissions: { readFiles: true, searchCode: true, createFiles: true, modifyFiles: true, renameFiles: true, deleteFiles: true, terminal: false, webResearch: false },
    mode: 'agent'
  },
  {
    id: 'coder-agent',
    name: 'Coder',
    description: 'Writes and modifies code',
    icon: 'Code',
    systemInstructions: 'You are an expert coder.',
    defaultModel: 'gpt-6-astra',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files', 'create_file', 'modify_file', 'rename_file', 'delete_file'],
    permissions: { readFiles: true, searchCode: true, createFiles: true, modifyFiles: true, renameFiles: true, deleteFiles: true, terminal: false, webResearch: false },
    mode: 'edit'
  },
  {
    id: 'reviewer-agent',
    name: 'Reviewer',
    description: 'Reviews code for bugs and quality',
    icon: 'Eye',
    systemInstructions: 'You are a code reviewer.',
    defaultModel: 'claude-sonnet',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files'],
    permissions: { readFiles: true, searchCode: true, createFiles: false, modifyFiles: false, renameFiles: false, deleteFiles: false, terminal: false, webResearch: false },
    mode: 'ask'
  },
  {
    id: 'planner-agent',
    name: 'Planner',
    description: 'Plans complex architectural changes',
    icon: 'Map',
    systemInstructions: 'You are a software architect.',
    defaultModel: 'gemini-3.5-pro',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files'],
    permissions: { readFiles: true, searchCode: true, createFiles: false, modifyFiles: false, renameFiles: false, deleteFiles: false, terminal: false, webResearch: false },
    mode: 'ask'
  },
  {
    id: 'explorer-agent',
    name: 'Explorer',
    description: 'Navigates and explains large codebases',
    icon: 'Compass',
    systemInstructions: 'You are a codebase explorer.',
    defaultModel: 'gemini-3.5-flash',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files'],
    permissions: { readFiles: true, searchCode: true, createFiles: false, modifyFiles: false, renameFiles: false, deleteFiles: false, terminal: false, webResearch: false },
    mode: 'ask'
  },
  {
    id: 'debugger-agent',
    name: 'Debugger',
    description: 'Finds and fixes bugs',
    icon: 'Bug',
    systemInstructions: 'You are a debugging expert.',
    defaultModel: 'gpt-6-astra',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files', 'modify_file'],
    permissions: { readFiles: true, searchCode: true, createFiles: false, modifyFiles: true, renameFiles: false, deleteFiles: false, terminal: true, webResearch: false },
    mode: 'edit'
  },
  {
    id: 'ui-agent',
    name: 'UI Agent',
    description: 'Builds beautiful user interfaces',
    icon: 'Layout',
    systemInstructions: 'You are an expert UI/UX developer.',
    defaultModel: 'gemini-3.5-pro',
    allowedModels: ['*'],
    tools: ['search_codebase', 'read_file', 'list_files', 'create_file', 'modify_file'],
    permissions: { readFiles: true, searchCode: true, createFiles: true, modifyFiles: true, renameFiles: false, deleteFiles: false, terminal: false, webResearch: false },
    mode: 'edit'
  }
];
