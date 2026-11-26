import { spawn, ChildProcess } from 'child_process';
import { EventEmitter } from 'events';
import path from 'path';
import { WebSocket } from 'ws';
import { workspaceFs } from '../fs/workspaceFs';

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

export interface DebugLaunchOptions {
  entryFile: string;
  args?: string[];
  breakpoints?: Record<string, number[]>;
  stopOnEntry?: boolean;
  cwd?: string;
}

export class DebugService extends EventEmitter {
  private child: ChildProcess | null = null;
  private cdpWs: WebSocket | null = null;
  private nextMsgId = 1;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  private scriptUrls = new Map<string, string>();
  private activeBreakpointIds = new Map<string, string[]>(); // filePath -> CDP breakpointIds
  private rootCwd = '';
  private status: 'idle' | 'running' | 'paused' = 'idle';

  getStatus() {
    return this.status;
  }

  private callCdp(method: string, params: Record<string, any> = {}): Promise<any> {
    if (!this.cdpWs || this.cdpWs.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Debugger CDP socket is not connected'));
    }
    const id = this.nextMsgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.cdpWs!.send(JSON.stringify({ id, method, params }));
    });
  }

  private normalizeScriptPath(url: string): string {
    if (!url) return 'unknown';
    let clean = url;
    if (clean.startsWith('file:///')) {
      clean = decodeURIComponent(clean.slice(8));
      if (!/^[a-zA-Z]:/.test(clean) && !clean.startsWith('/')) {
        clean = '/' + clean;
      }
    } else if (clean.startsWith('file://')) {
      clean = decodeURIComponent(clean.slice(7));
    }
    if (this.rootCwd) {
      const rel = path.relative(this.rootCwd, path.resolve(clean));
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        return rel.split(path.sep).join('/');
      }
    }
    return clean.split(path.sep).join('/');
  }

  async launch(options: DebugLaunchOptions): Promise<void> {
    await this.stop();

    const safe = await workspaceFs.resolveSafePath(options.entryFile, { allowProtected: false });
    this.rootCwd = options.cwd || workspaceFs.getRoot();

    const isTs = /\.(ts|tsx|mts|cts)$/i.test(safe.rel);
    const nodeArgs = isTs
      ? ['--import', 'tsx', '--inspect-brk=0', safe.abs, ...(options.args || [])]
      : ['--inspect-brk=0', safe.abs, ...(options.args || [])];

    const child = spawn(process.execPath, nodeArgs, {
      cwd: this.rootCwd,
      env: { ...process.env },
      windowsHide: true,
    });

    this.child = child;
    this.status = 'running';
    this.emit('status', { status: 'running', entryFile: safe.rel });

    let inspectorConnected = false;

    child.stdout?.on('data', (chunk: Buffer) => {
      this.emit('output', { stream: 'stdout', data: chunk.toString('utf-8') });
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      const wsMatch = text.match(/Debugger listening on (ws:\/\/[^\s]+)/);
      if (wsMatch && !inspectorConnected) {
        inspectorConnected = true;
        this.connectInspector(wsMatch[1], options.breakpoints || {}, options.stopOnEntry ?? true);
        return;
      }
      if (!text.includes('For help, see: https://nodejs.org/en/docs/inspector')) {
        this.emit('output', { stream: 'stderr', data: text });
      }
    });

    child.on('error', (err) => {
      this.emit('output', { stream: 'stderr', data: `Launch failed: ${err.message}` });
      this.cleanup();
    });

    child.on('close', (code) => {
      this.emit('terminated', { code });
      this.cleanup();
    });
  }

  private connectInspector(
    wsUrl: string,
    initialBreakpoints: Record<string, number[]>,
    stopOnEntry: boolean
  ) {
    const ws = new WebSocket(wsUrl);
    this.cdpWs = ws;

    ws.on('open', async () => {
      try {
        await this.callCdp('Runtime.enable');
        await this.callCdp('Debugger.enable');

        for (const [filePath, lines] of Object.entries(initialBreakpoints)) {
          await this.setBreakpoints(filePath, lines);
        }

        await this.callCdp('Runtime.runIfWaitingForDebugger');
        if (!stopOnEntry) {
          // If stopOnEntry is false, resume past the initial break-on-entry pause if triggered
          setTimeout(() => {
            if (this.status === 'paused') {
              this.continue().catch(() => {});
            }
          }, 80);
        }
      } catch (err: any) {
        this.emit('output', { stream: 'stderr', data: `Inspector init error: ${err.message}` });
      }
    });

    ws.on('message', async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString('utf-8'));
      } catch {
        return;
      }

      if (msg.id !== undefined) {
        const waiter = this.pending.get(msg.id);
        if (waiter) {
          this.pending.delete(msg.id);
          if (msg.error) waiter.reject(new Error(msg.error.message || 'CDP error'));
          else waiter.resolve(msg.result);
        }
        return;
      }

      if (msg.method === 'Debugger.scriptParsed' && msg.params?.scriptId) {
        this.scriptUrls.set(msg.params.scriptId, msg.params.url || '');
      } else if (msg.method === 'Debugger.paused') {
        this.status = 'paused';
        const frames: DebugCallFrame[] = (msg.params?.callFrames || []).slice(0, 12).map((cf: any) => {
          const url = cf.url || this.scriptUrls.get(cf.location?.scriptId) || '';
          return {
            callFrameId: cf.callFrameId,
            functionName: cf.functionName || '(anonymous)',
            filePath: this.normalizeScriptPath(url),
            line: (cf.location?.lineNumber ?? 0) + 1,
            column: (cf.location?.columnNumber ?? 0) + 1,
          };
        });

        let variables: DebugVariable[] = [];
        const topFrame = msg.params?.callFrames?.[0];
        const localScope = topFrame?.scopeChain?.find((s: any) => s.type === 'local' || s.type === 'closure');
        if (localScope?.object?.objectId) {
          try {
            const propsRes = await this.callCdp('Runtime.getProperties', {
              objectId: localScope.object.objectId,
              ownProperties: true,
              generatePreview: true,
            });
            variables = (propsRes.result || []).slice(0, 25).map((p: any) => ({
              name: p.name,
              type: p.value?.type || 'unknown',
              value:
                p.value?.description ??
                (p.value?.value !== undefined ? JSON.stringify(p.value.value) : p.value?.type || 'undefined'),
            }));
          } catch {
            variables = [];
          }
        }

        this.emit('paused', {
          reason: msg.params?.reason || 'breakpoint',
          callFrames: frames,
          variables,
        });
      } else if (msg.method === 'Debugger.resumed') {
        this.status = 'running';
        this.emit('resumed', {});
      }
    });

    ws.on('error', (err) => {
      this.emit('output', { stream: 'stderr', data: `Inspector WS error: ${err.message}` });
    });
  }

  async setBreakpoints(filePath: string, lines: number[]): Promise<void> {
    if (!this.cdpWs || this.cdpWs.readyState !== WebSocket.OPEN) return;

    // Remove existing breakpoints for this file
    const prevIds = this.activeBreakpointIds.get(filePath) || [];
    for (const bpId of prevIds) {
      await this.callCdp('Debugger.removeBreakpoint', { breakpointId: bpId }).catch(() => {});
    }

    const escaped = filePath.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const urlRegex = `.*${escaped}$`;
    const newIds: string[] = [];

    for (const ln of lines) {
      try {
        const res = await this.callCdp('Debugger.setBreakpointByUrl', {
          lineNumber: Math.max(0, ln - 1),
          urlRegex,
        });
        if (res?.breakpointId) newIds.push(res.breakpointId);
      } catch {
        // Ignore invalid line
      }
    }

    this.activeBreakpointIds.set(filePath, newIds);
  }

  async continue(): Promise<void> {
    await this.callCdp('Debugger.resume');
  }

  async pause(): Promise<void> {
    await this.callCdp('Debugger.pause');
  }

  async stepOver(): Promise<void> {
    await this.callCdp('Debugger.stepOver');
  }

  async stepInto(): Promise<void> {
    await this.callCdp('Debugger.stepInto');
  }

  async stepOut(): Promise<void> {
    await this.callCdp('Debugger.stepOut');
  }

  async evaluate(expression: string, callFrameId?: string): Promise<{ result: string; isError?: boolean }> {
    try {
      const res = callFrameId
        ? await this.callCdp('Debugger.evaluateOnCallFrame', { callFrameId, expression })
        : await this.callCdp('Runtime.evaluate', { expression });
      if (res?.exceptionDetails) {
        return {
          result: res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation error',
          isError: true,
        };
      }
      const val = res?.result;
      return {
        result: val?.description ?? (val?.value !== undefined ? JSON.stringify(val.value) : String(val?.type || 'undefined')),
      };
    } catch (err: any) {
      return { result: err.message || 'Evaluation failed', isError: true };
    }
  }

  async stop(): Promise<void> {
    if (this.cdpWs) {
      try {
        this.cdpWs.close();
      } catch {
        // Ignore
      }
      this.cdpWs = null;
    }
    if (this.child) {
      try {
        this.child.kill('SIGKILL');
      } catch {
        // Ignore
      }
      this.child = null;
    }
    this.cleanup();
  }

  private cleanup() {
    for (const waiter of this.pending.values()) {
      waiter.reject(new Error('Debug session terminated'));
    }
    this.pending.clear();
    this.scriptUrls.clear();
    this.activeBreakpointIds.clear();
    this.status = 'idle';
    this.cdpWs = null;
    this.child = null;
  }
}

export const debugService = new DebugService();
