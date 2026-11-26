import { create } from 'zustand';

export interface DebugCallFrame {
  callFrameId: string;
  functionName: string;
  filePath: string;
  line: number;
  column: number;
}

export interface DebugVariable {
  name: string;
  value: string;
  type: string;
}

interface DebugState {
  status: 'idle' | 'running' | 'paused';
  entryFile: string;
  stopOnEntry: boolean;
  breakpoints: Record<string, number[]>;
  callFrames: DebugCallFrame[];
  variables: DebugVariable[];
  consoleLogs: Array<{ stream: 'stdout' | 'stderr'; text: string }>;
  evalHistory: Array<{ expr: string; result: string; isError?: boolean }>;
  wsConnected: boolean;

  setEntryFile: (file: string) => void;
  setStopOnEntry: (v: boolean) => void;
  toggleBreakpoint: (filePath: string, line: number) => void;
  connectSocket: () => void;
  launch: (entryFile?: string) => void;
  sendCommand: (cmd: 'continue' | 'pause' | 'stepOver' | 'stepInto' | 'stepOut' | 'stop') => void;
  evaluate: (expression: string) => void;
  clearLogs: () => void;
}

let debugWs: WebSocket | null = null;

function sendWs(payload: Record<string, any>) {
  if (debugWs && debugWs.readyState === WebSocket.OPEN) {
    debugWs.send(JSON.stringify(payload));
  }
}

export const useDebugStore = create<DebugState>((set, get) => ({
  status: 'idle',
  entryFile: '',
  stopOnEntry: true,
  breakpoints: {},
  callFrames: [],
  variables: [],
  consoleLogs: [],
  evalHistory: [],
  wsConnected: false,

  setEntryFile: (entryFile) => set({ entryFile }),
  setStopOnEntry: (stopOnEntry) => set({ stopOnEntry }),

  toggleBreakpoint: (filePath, line) => {
    const cleanPath = filePath.replace(/\\/g, '/');
    const current = get().breakpoints[cleanPath] || [];
    const nextLines = current.includes(line)
      ? current.filter((l) => l !== line)
      : [...current, line].sort((a, b) => a - b);

    set((s) => ({
      breakpoints: { ...s.breakpoints, [cleanPath]: nextLines },
    }));

    sendWs({ type: 'setBreakpoints', filePath: cleanPath, lines: nextLines });
  },

  connectSocket: () => {
    if (typeof window === 'undefined') return;
    if (debugWs && (debugWs.readyState === WebSocket.OPEN || debugWs.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/debug`);
    debugWs = ws;

    ws.onopen = () => set({ wsConnected: true });
    ws.onclose = () => {
      debugWs = null;
      set({ wsConnected: false, status: 'idle' });
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'status') {
          set({ status: msg.status });
        } else if (msg.type === 'paused') {
          set({
            status: 'paused',
            callFrames: msg.callFrames || [],
            variables: msg.variables || [],
          });
        } else if (msg.type === 'resumed') {
          set({ status: 'running', callFrames: [], variables: [] });
        } else if (msg.type === 'output') {
          set((s) => ({
            consoleLogs: [
              ...s.consoleLogs.slice(-100),
              { stream: msg.stream === 'stderr' ? 'stderr' : 'stdout', text: String(msg.data || '') },
            ],
          }));
        } else if (msg.type === 'evalResult') {
          set((s) => ({
            evalHistory: [
              ...s.evalHistory.slice(-20),
              { expr: msg.expr, result: msg.result, isError: msg.isError },
            ],
          }));
        } else if (msg.type === 'terminated') {
          set((s) => ({
            status: 'idle',
            callFrames: [],
            variables: [],
            consoleLogs: [
              ...s.consoleLogs,
              { stream: 'stdout', text: `[Process exited with code ${msg.code ?? 0}]` },
            ],
          }));
        }
      } catch {
        // Ignore malformed debug frame
      }
    };
  },

  launch: (overrideEntry) => {
    const state = get();
    const target = (overrideEntry || state.entryFile).trim();
    if (!target) return;
    state.connectSocket();
    set({ consoleLogs: [], evalHistory: [], callFrames: [], variables: [] });

    const doLaunch = () => {
      sendWs({
        type: 'launch',
        entryFile: target,
        breakpoints: get().breakpoints,
        stopOnEntry: get().stopOnEntry,
      });
    };

    if (debugWs && debugWs.readyState === WebSocket.OPEN) {
      doLaunch();
    } else {
      setTimeout(doLaunch, 250);
    }
  },

  sendCommand: (cmd) => {
    sendWs({ type: cmd });
  },

  evaluate: (expression) => {
    if (!expression.trim()) return;
    const topFrameId = get().callFrames[0]?.callFrameId;
    sendWs({ type: 'evaluate', expression: expression.trim(), callFrameId: topFrameId });
  },

  clearLogs: () => set({ consoleLogs: [], evalHistory: [] }),
}));
