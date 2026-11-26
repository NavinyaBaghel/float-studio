import React, { useEffect, useState } from 'react';
import {
  Play,
  Square,
  StepForward,
  ArrowDownToLine,
  ArrowUpFromLine,
  Pause,
  Bug,
  Sparkles,
  Trash2,
  Circle,
  Terminal,
} from 'lucide-react';
import { useIDEStore } from '../../store';
import { useDebugStore } from '../../store/debugStore';
import { useComposerStore } from '../../store/composerStore';
import { flattenFileTree, cn } from '../../lib/utils';

export function DebugPanel() {
  const { files, activeFileId, openFile } = useIDEStore();
  const {
    status,
    entryFile,
    stopOnEntry,
    breakpoints,
    callFrames,
    variables,
    consoleLogs,
    evalHistory,
    setEntryFile,
    setStopOnEntry,
    toggleBreakpoint,
    connectSocket,
    launch,
    sendCommand,
    evaluate,
    clearLogs,
  } = useDebugStore();
  const { openComposer } = useComposerStore();

  const [evalInput, setEvalInput] = useState('');

  useEffect(() => {
    connectSocket();
  }, [connectSocket]);

  const flat = flattenFileTree(files);
  const runnableFiles = flat.filter(
    (f) => f.type === 'file' && /\.(js|mjs|cjs|ts|tsx)$/.test(f.path)
  );

  useEffect(() => {
    if (!entryFile) {
      const active = flat.find((f) => f.id === activeFileId);
      if (active && /\.(js|mjs|cjs|ts|tsx)$/.test(active.path)) {
        setEntryFile(active.path);
      } else if (runnableFiles[0]) {
        setEntryFile(runnableFiles[0].path);
      }
    }
  }, [entryFile, activeFileId, flat, runnableFiles, setEntryFile]);

  const allBreakpoints = Object.entries(breakpoints).flatMap(([filePath, lines]) =>
    lines.map((line) => ({ filePath, line }))
  );

  const handleDebugWithAI = () => {
    openComposer();
    const frameSummary = callFrames
      .slice(0, 5)
      .map((f) => `${f.functionName} (${f.filePath}:${f.line}:${f.column})`)
      .join('\n');
    const varSummary = variables
      .slice(0, 10)
      .map((v) => `${v.name}: ${v.value} (${v.type})`)
      .join('\n');
    const errSummary = consoleLogs
      .filter((l) => l.stream === 'stderr')
      .slice(-8)
      .map((l) => l.text)
      .join('');

    const prompt = `Help debug this paused execution in ${entryFile || 'workspace'}:
Status: ${status}

[Call Stack]
${frameSummary || 'Not paused'}

[Local Variables]
${varSummary || 'None captured'}

[Stderr / Errors]
${errSummary || 'None'}

Identify the root cause and propose a clean fix.`;

    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('composer-prompt', { detail: { prompt } }));
    }, 150);
  };

  return (
    <div className="flex flex-col h-full bg-[#010409] text-[#C9D1D9] font-sans select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] text-xs font-semibold text-[#8B949E] uppercase tracking-wider">
        <div className="flex items-center gap-1.5 text-white">
          <Bug size={14} className="text-amber-400" />
          <span>Run & Debug</span>
        </div>
        <span
          className={cn(
            'text-[9px] font-mono px-1.5 py-0.5 rounded border',
            status === 'paused'
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
              : status === 'running'
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
              : 'bg-white/5 text-[#8B949E] border-[#30363D]'
          )}
        >
          {status.toUpperCase()}
        </span>
      </div>

      {/* Launch & Stepping Controls */}
      <div className="p-3 border-b border-[#30363D]/60 flex flex-col gap-2.5">
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-mono text-[#8B949E] uppercase">Node / TSX Entry File</label>
          <select
            value={entryFile}
            onChange={(e) => setEntryFile(e.target.value)}
            className="w-full bg-[#0D1117] border border-[#30363D] rounded-md px-2 py-1.5 text-xs text-white font-mono outline-none focus:border-purple-500"
          >
            {runnableFiles.length === 0 && <option value="">No runnable JS/TS files</option>}
            {runnableFiles.map((f) => (
              <option key={f.path} value={f.path}>
                {f.path}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-[11px] text-[#8B949E] cursor-pointer">
          <input
            type="checkbox"
            checked={stopOnEntry}
            onChange={(e) => setStopOnEntry(e.target.checked)}
            className="accent-purple-600 rounded"
          />
          <span>Stop on entry line (`--inspect-brk`)</span>
        </label>

        <div className="flex items-center gap-1.5">
          {status === 'idle' ? (
            <button
              onClick={() => launch()}
              disabled={!entryFile}
              className="flex-1 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <Play size={13} fill="currentColor" /> Launch Debugger
            </button>
          ) : (
            <div className="flex-1 flex items-center gap-1 bg-[#0D1117] border border-[#30363D] rounded-md p-1 justify-around">
              {status === 'paused' ? (
                <DebugToolBtn icon={Play} title="Continue (F5)" onClick={() => sendCommand('continue')} color="text-emerald-400" />
              ) : (
                <DebugToolBtn icon={Pause} title="Pause" onClick={() => sendCommand('pause')} color="text-amber-400" />
              )}
              <DebugToolBtn icon={StepForward} title="Step Over (F10)" onClick={() => sendCommand('stepOver')} disabled={status !== 'paused'} />
              <DebugToolBtn icon={ArrowDownToLine} title="Step Into (F11)" onClick={() => sendCommand('stepInto')} disabled={status !== 'paused'} />
              <DebugToolBtn icon={ArrowUpFromLine} title="Step Out (Shift+F11)" onClick={() => sendCommand('stepOut')} disabled={status !== 'paused'} />
              <DebugToolBtn icon={Square} title="Stop" onClick={() => sendCommand('stop')} color="text-red-400" />
            </div>
          )}
        </div>

        <button
          onClick={handleDebugWithAI}
          className="w-full py-1.5 px-2.5 bg-purple-600/15 hover:bg-purple-600/25 text-purple-300 border border-purple-500/30 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles size={12} /> Debug State with Float AI
        </button>
      </div>

      {/* Sections: Variables, Call Stack, Breakpoints, Console */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-4 text-xs">
        {/* Local Variables */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] mb-1.5">
            Variables ({variables.length})
          </div>
          {variables.length === 0 ? (
            <div className="text-[11px] text-[#6E7681] italic">Pause at a breakpoint to inspect locals.</div>
          ) : (
            <div className="flex flex-col gap-1 bg-[#0D1117] border border-[#30363D] rounded-lg p-2 font-mono text-[11px]">
              {variables.map((v, i) => (
                <div key={`${v.name}-${i}`} className="flex items-center justify-between gap-2 truncate">
                  <span className="text-purple-300 truncate">{v.name}</span>
                  <span className="text-[#79C0FF] truncate max-w-[140px]" title={v.value}>
                    {v.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Call Stack */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] mb-1.5">
            Call Stack ({callFrames.length})
          </div>
          {callFrames.length === 0 ? (
            <div className="text-[11px] text-[#6E7681] italic">Not paused.</div>
          ) : (
            <div className="flex flex-col gap-1">
              {callFrames.map((f) => (
                <button
                  key={f.callFrameId}
                  onClick={() => openFile(f.filePath)}
                  className="text-left px-2 py-1 rounded bg-[#0D1117] hover:bg-white/5 border border-[#30363D]/60 flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="text-white font-mono truncate">{f.functionName}</span>
                  <span className="text-[#8B949E] font-mono text-[10px] shrink-0">
                    {f.filePath.split('/').pop()}:{f.line}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Breakpoints */}
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] mb-1.5">
            Breakpoints ({allBreakpoints.length})
          </div>
          {allBreakpoints.length === 0 ? (
            <div className="text-[11px] text-[#6E7681] italic">Click line gutter or press F9 in editor.</div>
          ) : (
            <div className="flex flex-col gap-1">
              {allBreakpoints.map((bp) => (
                <div
                  key={`${bp.filePath}:${bp.line}`}
                  className="flex items-center justify-between px-2 py-1 rounded bg-[#0D1117] border border-[#30363D]/60 text-[11px] font-mono"
                >
                  <button
                    onClick={() => openFile(bp.filePath)}
                    className="flex items-center gap-1.5 truncate text-[#C9D1D9] hover:text-white"
                  >
                    <Circle size={8} className="text-red-500 fill-red-500 shrink-0" />
                    <span className="truncate">{bp.filePath}:{bp.line}</span>
                  </button>
                  <button
                    onClick={() => toggleBreakpoint(bp.filePath, bp.line)}
                    className="text-[#8B949E] hover:text-red-400 ml-2"
                    title="Remove breakpoint"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Watch / Evaluate REPL + Console */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] flex items-center gap-1">
              <Terminal size={11} /> Debug Console & Eval
            </span>
            {(consoleLogs.length > 0 || evalHistory.length > 0) && (
              <button onClick={clearLogs} className="text-[10px] text-[#8B949E] hover:text-white">
                Clear
              </button>
            )}
          </div>

          <div className="bg-[#0D1117] border border-[#30363D] rounded-lg p-2 font-mono text-[10px] max-h-36 overflow-y-auto space-y-1">
            {consoleLogs.map((l, i) => (
              <div key={`log-${i}`} className={l.stream === 'stderr' ? 'text-red-400 whitespace-pre-wrap' : 'text-[#C9D1D9] whitespace-pre-wrap'}>
                {l.text}
              </div>
            ))}
            {evalHistory.map((ev, i) => (
              <div key={`ev-${i}`} className="border-t border-[#30363D]/40 pt-1">
                <div className="text-[#8B949E]">&gt; {ev.expr}</div>
                <div className={ev.isError ? 'text-red-400' : 'text-emerald-300'}>{ev.result}</div>
              </div>
            ))}
            {consoleLogs.length === 0 && evalHistory.length === 0 && (
              <div className="text-[#6E7681] italic">No output yet.</div>
            )}
          </div>

          <input
            type="text"
            value={evalInput}
            onChange={(e) => setEvalInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && evalInput.trim()) {
                evaluate(evalInput);
                setEvalInput('');
              }
            }}
            disabled={status !== 'paused'}
            placeholder={status === 'paused' ? 'Evaluate expression in frame...' : 'Pause to evaluate expressions'}
            className="w-full bg-[#0D1117] border border-[#30363D] rounded px-2 py-1 text-[11px] font-mono text-white placeholder:text-[#6E7681] outline-none focus:border-purple-500 disabled:opacity-50"
          />
        </div>
      </div>
    </div>
  );
}

function DebugToolBtn({
  icon: Icon,
  title,
  onClick,
  disabled,
  color = 'text-[#C9D1D9]',
}: {
  icon: any;
  title: string;
  onClick: () => void;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={cn(
        'p-1.5 rounded hover:bg-white/10 transition-colors disabled:opacity-30',
        color
      )}
    >
      <Icon size={14} />
    </button>
  );
}
