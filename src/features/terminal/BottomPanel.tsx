import React, { useState, useRef, useEffect } from 'react';
import { useIDEStore } from '../../store';
import { useComposerStore } from '../../store/composerStore';
import {
  X,
  Sparkles,
  Play,
  RotateCcw,
  AlertCircle,
  AlertTriangle,
  Info,
  CheckCircle,
  Trash2,
  Terminal as TerminalIcon,
  ChevronRight,
  ArrowRight,
  Loader2,
} from 'lucide-react';
import { cn, flattenFileTree } from '../../lib/utils';
import { getByokHeaders } from '../../lib/floatBrain';

export function BottomPanel() {
  const {
    toggleBottomPanel,
    terminalEntries,
    addTerminalEntry,
    files,
    openFile,
    diagnostics,
    workspaceMode,
    activeBottomTab: activeTab,
    setActiveBottomTab: setActiveTab,
  } = useIDEStore();
  const { openComposer, addMessage } = useComposerStore();

  // Terminal state
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showCmdK, setShowCmdK] = useState(false);
  const [cmdKPrompt, setCmdKPrompt] = useState('');
  const [cmdKError, setCmdKError] = useState<string | null>(null);
  const [isGeneratingCmd, setIsGeneratingCmd] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [shellCwd, setShellCwd] = useState<string>('');
  const wsRef = useRef<WebSocket | null>(null);
  const terminalEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    terminalEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [terminalEntries]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/terminal`);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => {
      setWsConnected(false);
      setIsRunning(false);
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'ready') {
          if (msg.cwd) setShellCwd(msg.cwd);
        } else if (msg.type === 'output') {
          const text = String(msg.data || '').replace(/\x1b\[[0-9;]*m/g, '').trimEnd();
          if (text) {
            useIDEStore.getState().addTerminalEntry({
              type: msg.stream === 'stderr' ? 'error' : 'output',
              content: text,
            });
          }
        } else if (msg.type === 'exit') {
          setIsRunning(false);
          if (msg.cwd) setShellCwd(msg.cwd);
          if (typeof msg.code === 'number' && msg.code !== 0) {
            useIDEStore.getState().addTerminalEntry({
              type: 'error',
              content: `Process exited with code ${msg.code}`,
            });
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, []);

  const handleFixWithAI = (errorContent: string, context?: string) => {
    openComposer();
    const prompt = `Please fix this error:\n\n${errorContent}${context ? `\n\nContext: ${context}` : ''}`;
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('composer-prompt', { detail: { prompt } }));
    }, 100);
  };

  const handleInterrupt = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
    }
  };

  const executeCommand = (cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;

    setHistory((prev) => [...prev, trimmed]);
    setHistoryIndex(-1);

    if (trimmed === 'clear' || trimmed === 'cls') {
      useIDEStore.setState({ terminalEntries: [] });
      return;
    }

    addTerminalEntry({ type: 'command', content: trimmed });

    // Execute via real WebSocket shell when connected
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      setIsRunning(true);
      wsRef.current.send(JSON.stringify({ type: 'exec', command: trimmed }));
      return;
    }

    // Fallback when WS is disconnected
    const flat = flattenFileTree(files);
    if (trimmed === 'ls' || trimmed === 'dir') {
      const fileList = flat.map((f) => `${f.type === 'folder' ? '📁' : '📄'} ${f.path}`).join('   ');
      addTerminalEntry({ type: 'output', content: fileList || 'Empty workspace.' });
      return;
    }

    addTerminalEntry({
      type: 'error',
      content: 'Terminal WebSocket is disconnected. Reopen panel or check server connection.',
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      executeCommand(input);
      setInput('');
    } else if (e.key === 'ArrowUp') {
      if (history.length > 0) {
        const nextIdx = historyIndex + 1 < history.length ? historyIndex + 1 : historyIndex;
        setHistoryIndex(nextIdx);
        setInput(history[history.length - 1 - nextIdx] || '');
      }
    } else if (e.key === 'ArrowDown') {
      if (historyIndex > 0) {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setInput(history[history.length - 1 - nextIdx] || '');
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setInput('');
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      setShowCmdK(!showCmdK);
    }
  };

  const handleGenerateCommand = async () => {
    if (!cmdKPrompt.trim() || isGeneratingCmd) return;
    setIsGeneratingCmd(true);
    setCmdKError(null);

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getByokHeaders(),
        },
        body: JSON.stringify({
          model: 'gemini-4-hydrogen',
          messages: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are Terminal AI. Convert the following natural language request into a single, executable shell command. Output ONLY the raw shell command, nothing else.\nRequest: ${cmdKPrompt}`,
                },
              ],
            },
          ],
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.text) {
        throw new Error(data.error || `AI command generation failed (HTTP ${response.status})`);
      }
      const generated = data.text.trim().replace(/^`+|`+$/g, '');
      setInput(generated);
      setShowCmdK(false);
      setCmdKPrompt('');
      setTimeout(() => inputRef.current?.focus(), 50);
    } catch (err: any) {
      setCmdKError(err?.message || 'Failed to generate command.');
    } finally {
      setIsGeneratingCmd(false);
    }
  };

  // Compute problems dynamically from live Monaco diagnostics + terminal errors
  const errorEntries = terminalEntries.filter((e) => e.type === 'error');
  const totalProblems = diagnostics.length + errorEntries.length;

  return (
    <div className="h-full flex flex-col bg-[#010409] font-sans min-w-0">
      {/* Panel Tab Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#30363D] select-none pr-2 shrink-0 h-9 bg-[#0B0E14] min-w-0 overflow-x-auto">
        <div className="flex h-full shrink-0">
          <Tab
            name="TERMINAL"
            icon={TerminalIcon}
            isActive={activeTab === 'terminal'}
            onClick={() => setActiveTab('terminal')}
          />
          <Tab
            name="PROBLEMS"
            icon={AlertCircle}
            isActive={activeTab === 'problems'}
            badge={totalProblems > 0 ? totalProblems : undefined}
            onClick={() => setActiveTab('problems')}
          />
          <Tab
            name="OUTPUT"
            icon={Info}
            isActive={activeTab === 'output'}
            onClick={() => setActiveTab('output')}
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeTab === 'terminal' && (
            <>
              <span className={cn(
                'text-[10px] font-mono px-1.5 py-0.5 rounded border whitespace-nowrap',
                wsConnected
                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                  : 'bg-red-500/10 text-red-400 border-red-500/30'
              )} title={shellCwd || 'Shell session'}>
                {wsConnected ? (isRunning ? 'RUNNING' : 'LIVE SHELL') : 'OFFLINE'}
              </span>
              {isRunning && (
                <button
                  type="button"
                  onClick={handleInterrupt}
                  className="px-2 py-0.5 rounded text-[11px] font-mono bg-red-500/15 text-red-400 border border-red-500/30 hover:bg-red-500/25 transition-colors whitespace-nowrap"
                  title="Interrupt process (Ctrl+C)"
                >
                  Stop (Ctrl+C)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCmdKError(null);
                  setShowCmdK(!showCmdK);
                }}
                className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-purple-500/10 text-purple-400 border border-purple-500/30 hover:bg-purple-500/20 transition-colors whitespace-nowrap"
                title="Generate terminal command with AI (Cmd+K)"
              >
                <Sparkles size={11} /> Cmd+K AI
              </button>
              <button
                type="button"
                onClick={() => useIDEStore.setState({ terminalEntries: [] })}
                className="p-1 text-[#8B949E] hover:text-white hover:bg-white/10 rounded transition-colors"
                title="Clear Terminal"
              >
                <Trash2 size={13} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={toggleBottomPanel}
            className="p-1 text-[#8B949E] hover:bg-white/10 hover:text-white rounded transition-colors"
            title="Close Panel"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Terminal Cmd+K Floating Input */}
      {showCmdK && activeTab === 'terminal' && (
        <div className="border-b border-[#30363D] bg-[#12171F] flex flex-col gap-1.5 p-2 shrink-0 animate-in fade-in duration-100">
          <div className="flex items-center gap-2">
            <Sparkles size={14} className="text-purple-400 shrink-0 ml-1" />
            <input
              type="text"
              value={cmdKPrompt}
              onChange={(e) => setCmdKPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleGenerateCommand();
                else if (e.key === 'Escape') setShowCmdK(false);
              }}
              placeholder="Describe what command you want (e.g. 'Search for console.log in src', 'Run test suite')..."
              className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-[#8B949E]"
              autoFocus
            />
            <button
              type="button"
              onClick={handleGenerateCommand}
              disabled={!cmdKPrompt.trim() || isGeneratingCmd}
              className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs font-medium flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              {isGeneratingCmd ? <Loader2 size={12} className="animate-spin" /> : <ArrowRight size={12} />}
              Generate
            </button>
            <button
              type="button"
              onClick={() => setShowCmdK(false)}
              className="p-1 text-[#8B949E] hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
          {cmdKError && (
            <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/20 rounded px-2 py-1">
              {cmdKError}
            </div>
          )}
        </div>
      )}

      {/* Panel Content Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 font-mono text-xs">
        {activeTab === 'terminal' && (
          <div className="flex flex-col gap-1 text-[#C9D1D9]">
            {terminalEntries.length === 0 ? (
              <div className="text-[#8B949E] italic px-2 py-1 text-xs">
                Live shell ready {shellCwd ? `in ${shellCwd}` : ''}. Type real OS commands or press <span className="text-purple-400 font-semibold">Cmd+K</span> for AI command generation.
              </div>
            ) : (
              terminalEntries.map((entry) => (
                <div
                  key={entry.id}
                  className={cn(
                    'px-2 py-0.5 rounded leading-relaxed flex items-start justify-between group',
                    entry.type === 'error'
                      ? 'bg-red-500/10 border border-red-500/20 text-red-400'
                      : entry.type === 'command'
                      ? 'font-bold text-[#79C0FF]'
                      : 'text-[#C9D1D9]'
                  )}
                >
                  <div className="flex items-start gap-2 whitespace-pre-wrap flex-1">
                    {entry.type === 'command' && <span className="text-[#7EE787] shrink-0">$</span>}
                    <span>{entry.content}</span>
                  </div>

                  {/* Fix with AI Button on Error Lines */}
                  {entry.type === 'error' && (
                    <button
                      onClick={() => handleFixWithAI(entry.content)}
                      className="ml-3 shrink-0 flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600 hover:bg-purple-500 text-white text-[10px] font-sans font-medium transition-colors shadow-sm"
                      title="Fix this error with Cursor Composer"
                    >
                      <Sparkles size={11} />
                      Fix with AI
                    </button>
                  )}
                </div>
              ))
            )}

            {/* Terminal Input Line */}
            <div className="flex items-center px-2 mt-2">
              <span className="text-[#7EE787] mr-2 font-bold">$</span>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                className="flex-1 bg-transparent outline-none caret-[#79C0FF] text-[#C9D1D9]"
                placeholder={isRunning ? 'Process running (type stdin or click Stop)...' : 'Run real shell command (e.g. git status, npx tsc --noEmit, dir)...'}
              />
            </div>
            <div ref={terminalEndRef} />
          </div>
        )}

        {/* Problems Diagnostics Tab */}
        {activeTab === 'problems' && (
          <div className="flex flex-col gap-2 p-2">
            {totalProblems === 0 ? (
              <div className="flex items-center gap-2 text-emerald-400 py-3 px-2">
                <CheckCircle size={15} />
                <span>No problems detected in workspace files.</span>
              </div>
            ) : (
              <>
                {diagnostics.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2.5 bg-[#161B22] border border-[#30363D] rounded-lg text-xs"
                  >
                    <div
                      onClick={() => openFile(d.filePath)}
                      className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0"
                    >
                      {d.severity === 'error' ? (
                        <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle size={15} className="text-amber-400 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="text-white font-medium truncate">{d.message}</div>
                        <div className="text-[#8B949E] text-[11px] font-mono mt-0.5">
                          {d.filePath}:{d.line}:{d.column} {d.source ? `(${d.source})` : ''}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleFixWithAI(`${d.filePath}:${d.line}:${d.column} - ${d.message}`)}
                      className="ml-3 shrink-0 flex items-center gap-1 px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs font-sans font-medium transition-colors"
                    >
                      <Sparkles size={12} />
                      Fix with AI
                    </button>
                  </div>
                ))}
                {errorEntries.map((err, i) => (
                  <div
                    key={`term-err-${i}`}
                    className="flex items-center justify-between p-2.5 bg-[#161B22] border border-[#30363D] rounded-lg text-xs"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-white font-medium">{err.content.split('\n')[0]}</div>
                        <div className="text-[#8B949E] text-[11px] font-mono mt-0.5">Terminal Diagnostic Output</div>
                      </div>
                    </div>

                    <button
                      onClick={() => handleFixWithAI(err.content)}
                      className="flex items-center gap-1 px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs font-sans font-medium transition-colors"
                    >
                      <Sparkles size={12} />
                      Fix with AI
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* Output Tab */}
        {activeTab === 'output' && (
          <div className="p-2 space-y-2 text-xs font-mono text-[#8B949E]">
            <div className="text-purple-400 font-semibold">[Float Studio AI Runtime]</div>
            <div>• Cursor Tab Autocomplete Engine: READY</div>
            <div>• Inline Edit (Cmd+K) Engine: READY</div>
            <div>• Multi-File Composer (Cmd+I) Agent: READY</div>
            <div>• Codebase Semantic Indexer: READY</div>
            <div>• Connected Model Router: ACTIVE</div>
          </div>
        )}
      </div>
    </div>
  );
}

function Tab({
  name,
  icon: Icon,
  isActive,
  badge,
  onClick,
}: {
  name: string;
  icon: any;
  isActive: boolean;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'px-2.5 flex items-center gap-1.5 text-[11px] font-semibold tracking-wider transition-colors border-b-2 select-none whitespace-nowrap',
        isActive
          ? 'border-purple-500 bg-white/5 text-white'
          : 'border-transparent text-[#8B949E] hover:text-[#C9D1D9]'
      )}
    >
      <Icon size={13} />
      <span>{name}</span>
      {badge !== undefined && (
        <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-red-500/20 text-red-400 font-mono">
          {badge}
        </span>
      )}
    </button>
  );
}
