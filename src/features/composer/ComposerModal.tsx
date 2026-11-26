import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  X,
  Maximize2,
  Minimize2,
  FileCode,
  Check,
  XCircle,
  RotateCcw,
  History,
  ChevronDown,
  ChevronRight,
  Plus,
  Loader2,
  Terminal,
  Layers,
  ShieldAlert,
} from 'lucide-react';
import { useComposerStore, ComposerMessage } from '../../store/composerStore';
import { useIDEStore } from '../../store';
import { flattenFileTree, cn } from '../../lib/utils';
import { Change, ChangeSet } from '../../types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { MentionPopup } from '../context/MentionPopup';
import { ContextTag, resolveContextTagsAsync } from '../context/contextEngine';
import {
  buildAgentSystemInstruction,
  buildWorkspaceContextBlock,
  respondToCommandApproval,
  streamAgentExecution,
} from '../../lib/floatBrain';

export function ComposerModal() {
  const {
    isOpen,
    closeComposer,
    docked,
    setDocked,
    messages,
    addMessage,
    isGenerating,
    setIsGenerating,
    activeChangeSet,
    setActiveChangeSet,
    createCheckpoint,
    checkpoints,
    restoreCheckpoint,
    acceptChange,
    rejectChange,
    acceptAllChanges,
    rejectAllChanges,
  } = useComposerStore();

  const { files, activeFileId, openTabs, terminalEntries, diagnostics, settings, updateSettings } = useIDEStore();
  const [input, setInput] = useState('');
  const [isPlanMode, setIsPlanMode] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isGenerating) {
        closeComposer();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, isGenerating, closeComposer]);
  const [contextTags, setContextTags] = useState<ContextTag[]>([]);
  const [showMentionPopup, setShowMentionPopup] = useState(false);
  const [mentionFilter, setMentionFilter] = useState('');
  const [showCheckpoints, setShowCheckpoints] = useState(false);
  const [expandedFiles, setExpandedFiles] = useState<Record<string, boolean>>({});
  const [pendingApproval, setPendingApproval] = useState<{ approvalId: string; command: string } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInput(val);

    const lastAt = val.lastIndexOf('@');
    if (lastAt !== -1 && lastAt >= val.length - 20) {
      const query = val.slice(lastAt + 1);
      if (!query.includes(' ')) {
        setMentionFilter(query);
        setShowMentionPopup(true);
        return;
      }
    }
    setShowMentionPopup(false);
  };

  const handleSelectMention = (tag: ContextTag) => {
    if (!contextTags.some((t) => t.id === tag.id && t.name === tag.name)) {
      setContextTags((prev) => [...prev, tag]);
    }
    const lastAt = input.lastIndexOf('@');
    if (lastAt !== -1) {
      setInput(input.slice(0, lastAt));
    }
    setShowMentionPopup(false);
  };

  const removeContextTag = (id: string) => {
    setContextTags((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeChangeSet]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen]);

  useEffect(() => {
    const handleSetPrompt = (e: any) => {
      if (e.detail?.prompt) {
        setInput(e.detail.prompt);
        setTimeout(() => inputRef.current?.focus(), 100);
      }
    };
    document.addEventListener('composer-prompt', handleSetPrompt);
    return () => document.removeEventListener('composer-prompt', handleSetPrompt);
  }, []);

  if (!isOpen) return null;

  const toggleFileExpand = (path: string) => {
    setExpandedFiles((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const handleSend = async () => {
    if (!input.trim() || isGenerating) return;

    const userPrompt = input.trim();
    setInput('');

    // Snapshot before starting
    createCheckpoint(`Before: "${userPrompt.slice(0, 25)}..."`);

    addMessage({
      role: 'user',
      content: userPrompt,
    });

    setIsGenerating(true);

    const virtualFiles = flattenFileTree(files);

    const resolvedTagsContext = await resolveContextTagsAsync(
      contextTags,
      files,
      terminalEntries,
      diagnostics,
      userPrompt
    );
    const contextPrefix = buildWorkspaceContextBlock({
      files,
      activeFileId,
      openTabs,
      terminalEntries,
      diagnostics,
    });

    const recentHistory = messages
      .slice(-6)
      .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 600)}`)
      .join('\n');
    const historyBlock = recentHistory ? `\n[Recent Conversation]\n${recentHistory}\n` : '';

    const planInstruction = isPlanMode
      ? `\n[PLAN MODE ACTIVE]: Structure this complex request into a clear 3-stage plan (Architecture Analysis, Step-by-Step File Breakdown, and Verification Strategy) before proposing code changes.\n`
      : '';

    const basePrompt = `${resolvedTagsContext}${contextPrefix}${historyBlock}${planInstruction}\n[User Instruction]\n${userPrompt}`;
    const fullPrompt = buildAgentSystemInstruction(basePrompt, files);
    setContextTags([]);

    try {
      let events: any[] = [];
      let finalContent = '';
      let streamError = '';
      let receivedChangeSet: ChangeSet | null = null;

      await streamAgentExecution({
        prompt: fullPrompt,
        virtualFiles,
        model: 'gemini-4-hydrogen',
        autoRunCommands: Boolean(settings.autoRunTerminalCommands),
        callbacks: {
          onEvent: (ev) => {
            events.push(ev);
          },
          onApprovalRequired: (payload) => {
            setPendingApproval(payload);
          },
          onError: (err) => {
            streamError = err.message || 'Composer request failed.';
          },
          onResult: (res) => {
            setPendingApproval(null);
            if (res.error) streamError = res.error;
            if (res.text) finalContent = res.text;
            if (res.changeSet) receivedChangeSet = res.changeSet;
          },
        },
      });

      if (streamError) {
        throw new Error(streamError);
      }

      addMessage({
        role: 'model',
        content: finalContent || 'Composer finished generating proposed changes.',
        events,
        changeSet: receivedChangeSet || undefined,
      });

      if (receivedChangeSet) {
        setActiveChangeSet(receivedChangeSet);
        const exp: Record<string, boolean> = {};
        (receivedChangeSet as ChangeSet).changes.forEach((c) => (exp[c.path] = true));
        setExpandedFiles(exp);
      }
    } catch (err: any) {
      console.error(err);
      addMessage({
        role: 'model',
        content: `Error: ${err.message || 'Failed to complete Composer request.'}`,
      });
    } finally {
      setPendingApproval(null);
      setIsGenerating(false);
    }
  };

  const handleRespondApproval = async (approved: boolean) => {
    if (!pendingApproval) return;
    const { approvalId } = pendingApproval;
    setPendingApproval(null);
    await respondToCommandApproval(approvalId, approved);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      handleSend();
    } else if (e.key === 'Escape' && !isGenerating) {
      closeComposer();
    }
  };

  return (
    <div
      className={cn(
        'z-50 bg-[#0B0F14]/95 backdrop-blur-xl border border-[#30363D] shadow-2xl flex flex-col font-sans transition-all duration-200',
        docked
          ? 'fixed right-0 top-0 bottom-0 w-[520px] border-l border-t-0 border-b-0 border-r-0'
          : 'fixed top-[8%] left-1/2 -translate-x-1/2 w-[92%] max-w-4xl h-[82vh] rounded-2xl'
      )}
    >
      {/* Composer Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-[#30363D] bg-[#010409]/60 shrink-0 select-none">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-400">
            <Sparkles size={14} />
          </div>
          <div>
            <span className="font-semibold text-sm text-white flex items-center gap-2">
              Composer <span className="text-[10px] text-purple-400 font-mono font-normal bg-purple-950/60 px-1.5 py-0.5 rounded border border-purple-800/50">Cmd + I</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Plan Mode Toggle */}
          <button
            onClick={() => setIsPlanMode(!isPlanMode)}
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors',
              isPlanMode
                ? 'bg-purple-600 text-white font-medium shadow-sm'
                : 'text-[#8B949E] hover:text-white bg-white/5'
            )}
            title="Plan Mode: Structure complex tasks before code edits"
          >
            <Layers size={13} />
            {isPlanMode ? 'Plan: ON' : 'Plan Mode'}
          </button>

          {/* Auto-Run (YOLO) Toggle */}
          <button
            onClick={() => updateSettings({ autoRunTerminalCommands: !settings.autoRunTerminalCommands })}
            className={cn(
              'flex items-center gap-1 px-2 py-1 text-[11px] font-mono rounded-md transition-colors border',
              settings.autoRunTerminalCommands
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'text-[#8B949E] hover:text-white bg-white/5 border-transparent'
            )}
            title="Ask-Before-Running vs Auto-Run terminal commands"
          >
            <Terminal size={12} />
            {settings.autoRunTerminalCommands ? 'YOLO: ON' : 'Ask Run'}
          </button>

          {/* Checkpoints Button */}
          <button
            onClick={() => setShowCheckpoints(!showCheckpoints)}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#8B949E] hover:text-white bg-white/5 hover:bg-white/10 rounded-md transition-colors"
            title="View Checkpoint Snapshots"
          >
            <History size={13} />
            Checkpoints ({checkpoints.length})
          </button>

          {/* Fixed Model Indicator */}
          <div className="bg-[#161B22] border border-[#30363D] rounded-md px-2.5 py-1 text-xs text-[#C9D1D9] flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span>Gemini 4 Hydrogen</span>
          </div>

          {/* Dock / Undock */}
          <button
            onClick={() => setDocked(!docked)}
            className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/10 rounded-md transition-colors"
            title={docked ? 'Floating window' : 'Dock to side'}
          >
            {docked ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          {/* Close */}
          <button
            onClick={closeComposer}
            className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/10 rounded-md transition-colors"
            title="Close (Esc)"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Checkpoints Drawer */}
      {showCheckpoints && (
        <div className="bg-[#12171F] border-b border-[#30363D] p-3 max-h-48 overflow-y-auto flex flex-col gap-2 shrink-0">
          <div className="text-xs font-semibold text-[#8B949E] uppercase tracking-wider flex items-center justify-between">
            <span>Project Snapshots / Checkpoints</span>
            <span className="text-[10px] lowercase text-[#8B949E]">restore to undo all agent changes</span>
          </div>
          {checkpoints.length === 0 ? (
            <div className="text-xs text-[#8B949E] italic py-2">No checkpoints created yet. A checkpoint is automatically recorded each time Composer starts.</div>
          ) : (
            checkpoints.map((cp) => (
              <div key={cp.id} className="flex items-center justify-between bg-[#010409] p-2 rounded border border-[#30363D]/60 text-xs">
                <div>
                  <div className="text-[#C9D1D9] font-medium">{cp.label}</div>
                  <div className="text-[10px] text-[#8B949E]">{new Date(cp.timestamp).toLocaleTimeString()} · {cp.files.length} root files</div>
                </div>
                <button
                  onClick={() => {
                    restoreCheckpoint(cp.id);
                    setShowCheckpoints(false);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 rounded text-xs transition-colors"
                >
                  <RotateCcw size={12} /> Restore
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* Messages & Execution Flow */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 text-xs text-[#C9D1D9]">
        {messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-[#8B949E]">
            <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-4">
              <Sparkles size={24} />
            </div>
            <h3 className="text-base font-semibold text-white mb-2">Cursor Composer Agent</h3>
            <p className="max-w-md text-xs leading-relaxed mb-6">
              Describe what you want to build or refactor. Composer can inspect, create, modify, and delete multiple files across your entire project simultaneously.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg w-full text-left">
              <button
                onClick={() => setInput('Add a robust dark/light theme switch with persistent state and icons')}
                className="p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors text-xs text-[#C9D1D9]"
              >
                🌓 Add theme switch with state
              </button>
              <button
                onClick={() => setInput('Implement a modern authentication service with error boundaries')}
                className="p-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors text-xs text-[#C9D1D9]"
              >
                🔐 Implement auth service
              </button>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={cn(
                'flex flex-col gap-2 p-3 rounded-xl border max-w-[95%]',
                msg.role === 'user'
                  ? 'self-end bg-purple-950/20 border-purple-500/30 text-purple-100'
                  : 'self-start bg-[#0D1117] border-[#30363D] text-[#C9D1D9]'
              )}
            >
              <div className="flex items-center gap-2 text-[10px] text-[#8B949E]">
                <span className="font-semibold text-white uppercase">{msg.role === 'user' ? 'You' : 'Composer'}</span>
                <span>· {new Date(msg.timestamp).toLocaleTimeString()}</span>
              </div>

              {msg.content && (
                <div className="prose prose-invert prose-xs max-w-none">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                </div>
              )}

              {/* Step Events */}
              {msg.events && msg.events.length > 0 && (
                <div className="flex flex-col gap-1 mt-2 pt-2 border-t border-[#30363D]/40">
                  {msg.events.map((ev, i) => (
                    <div key={i} className="flex items-center gap-2 text-[11px] text-[#8B949E] font-mono">
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                      <span>{ev.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {/* Live Multi-File Diff Cards */}
        {activeChangeSet && activeChangeSet.changes.length > 0 && (
          <div className="flex flex-col gap-3 my-2 p-3 bg-[#010409] border border-purple-500/40 rounded-xl shadow-lg">
            <div className="flex items-center justify-between pb-2 border-b border-[#30363D]">
              <div>
                <span className="font-semibold text-white text-sm">
                  Proposed Multi-File Changes ({activeChangeSet.changes.length} files)
                </span>
                <p className="text-[11px] text-[#8B949E]">{activeChangeSet.description}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={rejectAllChanges}
                  className="flex items-center gap-1 px-2.5 py-1 text-xs bg-white/5 hover:bg-white/10 text-[#C9D1D9] border border-white/10 rounded-md transition-colors"
                >
                  <XCircle size={13} className="text-red-400" /> Reject All
                </button>
                <button
                  onClick={acceptAllChanges}
                  className="flex items-center gap-1 px-3 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-md transition-colors shadow-sm"
                >
                  <Check size={13} /> Accept All
                </button>
              </div>
            </div>

            {/* Individual File Diff Cards */}
            <div className="flex flex-col gap-2">
              {activeChangeSet.changes.map((change) => {
                const isExpanded = !!expandedFiles[change.path];
                return (
                  <div
                    key={change.path}
                    className="border border-[#30363D] rounded-lg overflow-hidden bg-[#0D1117]"
                  >
                    <div
                      onClick={() => toggleFileExpand(change.path)}
                      className="flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-white/5 select-none"
                    >
                      <div className="flex items-center gap-2 font-mono text-xs text-[#C9D1D9]">
                        {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        <FileCode size={14} className="text-purple-400" />
                        <span className="font-semibold">{change.path}</span>
                        <span
                          className={cn(
                            'text-[10px] px-1.5 py-0.2 rounded font-sans uppercase font-medium',
                            change.operation === 'create'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : change.operation === 'delete'
                              ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                              : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          )}
                        >
                          {change.operation}
                        </span>
                        {change.status === 'applied' && (
                          <span className="text-emerald-400 text-[10px] font-sans font-medium">✓ Applied</span>
                        )}
                        {change.status === 'rejected' && (
                          <span className="text-red-400 text-[10px] font-sans font-medium">✗ Rejected</span>
                        )}
                      </div>

                      <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => rejectChange(change.path)}
                          disabled={change.status === 'applied'}
                          className="p-1 text-[#8B949E] hover:text-red-400 hover:bg-red-500/10 rounded transition-colors"
                          title="Reject this file"
                        >
                          <X size={14} />
                        </button>
                        <button
                          onClick={() => acceptChange(change.path)}
                          disabled={change.status === 'applied'}
                          className="flex items-center gap-1 px-2 py-0.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 rounded text-[11px] transition-colors"
                        >
                          <Check size={12} /> Accept
                        </button>
                      </div>
                    </div>

                    {/* Code Diff Body */}
                    {isExpanded && (
                      <div className="p-3 border-t border-[#30363D] bg-[#010409] font-mono text-[11px] max-h-72 overflow-y-auto">
                        <pre className="text-[#A6E22E] whitespace-pre-wrap">
                          {change.proposedContent || '(File deleted)'}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {pendingApproval && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                <ShieldAlert size={15} />
                Agent requests permission to run terminal command
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleRespondApproval(false)}
                  className="px-2.5 py-1 rounded bg-white/5 hover:bg-red-500/20 text-[#C9D1D9] hover:text-red-300 text-xs transition-colors"
                >
                  Deny
                </button>
                <button
                  onClick={() => handleRespondApproval(true)}
                  className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                >
                  Approve & Run
                </button>
              </div>
            </div>
            <pre className="p-2 rounded bg-[#010409] border border-[#30363D] font-mono text-[11px] text-white overflow-x-auto">
              $ {pendingApproval.command}
            </pre>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-3 border-t border-[#30363D] bg-[#010409]/80 shrink-0 flex flex-col gap-2">
        <div className="flex items-center justify-between text-[11px] text-[#8B949E] px-1">
          <div className="flex items-center gap-2">
            <span>Context:</span>
            <span className="bg-white/5 px-2 py-0.5 rounded text-white font-mono">
              {flattenFileTree(files).find((f) => f.id === activeFileId)?.path || 'Workspace'}
            </span>
            <span className="text-[#8B949E]">Press Cmd + Enter to run</span>
          </div>
          {isGenerating && (
            <div className="flex items-center gap-1 text-purple-400 font-medium">
              <Loader2 size={12} className="animate-spin" />
              <span>Composer is working...</span>
            </div>
          )}
        </div>

        {/* Attached Context Chips */}
        {contextTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1 pb-1">
            {contextTags.map((tag) => (
              <span
                key={tag.id + tag.name}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-300 text-[11px] font-mono"
              >
                <span>@{tag.name}</span>
                <button
                  onClick={() => removeContextTag(tag.id)}
                  className="hover:text-white transition-colors"
                >
                  <X size={10} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="relative flex items-end gap-2 bg-[#090D12] border border-[#30363D] rounded-xl p-2 focus-within:border-purple-500 transition-colors">
          {showMentionPopup && (
            <MentionPopup
              filter={mentionFilter}
              onSelect={handleSelectMention}
              onClose={() => setShowMentionPopup(false)}
            />
          )}

          <textarea
            ref={inputRef}
            value={input}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            placeholder="Ask Composer to create, refactor, or test across multiple files (type @ to reference context)..."
            rows={3}
            className="flex-1 bg-transparent outline-none resize-none text-white text-xs placeholder:text-[#8B949E]"
            disabled={isGenerating}
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isGenerating}
            className={cn(
              'p-2 rounded-lg font-medium text-xs transition-colors shrink-0 flex items-center justify-center',
              input.trim() && !isGenerating
                ? 'bg-purple-600 hover:bg-purple-500 text-white'
                : 'bg-white/5 text-[#8B949E] cursor-not-allowed'
            )}
          >
            <Send size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
