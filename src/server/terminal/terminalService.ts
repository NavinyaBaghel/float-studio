import { spawn, ChildProcess } from 'child_process';
import http from 'http';
import os from 'os';
import { WebSocketServer, WebSocket } from 'ws';
import { workspaceFs } from '../fs/workspaceFs';
import { debugService } from '../debug/debugService';

export interface CommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
}

const MAX_OUTPUT_CHARS = 32768;

/**
 * Runs a single shell command inside the current workspace root and captures output.
 * Used by AI agents (when approved) and non-interactive terminal tasks.
 */
export function runCommandCaptured(
  command: string,
  cwd?: string,
  timeoutMs = 30000
): Promise<CommandResult> {
  const targetCwd = cwd || workspaceFs.getRoot();
  const start = Date.now();
  const isWin = os.platform() === 'win32';
  const shell = isWin ? 'cmd.exe' : '/bin/sh';
  const args = isWin ? ['/c', command] : ['-c', command];

  return new Promise((resolve) => {
    const child = spawn(shell, args, {
      cwd: targetCwd,
      env: { ...process.env, FORCE_COLOR: '0' },
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      if (isWin && child.pid) {
        spawn('taskkill', ['/pid', String(child.pid), '/f', '/t'], { windowsHide: true });
      } else {
        child.kill('SIGKILL');
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < MAX_OUTPUT_CHARS) {
        stdout += chunk.toString('utf-8');
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_OUTPUT_CHARS) {
        stderr += chunk.toString('utf-8');
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        command,
        exitCode: 1,
        stdout: stdout.slice(0, MAX_OUTPUT_CHARS),
        stderr: (stderr + '\n' + err.message).trim().slice(0, MAX_OUTPUT_CHARS),
        durationMs: Date.now() - start,
        timedOut,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        command,
        exitCode: code,
        stdout: stdout.slice(0, MAX_OUTPUT_CHARS),
        stderr: stderr.slice(0, MAX_OUTPUT_CHARS),
        durationMs: Date.now() - start,
        timedOut,
      });
    });
  });
}

export function attachWebSocketServices(httpServer: http.Server) {
  const terminalWss = new WebSocketServer({ noServer: true });
  const eventsWss = new WebSocketServer({ noServer: true });
  const debugWss = new WebSocketServer({ noServer: true });

  const broadcastDebug = (payload: any) => {
    const raw = JSON.stringify(payload);
    for (const client of debugWss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  };

  debugService.on('status', (d) => broadcastDebug({ type: 'status', ...d }));
  debugService.on('paused', (d) => broadcastDebug({ type: 'paused', ...d }));
  debugService.on('resumed', (d) => broadcastDebug({ type: 'resumed', ...d }));
  debugService.on('output', (d) => broadcastDebug({ type: 'output', ...d }));
  debugService.on('terminated', (d) => broadcastDebug({ type: 'terminated', ...d }));

  debugWss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'status', status: debugService.getStatus() }));
    ws.on('message', async (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString('utf-8'));
      } catch {
        return;
      }
      try {
        if (msg.type === 'launch') {
          await debugService.launch({
            entryFile: String(msg.entryFile || ''),
            breakpoints: msg.breakpoints || {},
            stopOnEntry: msg.stopOnEntry ?? true,
          });
        } else if (msg.type === 'setBreakpoints') {
          await debugService.setBreakpoints(String(msg.filePath || ''), Array.isArray(msg.lines) ? msg.lines : []);
        } else if (msg.type === 'continue') {
          await debugService.continue();
        } else if (msg.type === 'pause') {
          await debugService.pause();
        } else if (msg.type === 'stepOver') {
          await debugService.stepOver();
        } else if (msg.type === 'stepInto') {
          await debugService.stepInto();
        } else if (msg.type === 'stepOut') {
          await debugService.stepOut();
        } else if (msg.type === 'stop') {
          await debugService.stop();
        } else if (msg.type === 'evaluate') {
          const expr = String(msg.expression || '');
          const res = await debugService.evaluate(expr, msg.callFrameId);
          ws.send(JSON.stringify({ type: 'evalResult', expr, ...res }));
        }
      } catch (err: any) {
        ws.send(JSON.stringify({ type: 'output', stream: 'stderr', data: err?.message || 'Debug command error' }));
      }
    });
  });

  // Broadcast workspace file changes over /ws/events
  let debounceTimer: NodeJS.Timeout | null = null;
  let pendingChanges: Array<{ event: string; path: string }> = [];

  workspaceFs.onFsChange((event, relPath) => {
    pendingChanges.push({ event, path: relPath });
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const payload = JSON.stringify({ type: 'fs_batch', changes: pendingChanges });
      pendingChanges = [];
      for (const client of eventsWss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    }, 250);
  });

  // Handle interactive terminal sessions on /ws/terminal
  terminalWss.on('connection', (ws) => {
    const isWin = os.platform() === 'win32';
    let activeChild: ChildProcess | null = null;

    const sendJson = (obj: any) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(obj));
      }
    };

    sendJson({
      type: 'ready',
      cwd: workspaceFs.getRoot(),
      shell: isWin ? 'cmd.exe / powershell' : 'sh',
    });

    const killActive = () => {
      if (!activeChild) return;
      if (isWin && activeChild.pid) {
        spawn('taskkill', ['/pid', String(activeChild.pid), '/f', '/t'], { windowsHide: true });
      } else {
        activeChild.kill('SIGINT');
      }
      activeChild = null;
    };

    ws.on('message', (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString('utf-8'));
      } catch {
        return;
      }

      if (msg.type === 'exec' && typeof msg.command === 'string') {
        const command = msg.command.trim();
        if (!command) return;

        // If user already has a running process, send to stdin instead
        if (activeChild && activeChild.stdin?.writable) {
          activeChild.stdin.write(command + '\n');
          return;
        }

        const cwd = workspaceFs.getRoot();
        const shell = isWin ? 'cmd.exe' : '/bin/sh';
        const args = isWin ? ['/c', command] : ['-c', command];

        const child = spawn(shell, args, {
          cwd,
          env: { ...process.env, FORCE_COLOR: '0' },
          windowsHide: true,
        });
        activeChild = child;

        child.stdout?.on('data', (chunk: Buffer) => {
          sendJson({ type: 'output', stream: 'stdout', data: chunk.toString('utf-8') });
        });

        child.stderr?.on('data', (chunk: Buffer) => {
          sendJson({ type: 'output', stream: 'stderr', data: chunk.toString('utf-8') });
        });

        child.on('error', (err) => {
          sendJson({ type: 'output', stream: 'stderr', data: err.message });
        });

        child.on('close', (code) => {
          if (activeChild === child) {
            activeChild = null;
          }
          sendJson({ type: 'exit', code, cwd });
        });
      } else if (msg.type === 'stdin' && typeof msg.data === 'string') {
        if (activeChild && activeChild.stdin?.writable) {
          activeChild.stdin.write(msg.data);
        }
      } else if (msg.type === 'interrupt') {
        killActive();
        sendJson({ type: 'output', stream: 'stderr', data: '^C (Interrupted)' });
        sendJson({ type: 'exit', code: 130, cwd: workspaceFs.getRoot() });
      }
    });

    ws.on('close', () => {
      killActive();
    });
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = (request.url || '').split('?')[0];
    if (pathname === '/ws/terminal') {
      terminalWss.handleUpgrade(request, socket, head, (ws) => {
        terminalWss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/events') {
      eventsWss.handleUpgrade(request, socket, head, (ws) => {
        eventsWss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/debug') {
      debugWss.handleUpgrade(request, socket, head, (ws) => {
        debugWss.emit('connection', ws, request);
      });
    }
  });
}
