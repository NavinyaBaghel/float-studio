import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { FileNode, OpenTab, AIMessage, EditorSettings, AIContextItem, TerminalEntry, ChangeSet, DiagnosticItem } from '../types';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';

const diskWriteTimers = new Map<string, ReturnType<typeof setTimeout>>();

const resolveNodePath = (nodes: FileNode[], targetId: string, prefix = ''): string | null => {
  for (const node of nodes) {
    const curPath = node.path || (prefix ? `${prefix}/${node.name}` : node.name);
    if (node.id === targetId) return curPath;
    if (node.children) {
      const found = resolveNodePath(node.children, targetId, curPath);
      if (found) return found;
    }
  }
  return null;
};

interface IDEState {
  // Project & Files
  hasStarted: boolean;
  startSession: () => void;
  workspaceMode: 'virtual' | 'local';
  workspaceRoot: string | null;
  projectId: string | null;
  projectName: string | null;
  files: FileNode[];
  setProject: (name: string, files: FileNode[], projectId?: string) => void;
  loadLocalWorkspace: (rootPath?: string) => Promise<void>;
  refreshWorkspaceTree: () => Promise<void>;
  saveFileToDisk: (id: string) => Promise<void>;
  saveProject: () => Promise<void>;
  updateFileContent: (id: string, content: string) => void;
  addFile: (parentId: string | null, file: FileNode) => void;
  deleteFile: (id: string) => void;

  // Diagnostics (live Monaco markers)
  diagnostics: DiagnosticItem[];
  updateDiagnosticsForFile: (filePath: string, items: DiagnosticItem[]) => void;
  
  // Tabs & Editor
  openTabs: OpenTab[];
  activeFileId: string | null;
  targetJump: { fileId: string; line: number; column: number; ts: number } | null;
  openFile: (id: string) => void;
  jumpToLocation: (fileIdOrPath: string, line: number, column?: number) => void;
  clearTargetJump: () => void;
  closeTab: (id: string) => void;
  setActiveFile: (id: string) => void;
  markTabModified: (id: string, modified: boolean) => void;
  
  // Layout
  leftSidebarOpen: boolean;
  activeWorkspace: 'code' | 'agents' | 'evals';
  setActiveWorkspace: (workspace: 'code' | 'agents' | 'evals') => void;
  activeSidebarView: 'explorer' | 'search' | 'git' | 'debug' | 'extensions';
  rightSidebarOpen: boolean;
  bottomPanelOpen: boolean;
  activeBottomTab: 'terminal' | 'problems' | 'output';
  setActiveBottomTab: (tab: 'terminal' | 'problems' | 'output') => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  toggleLeftSidebar: () => void;
  setActiveSidebarView: (view: 'explorer' | 'search' | 'git' | 'debug' | 'extensions') => void;
  toggleRightSidebar: () => void;
  toggleBottomPanel: () => void;

  // AI
  aiMessages: AIMessage[];
  aiContext: AIContextItem[];
  aiModel: string;
  setAiModel: (model: string) => void;
  addAiMessage: (message: Partial<Pick<AIMessage, 'id'>> & Omit<AIMessage, 'id' | 'timestamp'>) => void;
  updateAiMessageChangeSet: (changeSetId: string, changeSet: ChangeSet) => void;
  addAiContext: (item: Omit<AIContextItem, 'id'>) => void;
  removeAiContext: (id: string) => void;
  clearAiMessages: () => void;

  // Terminal
  terminalEntries: TerminalEntry[];
  addTerminalEntry: (entry: Omit<TerminalEntry, 'id' | 'timestamp'>) => void;

  // Settings
  settings: EditorSettings;
  updateSettings: (settings: Partial<EditorSettings>) => void;
}

const defaultSettings: EditorSettings = {
  fontSize: 14,
  wordWrap: 'off',
  minimap: false,
  tabSize: 2,
  theme: 'dark',
  cursorTabEnabled: true,
  autoRunTerminalCommands: false,
};

const findFile = (nodes: FileNode[], id: string): FileNode | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findFile(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

export const useIDEStore = create<IDEState>((set, get) => ({
  hasStarted: typeof window !== 'undefined' && sessionStorage.getItem('float_has_started') === '1',
  startSession: () => {
    if (typeof window !== 'undefined') sessionStorage.setItem('float_has_started', '1');
    set({ hasStarted: true });
  },
  workspaceMode: 'virtual',
  workspaceRoot: null,
  projectId: null,
  projectName: null,
  files: [],
  diagnostics: [],
  updateDiagnosticsForFile: (filePath, items) => set((state) => ({
    diagnostics: [
      ...state.diagnostics.filter((d) => d.filePath !== filePath),
      ...items,
    ],
  })),
  setProject: (name, files, projectId) => {
    const id = projectId || uuidv4();
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('float_has_started', '1');
      sessionStorage.setItem('float_workspace_mode', 'virtual');
    }
    set({ projectName: name, files, openTabs: [], activeFileId: null, projectId: id, workspaceMode: 'virtual', workspaceRoot: null });
    if (!projectId) {
       get().saveProject();
    }
  },

  loadLocalWorkspace: async (rootPath) => {
    try {
      if (rootPath) {
        const openRes = await fetch('/api/workspace/open', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: rootPath }),
        });
        if (!openRes.ok) {
          const err = await openRes.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to open workspace directory');
        }
      }
      const res = await fetch('/api/workspace/tree');
      if (!res.ok) throw new Error('Failed to load workspace tree');
      const data = await res.json();
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('float_has_started', '1');
        sessionStorage.setItem('float_workspace_mode', 'local');
      }
      set({
        workspaceMode: 'local',
        workspaceRoot: data.root,
        projectName: data.projectName || 'Local Workspace',
        projectId: 'local-workspace',
        files: data.files || [],
        openTabs: [],
        activeFileId: null,
        hasStarted: true,
      });
    } catch (err) {
      console.error('loadLocalWorkspace error:', err);
      throw err;
    }
  },

  refreshWorkspaceTree: async () => {
    const state = get();
    if (state.workspaceMode !== 'local') return;
    try {
      const res = await fetch('/api/workspace/tree');
      if (!res.ok) return;
      const data = await res.json();
      set({
        workspaceRoot: data.root,
        projectName: data.projectName || state.projectName,
        files: data.files || [],
      });
    } catch (err) {
      console.error('refreshWorkspaceTree error:', err);
    }
  },

  saveFileToDisk: async (id) => {
    const state = get();
    if (state.workspaceMode !== 'local') return;
    const relPath = resolveNodePath(state.files, id) || id;
    const file = findFile(state.files, id);
    if (!file || file.type !== 'file') return;
    try {
      await fetch('/api/workspace/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: relPath, content: file.content ?? '' }),
      });
      set((s) => ({
        openTabs: s.openTabs.map((t) => (t.fileId === id ? { ...t, isModified: false } : t)),
      }));
    } catch (err) {
      console.error('saveFileToDisk error:', err);
    }
  },
  
  saveProject: async () => {
    const state = get();
    if (state.workspaceMode === 'local') return;
    if (!state.projectId || !state.projectName || !auth.currentUser) return;
    try {
      await setDoc(doc(db, 'projects', state.projectId), {
        ownerId: auth.currentUser.uid,
        name: state.projectName,
        files: JSON.stringify(state.files),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (err) {
      console.error("Failed to save project", err);
    }
  },
  
  updateFileContent: (id, content) => {
    set((state) => {
      const newFiles = JSON.parse(JSON.stringify(state.files));
      const file = findFile(newFiles, id);
      if (file) {
        file.content = content;
      }
      return { files: newFiles };
    });

    const state = get();
    if (state.workspaceMode === 'local') {
      const existingTimer = diskWriteTimers.get(id);
      if (existingTimer) clearTimeout(existingTimer);
      diskWriteTimers.set(
        id,
        setTimeout(() => {
          diskWriteTimers.delete(id);
          get().saveFileToDisk(id);
        }, 450)
      );
    }
  },
  
  addFile: (parentId, file) => {
    const stateBefore = get();
    let targetRelPath = file.path || file.name;
    if (parentId) {
      const parentPath = resolveNodePath(stateBefore.files, parentId);
      if (parentPath) {
        targetRelPath = `${parentPath}/${file.name}`;
      }
    }
    const normalizedFile: FileNode = {
      ...file,
      id: stateBefore.workspaceMode === 'local' ? targetRelPath : file.id,
      path: targetRelPath,
    };

    set((state) => {
      const newFiles = JSON.parse(JSON.stringify(state.files));
      if (!parentId) {
        newFiles.push(normalizedFile);
      } else {
        const parent = findFile(newFiles, parentId);
        if (parent && parent.type === 'folder') {
          parent.children = parent.children || [];
          parent.children.push(normalizedFile);
        }
      }
      return { files: newFiles };
    });

    if (stateBefore.workspaceMode === 'local') {
      fetch('/api/workspace/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: targetRelPath,
          type: file.type,
          content: file.content ?? '',
        }),
      }).catch((err) => console.error('Disk create error:', err));
    }
  },

  deleteFile: (id) => {
    const stateBefore = get();
    const targetRelPath = resolveNodePath(stateBefore.files, id) || id;

    set((state) => {
      const filterFiles = (nodes: FileNode[]): FileNode[] => {
        return nodes.filter(n => n.id !== id).map(n => ({
          ...n,
          children: n.children ? filterFiles(n.children) : undefined
        }));
      };
      return { files: filterFiles(state.files) };
    });

    if (stateBefore.workspaceMode === 'local') {
      fetch('/api/workspace/entry', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: targetRelPath }),
      }).catch((err) => console.error('Disk delete error:', err));
    }
  },

  openTabs: [],
  activeFileId: null,
  targetJump: null,

  clearTargetJump: () => set({ targetJump: null }),

  jumpToLocation: (fileIdOrPath, line, column = 1) => {
    const state = get();
    const norm = fileIdOrPath.replace(/\\/g, '/');
    const findByPath = (nodes: FileNode[]): FileNode | null => {
      for (const n of nodes) {
        if (n.id === fileIdOrPath || n.id === norm || n.path === norm) return n;
        if (n.children) {
          const hit = findByPath(n.children);
          if (hit) return hit;
        }
      }
      return null;
    };
    const hit = findByPath(state.files);
    const targetId = hit?.id || norm;
    set({ activeWorkspace: 'code', targetJump: { fileId: targetId, line, column, ts: Date.now() } });
    get().openFile(targetId);
  },

  openFile: (id) => {
    const state = get();
    const file = findFile(state.files, id);
    if (state.workspaceMode === 'local' && file && file.type === 'file' && file.content === undefined) {
      const relPath = file.path || id;
      fetch(`/api/workspace/file?path=${encodeURIComponent(relPath)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data && typeof data.content === 'string') {
            set((s) => {
              const copy = JSON.parse(JSON.stringify(s.files));
              const target = findFile(copy, id);
              if (target) target.content = data.content;
              return { files: copy };
            });
          }
        })
        .catch(() => {});
    }

    set((s) => {
      const existing = s.openTabs.find(t => t.fileId === id);
      if (existing) {
        return { activeFileId: id };
      }
      const newTab: OpenTab = { id: uuidv4(), fileId: id, isModified: false };
      return { openTabs: [...s.openTabs, newTab], activeFileId: id };
    });
  },
  
  closeTab: (id) => set((state) => {
    const newTabs = state.openTabs.filter(t => t.id !== id);
    let newActiveId = state.activeFileId;
    if (state.activeFileId === state.openTabs.find(t => t.id === id)?.fileId) {
      newActiveId = newTabs.length > 0 ? newTabs[newTabs.length - 1].fileId : null;
    }
    return { openTabs: newTabs, activeFileId: newActiveId };
  }),
  
  setActiveFile: (id) => set({ activeFileId: id }),
  
  markTabModified: (id, modified) => set((state) => ({
    openTabs: state.openTabs.map(t => t.fileId === id ? { ...t, isModified: modified } : t)
  })),

  leftSidebarOpen: true,
  activeWorkspace: "code",
  setActiveWorkspace: (workspace) => set({ activeWorkspace: workspace }),
  activeSidebarView: 'explorer',
  rightSidebarOpen: true,
  bottomPanelOpen: true,
  activeBottomTab: 'terminal',
  setActiveBottomTab: (tab) => set({ activeBottomTab: tab, bottomPanelOpen: true }),
  settingsOpen: false,
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  toggleLeftSidebar: () => set(state => ({ leftSidebarOpen: !state.leftSidebarOpen })),
  setActiveSidebarView: (view) => set({ activeSidebarView: view, leftSidebarOpen: true }),
  toggleRightSidebar: () => set(state => ({ rightSidebarOpen: !state.rightSidebarOpen })),
  toggleBottomPanel: () => set(state => ({ bottomPanelOpen: !state.bottomPanelOpen })),

  aiMessages: [],
  aiContext: [],
  aiModel: 'gemini-4-hydrogen',
  setAiModel: () => set({ aiModel: 'gemini-4-hydrogen' }),
  
  addAiMessage: (msg) => set((state) => ({
    aiMessages: [...state.aiMessages, { ...msg, id: msg.id || uuidv4(), timestamp: Date.now() }]
  })),

  updateAiMessageChangeSet: (changeSetId, changeSet) => set((state) => ({
    aiMessages: state.aiMessages.map(m => m.changeSet?.id === changeSetId ? { ...m, changeSet } : m)
  })),
  
  addAiContext: (item) => set((state) => ({
    aiContext: [...state.aiContext, { ...item, id: uuidv4() }]
  })),
  
  removeAiContext: (id) => set((state) => ({
    aiContext: state.aiContext.filter(c => c.id !== id)
  })),
  
  clearAiMessages: () => set({ aiMessages: [] }),

  terminalEntries: [],
  addTerminalEntry: (entry) => set((state) => ({
    terminalEntries: [...state.terminalEntries, { ...entry, id: uuidv4(), timestamp: Date.now() }]
  })),

  settings: defaultSettings,
  updateSettings: (newSettings) => set((state) => ({
    settings: { ...state.settings, ...newSettings }
  })),
}));
