import { v4 as uuidv4 } from 'uuid';
import { Change, DiagnosticItem, FileNode, OpenTab, TerminalEntry } from '../types';
import { flattenFileTree } from './utils';
import { buildSystemInstructionWithRules } from './cursorRules';
import { useIDEStore } from '../store';

export function getByokHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const gemini = localStorage.getItem('float_byok_gemini') || '';
  if (!gemini.trim()) return {};
  return {
    'x-api-key': gemini.trim(),
    'x-api-key-gemini': gemini.trim(),
  };
}

export function buildAgentSystemInstruction(baseInstruction: string, files: FileNode[]): string {
  return buildSystemInstructionWithRules(baseInstruction, files);
}

export function buildWorkspaceContextBlock(params: {
  files: FileNode[];
  activeFileId: string | null;
  openTabs: OpenTab[];
  terminalEntries: TerminalEntry[];
  diagnostics: DiagnosticItem[];
}): string {
  const { files, activeFileId, openTabs, terminalEntries, diagnostics } = params;
  const flat = flattenFileTree(files);
  const activeFile = flat.find((f) => f.id === activeFileId)?.path;
  const openPaths = openTabs
    .map((t) => flat.find((f) => f.id === t.fileId)?.path)
    .filter(Boolean);
  const recentErrors = terminalEntries
    .filter((t) => t.type === 'error')
    .slice(-3)
    .map((t) => t.content);

  const diagSummary =
    diagnostics.length > 0
      ? diagnostics
          .slice(0, 8)
          .map((d) => `${d.filePath}:${d.line}:${d.column} [${d.severity}] ${d.message}`)
          .join(' | ')
      : 'None';

  return `[Workspace Context]
Active File: ${activeFile || 'None'}
Open Tabs: ${openPaths.join(', ') || 'None'}
Live Editor Diagnostics: ${diagSummary}
Recent Terminal Errors: ${recentErrors.join(' | ') || 'None'}
`;
}

export interface AgentStreamCallbacks {
  onEvent?: (ev: { type: string; message?: string }) => void;
  onApprovalRequired?: (payload: { approvalId: string; command: string }) => void;
  onResult?: (res: { text?: string; changeSet?: any; modelId?: string; agentId?: string; latency?: number; error?: string }) => void;
  onError?: (err: { message: string }) => void;
}

export async function streamAgentExecution(params: {
  prompt: string;
  virtualFiles: Array<{ path: string; type: 'file' | 'folder'; content?: string }>;
  model: string;
  agentId?: string;
  autoRunCommands?: boolean;
  signal?: AbortSignal;
  callbacks: AgentStreamCallbacks;
}): Promise<void> {
  const { prompt, virtualFiles, model, agentId, autoRunCommands = false, signal, callbacks } = params;

  const response = await fetch('/api/ai/agent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getByokHeaders(),
    },
    signal,
    body: JSON.stringify({
      prompt,
      virtualFiles,
      model: model || 'gemini-4-hydrogen',
      agentId,
      autoRunCommands,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Agent request failed (${response.status})`);
  }

  if (!response.body) {
    throw new Error('No streaming response body');
  }

  const processFrame = (frame: string) => {
    for (const line of frame.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const parsed = JSON.parse(line.slice(6));
        if (parsed.type === 'event') {
          callbacks.onEvent?.(parsed.data);
        } else if (parsed.type === 'approval_required') {
          callbacks.onApprovalRequired?.(parsed.data);
        } else if (parsed.type === 'error') {
          callbacks.onError?.({ message: parsed.data?.message || 'Agent execution failed' });
        } else if (parsed.type === 'result') {
          callbacks.onResult?.(parsed.data);
        }
      } catch {
        // Ignore malformed partial frame
      }
    }
  };

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let sseBuffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (value) {
      sseBuffer += decoder.decode(value, { stream: !done });
    }
    const frames = sseBuffer.split('\n\n');
    sseBuffer = done ? '' : frames.pop() || '';
    for (const frame of frames) {
      if (frame.trim()) processFrame(frame);
    }
    if (done) {
      if (sseBuffer.trim()) processFrame(sseBuffer);
      break;
    }
  }
}

export async function respondToCommandApproval(approvalId: string, approved: boolean): Promise<void> {
  await fetch('/api/ai/agent/approve', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ approvalId, approved }),
  }).catch(() => {});
}

export function applyChangeSetItem(change: Change, openAfterCreate = true): void {
  const ideStore = useIDEStore.getState();
  const flat = flattenFileTree(ideStore.files);
  const existing = flat.find((f) => f.path === change.path);

  if (change.operation === 'modify' || change.operation === 'create') {
    if (existing) {
      ideStore.updateFileContent(existing.id, change.proposedContent || '');
      ideStore.markTabModified(existing.id, ideStore.workspaceMode !== 'local');
      if (ideStore.workspaceMode === 'local') {
        ideStore.saveFileToDisk(existing.id);
      }
    } else {
      const pathParts = change.path.split('/');
      const fileName = pathParts.pop() || change.path;

      let parentId: string | null = null;
      let currentPath = '';

      for (const part of pathParts) {
        currentPath = currentPath ? `${currentPath}/${part}` : part;
        const freshFlat = flattenFileTree(useIDEStore.getState().files);
        const folder = freshFlat.find((f) => f.path === currentPath);
        if (folder) {
          parentId = folder.id;
        } else {
          const newFolderId = ideStore.workspaceMode === 'local' ? currentPath : uuidv4();
          useIDEStore.getState().addFile(parentId, {
            id: newFolderId,
            name: part,
            path: currentPath,
            type: 'folder',
            children: [],
          });
          parentId = newFolderId;
        }
      }

      const newFileId = ideStore.workspaceMode === 'local' ? change.path : uuidv4();
      useIDEStore.getState().addFile(parentId, {
        id: newFileId,
        name: fileName,
        path: change.path,
        type: 'file',
        content: change.proposedContent || '',
      });
      if (openAfterCreate) {
        useIDEStore.getState().openFile(newFileId);
      }
    }
  } else if (change.operation === 'delete') {
    if (existing) {
      ideStore.deleteFile(existing.id);
    }
  }
}
