import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { FileNode, ChangeSet, Change } from '../types';
import { useIDEStore } from './index';
import { flattenFileTree } from '../lib/utils';
import { applyChangeSetItem } from '../lib/floatBrain';

export interface ComposerCheckpoint {
  id: string;
  timestamp: number;
  label: string;
  files: FileNode[];
}

export interface ComposerMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
  changeSet?: ChangeSet;
  events?: { type: string; message?: string }[];
}

interface ComposerState {
  isOpen: boolean;
  docked: boolean;
  messages: ComposerMessage[];
  isGenerating: boolean;
  checkpoints: ComposerCheckpoint[];
  activeChangeSet: ChangeSet | null;

  openComposer: () => void;
  closeComposer: () => void;
  toggleComposer: () => void;
  setDocked: (docked: boolean) => void;
  setIsGenerating: (isGenerating: boolean) => void;
  addMessage: (msg: Omit<ComposerMessage, 'id' | 'timestamp'>) => void;
  clearMessages: () => void;
  setActiveChangeSet: (changeSet: ChangeSet | null) => void;

  createCheckpoint: (label: string) => void;
  restoreCheckpoint: (checkpointId: string) => void;
  acceptChange: (changePath: string) => void;
  rejectChange: (changePath: string) => void;
  acceptAllChanges: () => void;
  rejectAllChanges: () => void;
}

export const useComposerStore = create<ComposerState>((set, get) => ({
  isOpen: false,
  docked: false,
  messages: [],
  isGenerating: false,
  checkpoints: [],
  activeChangeSet: null,

  openComposer: () => set({ isOpen: true }),
  closeComposer: () => set({ isOpen: false }),
  toggleComposer: () => set((state) => ({ isOpen: !state.isOpen })),
  setDocked: (docked) => set({ docked }),
  setIsGenerating: (isGenerating) => set({ isGenerating }),

  addMessage: (msg) =>
    set((state) => ({
      messages: [
        ...state.messages,
        {
          ...msg,
          id: uuidv4(),
          timestamp: Date.now(),
        },
      ],
    })),

  clearMessages: () => set({ messages: [], activeChangeSet: null }),
  setActiveChangeSet: (activeChangeSet) => set({ activeChangeSet }),

  createCheckpoint: (label: string) => {
    const ideStore = useIDEStore.getState();
    const clonedFiles = JSON.parse(JSON.stringify(ideStore.files));
    const newCheckpoint: ComposerCheckpoint = {
      id: uuidv4(),
      timestamp: Date.now(),
      label,
      files: clonedFiles,
    };
    set((state) => ({
      checkpoints: [newCheckpoint, ...state.checkpoints.slice(0, 9)], // keep last 10
    }));
  },

  restoreCheckpoint: (checkpointId: string) => {
    const state = get();
    const checkpoint = state.checkpoints.find((c) => c.id === checkpointId);
    if (!checkpoint) return;

    const ideStore = useIDEStore.getState();
    const restored = JSON.parse(JSON.stringify(checkpoint.files));
    if (ideStore.workspaceMode === 'local') {
      const flatRestored = flattenFileTree(restored);
      for (const f of flatRestored) {
        if (f.type === 'file' && typeof f.content === 'string') {
          fetch('/api/workspace/file', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: f.path, content: f.content }),
          }).catch(() => {});
        }
      }
      useIDEStore.setState({ files: restored });
    } else {
      ideStore.setProject(ideStore.projectName || 'Restored Project', restored, ideStore.projectId || undefined);
    }
    set({ activeChangeSet: null });
  },

  acceptChange: (changePath: string) => {
    const state = get();
    if (!state.activeChangeSet) return;

    const change = state.activeChangeSet.changes.find((c) => c.path === changePath);
    if (!change) return;

    applyChangeSetItem(change, true);

    const updatedChanges: Change[] = state.activeChangeSet.changes.map((c) =>
      c.path === changePath ? { ...c, status: 'applied' as const } : c
    );

    const allResolved = updatedChanges.every((c) => c.status === 'applied' || c.status === 'rejected');
    set({
      activeChangeSet: {
        ...state.activeChangeSet,
        status: allResolved ? 'applied' : 'pending',
        changes: updatedChanges,
      },
    });
  },

  rejectChange: (changePath: string) => {
    const state = get();
    if (!state.activeChangeSet) return;

    const updatedChanges: Change[] = state.activeChangeSet.changes.map((c) =>
      c.path === changePath ? { ...c, status: 'rejected' as const } : c
    );

    const allResolved = updatedChanges.every((c) => c.status === 'applied' || c.status === 'rejected');
    set({
      activeChangeSet: {
        ...state.activeChangeSet,
        status: allResolved ? 'rejected' : 'pending',
        changes: updatedChanges,
      },
    });
  },

  acceptAllChanges: () => {
    const state = get();
    if (!state.activeChangeSet) return;

    for (const change of state.activeChangeSet.changes) {
      if (change.status !== 'rejected') {
        applyChangeSetItem(change, true);
      }
    }

    const appliedChanges: Change[] = state.activeChangeSet.changes.map((c) => ({
      ...c,
      status: 'applied' as const,
    }));

    set({
      activeChangeSet: {
        ...state.activeChangeSet,
        status: 'applied',
        changes: appliedChanges,
      },
    });
  },

  rejectAllChanges: () => {
    const state = get();
    if (!state.activeChangeSet) return;

    const rejectedChanges: Change[] = state.activeChangeSet.changes.map((c) => ({
      ...c,
      status: 'rejected' as const,
    }));

    set({
      activeChangeSet: {
        ...state.activeChangeSet,
        status: 'rejected',
        changes: rejectedChanges,
      },
    });
  },
}));
