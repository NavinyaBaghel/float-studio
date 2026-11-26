export interface FileNode {
  id: string;
  name: string;
  path?: string;
  type: 'file' | 'folder';
  content?: string;
  children?: FileNode[];
  isOpen?: boolean;
}

export interface OpenTab {
  id: string;
  fileId: string;
  isModified: boolean;
}

export interface Project {
  id: string;
  name: string;
  type: string;
  files: FileNode[];
}

export interface AIMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
  changeSet?: ChangeSet;
  events?: AgentEvent[];
  modelId?: string;
  agentId?: string;
  latency?: number;
}

export interface AIContextItem {
  id: string;
  type: 'file' | 'folder' | 'codebase' | 'git' | 'terminal' | 'problems' | 'docs' | 'web' | 'browser' | 'selection';
  name: string;
  content: string;
}

export interface EditorSettings {
  fontSize: number;
  wordWrap: 'on' | 'off';
  minimap: boolean;
  tabSize: number;
  theme: 'dark' | 'light';
  cursorTabEnabled: boolean;
  autoRunTerminalCommands?: boolean;
}

export interface DiagnosticItem {
  id: string;
  filePath: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source?: string;
}

export interface TerminalEntry {
  id: string;
  type: 'command' | 'output' | 'error';
  content: string;
  timestamp: number;
}

export type AgentMode = 'ask' | 'edit' | 'agent';

export interface ChangeSet {
  id: string;
  description: string;
  status: 'pending' | 'approved' | 'rejected' | 'applied' | 'failed';
  changes: Change[];
}

export interface Change {
  path: string;
  operation: 'create' | 'modify' | 'delete' | 'rename';
  originalContent?: string;
  proposedContent?: string;
  status: 'pending' | 'approved' | 'rejected' | 'applied' | 'failed';
}

export interface AgentEvent {
  type: 'task_started' | 'planning' | 'searching' | 'reading_file' | 'generating' | 'review_ready' | 'applying' | 'validation_started' | 'validation_completed' | 'completed' | 'failed';
  message?: string;
}

declare global {
  interface Window {
    floatDesktop?: {
      isDesktop: boolean;
      platform: string;
      openFolderDialog: () => Promise<string | null>;
      getInfo: () => Promise<{ isDesktop: boolean; version: string; platform: string }>;
    };
  }
}

export * from './ai';
