import React, { useState, useRef, useEffect } from 'react';
import { useIDEStore } from '../../store';
import { useAIStore } from '../../store/aiStore';
import {
  Send,
  Plus,
  Sparkles,
  Paperclip,
  Square,
  Loader2,
  X,
  File as FileIcon,
  ShieldAlert,
  Bot,
  MessageSquare,
  Layers,
} from 'lucide-react';
import { cn, flattenFileTree } from '../../lib/utils';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ChangeSet } from '../../types';
import { DiffReviewModal } from '../agent/DiffReviewModal';
import { ModelSelector } from './ModelSelector';
import { AgentSelector } from './AgentSelector';
import { AgentManagerModal } from './AgentManagerModal';
import { INITIAL_MODELS, INITIAL_AGENTS } from './registry';
import { MentionPopup } from '../context/MentionPopup';
import { ContextTag } from '../context/contextEngine';
import {
  buildAgentSystemInstruction,
  buildWorkspaceContextBlock,
  getByokHeaders,
  respondToCommandApproval,
  streamAgentExecution,
} from '../../lib/floatBrain';

type QuickChatMode = 'agent' | 'ask' | 'plan';

export function AIPanel() {
  const {
    aiMessages,
    addAiMessage,
    clearAiMessages,
    aiContext,
    addAiContext,
    removeAiContext,
    activeFileId,
    files,
    settings,
  } = useIDEStore();
  const {
    selectedModel,
    setSelectedModel,
    selectedAgent,
    setSelectedAgent,
    models,
    setModels,
    agents,
    setAgents,
  } = useAIStore();

  const [input, setInput] = useState('');
  const [quickMode, setQuickMode] = useState<QuickChatMode>('agent');
  const [isLoading, setIsLoading] = useState(false);
  const [showMentionPopup, setShowMentionPopup] = useState(false);
  const [mentionFilter, setMentionFilter] = useState('');
  const [reviewingChangeSet, setReviewingChangeSet] = useState<ChangeSet | null>(null);
  const [isAgentManagerOpen, setIsAgentManagerOpen] = useState(false);
  const [pendingApproval, setPendingApproval] = useState<{ approvalId: string; command: string } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (models.length === 0) setModels(INITIAL_MODELS);
    if (agents.length === 0) setAgents(INITIAL_AGENTS);
  }, [models.length, agents.length, setModels, setAgents]);

  const activeAgent = agents.find((a) => a.id === selectedAgent) || agents[0];

  const messagesEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [aiMessages, pendingApproval]);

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

  const handleSelectMention = async (tag: ContextTag) => {
    const state = useIDEStore.getState();
    const flat = flattenFileTree(files);
    let content = '';

    if (tag.type === 'file') {
      const f = flat.find((item) => item.path === tag.name);
      content = f?.content || '';
    } else if (tag.type === 'terminal') {
      content = state.terminalEntries.slice(-10).map((t) => t.content).join('\n');
    } else if (tag.type === 'codebase') {
      try {
        const res = await fetch('/api/codebase/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getByokHeaders() },
          body: JSON.stringify({
            virtualFiles: flat.map((f) => ({ path: f.path, type: f.type, content: f.content })),
            query: input.trim() || 'architecture',
            topK: 5,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          content = (data.results || [])
            .map((r: any) => `${r.filePath}:${r.startLine}\n${r.content}`)
            .join('\n\n');
        }
      } catch {
        content = flat.map((item) => item.path).join(', ');
      }
    } else if (tag.type === 'problems') {
      const diags = state.diagnostics.map(
        (d) => `[${d.severity.toUpperCase()}] ${d.filePath}:${d.line}:${d.column} - ${d.message}`
      );
      const termErrs = state.terminalEntries
        .filter((e) => e.type === 'error')
        .slice(-5)
        .map((e) => e.content);
      content = [...diags, ...termErrs].join('\n') || 'No syntax or compiler diagnostics reported.';
    } else if (tag.type === 'web') {
      try {
        const res = await fetch('/api/context/web', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: input.replace(/@web/gi, '').trim() || 'TypeScript React documentation',
          }),
        });
        if (res.ok) {
          const data = await res.json();
          content = (data.results || [])
            .map((r: any) => `${r.title} (${r.url})\n${r.snippet}`)
            .join('\n\n');
        }
      } catch {
        content = 'Web search unavailable.';
      }
    } else if (tag.type === 'git') {
      try {
        const res = await fetch('/api/git/status');
        if (res.ok) {
          const data = await res.json();
          content = `Branch: ${data.branch}\nChanges: ${(data.files || []).map((f: any) => f.path).join(', ') || 'Clean'}`;
        }
      } catch {
        content = 'Git status unavailable.';
      }
    } else {
      content = `Context reference: ${tag.name}`;
    }

    addAiContext({ type: tag.type, name: tag.name, content });

    const lastAt = input.lastIndexOf('@');
    if (lastAt !== -1) {
      setInput(input.slice(0, lastAt));
    }
    setShowMentionPopup(false);
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setPendingApproval(null);
      setIsLoading(false);
    }
  };

  const handleRespondApproval = async (approved: boolean) => {
    if (!pendingApproval) return;
    const { approvalId } = pendingApproval;
    setPendingApproval(null);
    await respondToCommandApproval(approvalId, approved);
  };

  const attachActiveFile = () => {
    if (!activeFileId) return;
    const virtualFiles = flattenFileTree(files);
    const activeFile = virtualFiles.find((f) => f.id === activeFileId);

    if (activeFile && !aiContext.find((c) => c.name === activeFile.path)) {
      addAiContext({
        type: 'file',
        name: activeFile.path,
        content: activeFile.content || '',
      });
    }
  };

  const buildPromptWithContext = (userMessage: string) => {
    if (aiContext.length === 0) return userMessage;
    let contextString = `[Attached Context]\n`;
    for (const ctx of aiContext) {
      contextString += `\n--- ${ctx.name} ---\n${ctx.content}\n`;
    }
    return `${contextString}\n[User Request]\n${userMessage}`;
  };

  const handleSubmit = async (overrideText?: string) => {
    const rawText = (overrideText ?? input).trim();
    if (!rawText || isLoading) return;

    if (!overrideText) setInput('');

    const currentContext = [...aiContext];
    for (const ctx of currentContext) {
      removeAiContext(ctx.id);
    }

    const priorHistory = aiMessages.slice(-10);
    addAiMessage({ role: 'user', content: rawText });
    setIsLoading(true);

    const enrichedPrompt = currentContext.length > 0 ? buildPromptWithContext(rawText) : rawText;

    if (quickMode === 'agent') {
      await handleAgentSubmit(enrichedPrompt, priorHistory);
      return;
    }

    // Ask or Plan mode: multi-turn chat with active file context + project rules
    try {
      abortControllerRef.current = new AbortController();
      const startTime = Date.now();
      const { openTabs, terminalEntries, diagnostics } = useIDEStore.getState();

      const workspaceContext = buildWorkspaceContextBlock({
        files,
        activeFileId,
        openTabs,
        terminalEntries,
        diagnostics,
      });

      const baseSys =
        quickMode === 'plan'
          ? 'You are a principal software architect. Respond with a structured 3-part implementation plan: 1. Architecture & Scope, 2. Exact File Modification Breakdown, 3. Verification Steps.'
          : activeAgent?.systemInstructions ||
            'You are Cursor AI inside Float Studio. Give concise, accurate, code-grounded engineering answers.';

      const systemInstruction = buildAgentSystemInstruction(baseSys, files);

      const formattedHistory = priorHistory.map((m) => ({
        role: m.role,
        parts: [{ text: m.content }],
      }));
      formattedHistory.push({
        role: 'user',
        parts: [{ text: `${workspaceContext}\n${enrichedPrompt}` }],
      });

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getByokHeaders(),
        },
        signal: abortControllerRef.current.signal,
        body: JSON.stringify({
          messages: formattedHistory,
          model: selectedModel,
          agentId: selectedAgent,
          systemInstruction,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || 'AI service request failed');
      }

      const data = await response.json();
      const latency = Date.now() - startTime;
      addAiMessage({
        role: 'model',
        content: data.text,
        modelId: selectedModel,
        agentId: selectedAgent,
        latency,
      });
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        addAiMessage({
          role: 'model',
          content: `**Error**: ${error.message || 'Could not connect to AI service.'}`,
          modelId: selectedModel,
          agentId: selectedAgent,
        });
      }
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleAgentSubmit = async (userMessage: string, priorHistory: any[]) => {
    const state = useIDEStore.getState();
    const virtualFiles = flattenFileTree(state.files);
    const workspaceContext = buildWorkspaceContextBlock({
      files: state.files,
      activeFileId: state.activeFileId,
      openTabs: state.openTabs,
      terminalEntries: state.terminalEntries,
      diagnostics: state.diagnostics,
    });

    const historyBlock =
      priorHistory.length > 0
        ? `\n[Recent Conversation]\n${priorHistory
            .slice(-6)
            .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 500)}`)
            .join('\n')}\n`
        : '';

    const fullPrompt = buildAgentSystemInstruction(
      `${workspaceContext}${historyBlock}\n[User Request]\n${userMessage}`,
      state.files
    );

    const tempId = Math.random().toString(36).substring(7);
    addAiMessage({ id: tempId, role: 'model', content: '', events: [] } as any);
    abortControllerRef.current = new AbortController();
    const startTime = Date.now();

    try {
      let events: any[] = [];

      await streamAgentExecution({
        prompt: fullPrompt,
        virtualFiles,
        model: selectedModel,
        agentId: selectedAgent,
        autoRunCommands: Boolean(settings.autoRunTerminalCommands),
        signal: abortControllerRef.current.signal,
        callbacks: {
          onEvent: (ev) => {
            events = [...events, ev];
            useIDEStore.setState((s) => ({
              aiMessages: s.aiMessages.map((m) => (m.id === tempId ? { ...m, events } : m)),
            }));
          },
          onApprovalRequired: (payload) => {
            setPendingApproval(payload);
          },
          onError: (err) => {
            setPendingApproval(null);
            const latency = Date.now() - startTime;
            useIDEStore.setState((s) => ({
              aiMessages: s.aiMessages.map((m) =>
                m.id === tempId
                  ? {
                      ...m,
                      content: `**Error**: ${err.message || 'Agent task failed.'}`,
                      modelId: selectedModel,
                      agentId: selectedAgent,
                      latency,
                    }
                  : m
              ),
            }));
          },
          onResult: (res) => {
            setPendingApproval(null);
            const latency = Date.now() - startTime;
            const resolvedContent = res.error
              ? `**Error**: ${res.error}`
              : res.text || 'Agent completed with proposed changes.';
            useIDEStore.setState((s) => ({
              aiMessages: s.aiMessages.map((m) =>
                m.id === tempId
                  ? {
                      ...m,
                      content: resolvedContent,
                      changeSet: res.changeSet,
                      modelId: selectedModel,
                      agentId: selectedAgent,
                      latency,
                    }
                  : m
              ),
            }));
          },
        },
      });
    } catch (error: any) {
      if (error.name !== 'AbortError') {
        useIDEStore.setState((s) => ({
          aiMessages: s.aiMessages.map((m) =>
            m.id === tempId
              ? { ...m, content: `**Error**: ${error.message || 'Agent task failed.'}` }
              : m
          ),
        }));
      }
    } finally {
      setPendingApproval(null);
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#010409]">
      {/* Header */}
      <div className="flex flex-col gap-2.5 p-3 border-b border-[#30363D] select-none shrink-0 bg-[#0D1117]">
        <div className="flex items-center justify-between">
          {/* Quick Mode Switcher */}
          <div className="flex items-center bg-[#010409] p-0.5 rounded-lg border border-[#30363D]">
            <ModePill
              active={quickMode === 'agent'}
              onClick={() => setQuickMode('agent')}
              icon={Bot}
              label="Agent"
            />
            <ModePill
              active={quickMode === 'ask'}
              onClick={() => setQuickMode('ask')}
              icon={MessageSquare}
              label="Ask"
            />
            <ModePill
              active={quickMode === 'plan'}
              onClick={() => setQuickMode('plan')}
              icon={Layers}
              label="Plan"
            />
          </div>

          <button
            onClick={clearAiMessages}
            className="flex items-center gap-1 px-2 py-1 text-xs text-[#8B949E] hover:text-white hover:bg-white/5 rounded-md transition-colors"
            title="New Chat"
          >
            <Plus size={14} />
            <span className="text-[11px]">New</span>
          </button>
        </div>

        <div className="flex gap-2">
          <div className="flex-1 min-w-0">
            <AgentSelector
              activeAgentId={selectedAgent}
              onAgentChange={(agentId) => {
                setSelectedAgent(agentId);
                const agent = agents.find((a) => a.id === agentId);
                if (agent && agent.defaultModel) {
                  setSelectedModel(agent.defaultModel);
                }
              }}
              onAgentManagerOpen={() => document.dispatchEvent(new Event('open-agent-manager'))}
            />
          </div>
          <div className="flex-1 min-w-0">
            <ModelSelector
              activeModelId={selectedModel}
              onModelChange={setSelectedModel}
              agentId={selectedAgent}
            />
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3.5 flex flex-col gap-4">
        {aiMessages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center px-3 py-8">
            <div className="w-10 h-10 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center mb-3 text-purple-400">
              <Sparkles size={20} />
            </div>
            <p className="text-sm font-medium text-white mb-1">Float AI Assistant</p>
            <p className="text-xs text-[#8B949E] mb-5 max-w-[240px] leading-relaxed">
              Context-aware coding with <span className="font-mono text-purple-300">@files</span>,{' '}
              <span className="font-mono text-purple-300">@problems</span>,{' '}
              <span className="font-mono text-purple-300">@web</span>, and MCP tools.
            </p>
            <div className="w-full flex flex-col gap-1.5 text-left">
              <button
                onClick={() => handleSubmit('Explain the currently active file and its architecture')}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1117] hover:bg-[#161B22] border border-[#30363D] text-xs text-[#C9D1D9] transition-colors text-left"
              >
                Explain active file & architecture
              </button>
              <button
                onClick={() => handleSubmit('Inspect any active @problems or potential bugs and propose fixes')}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1117] hover:bg-[#161B22] border border-[#30363D] text-xs text-[#C9D1D9] transition-colors text-left"
              >
                Find & fix workspace issues
              </button>
            </div>
          </div>
        ) : (
          aiMessages.map((msg) => {
            const msgModel = models.find((m) => m.id === msg.modelId);
            const msgAgent = agents.find((a) => a.id === msg.agentId);

            return (
              <div
                key={msg.id}
                className={cn(
                  'text-sm',
                  msg.role === 'user' ? 'text-right' : 'text-left flex flex-col items-start'
                )}
              >
                {msg.role === 'model' && (msgModel || msgAgent || msg.latency) && (
                  <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] text-[#8B949E]">
                    {msgAgent && <span>{msgAgent.name}</span>}
                    {msgAgent && msgModel && <span>·</span>}
                    {msgModel && <span>{msgModel.displayName}</span>}
                    {msg.latency && (
                      <>
                        <span>·</span>
                        <span>{(msg.latency / 1000).toFixed(1)}s</span>
                      </>
                    )}
                  </div>
                )}

                {msg.events && msg.events.length > 0 && (
                  <div className="mb-2 w-full">
                    <div className="bg-[#0D1117] border border-[#30363D] rounded-lg p-2 text-[11px] text-[#8B949E] flex flex-col gap-1">
                      {msg.events.map((ev: any, i: number) => (
                        <div key={i} className="flex items-center gap-2">
                          {i === msg.events!.length - 1 && isLoading ? (
                            <Loader2 size={11} className="animate-spin text-[#7C3AED] shrink-0" />
                          ) : (
                            <div className="w-1.5 h-1.5 rounded-full bg-[#7EE787] shrink-0" />
                          )}
                          <span className="truncate">{ev.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(msg.content || msg.role === 'user') && (
                  <div
                    className={cn(
                      'inline-block max-w-full text-left p-3 rounded-xl text-xs leading-relaxed break-words [overflow-wrap:anywhere] overflow-x-hidden',
                      msg.role === 'user'
                        ? 'bg-[#7C3AED] text-white rounded-tr-sm'
                        : 'bg-[#0D1117] border border-[#30363D] rounded-tl-sm text-[#C9D1D9] prose prose-xs prose-invert'
                    )}
                  >
                    {msg.role === 'user' ? (
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    ) : (
                      <div className="markdown-body">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                )}

                {msg.changeSet && (
                  <div className="mt-2 w-full">
                    <div className="bg-[#0D1117] border border-[#30363D] rounded-lg overflow-hidden">
                      <div className="bg-[#161B22] border-b border-[#30363D] px-3 py-2 text-xs font-semibold flex justify-between items-center text-[#C9D1D9]">
                        <span>Proposed Changes</span>
                        <span className="text-[#8B949E] font-normal">
                          {msg.changeSet.changes.length} files
                        </span>
                      </div>
                      <div className="p-3 text-xs">
                        {msg.changeSet.changes.map((c: any, i: number) => (
                          <div key={i} className="flex items-center justify-between py-1">
                            <span className="text-[#79C0FF] font-mono truncate mr-2">{c.path}</span>
                            <span
                              className={cn(
                                'px-1.5 py-0.5 rounded text-[10px] uppercase font-bold',
                                c.operation === 'create'
                                  ? 'bg-[#7EE787]/20 text-[#7EE787]'
                                  : c.operation === 'delete'
                                  ? 'bg-red-500/20 text-red-500'
                                  : 'bg-[#FFA657]/20 text-[#FFA657]'
                              )}
                            >
                              {c.operation}
                            </span>
                          </div>
                        ))}
                        <div className="mt-3 flex gap-2">
                          {msg.changeSet.status === 'pending' ? (
                            <button
                              className="flex-1 py-1.5 bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-md transition-colors font-medium"
                              onClick={() => setReviewingChangeSet(msg.changeSet!)}
                            >
                              Review Changes
                            </button>
                          ) : (
                            <div
                              className={cn(
                                'flex-1 py-1.5 text-center rounded-md font-medium text-xs',
                                msg.changeSet.status === 'applied'
                                  ? 'bg-[#7EE787]/20 text-[#7EE787]'
                                  : 'bg-red-500/20 text-red-500'
                              )}
                            >
                              Changes {msg.changeSet.status}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}

        {pendingApproval && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <ShieldAlert size={14} /> Run command?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => handleRespondApproval(false)}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-red-500/20 text-[#C9D1D9] text-[11px]"
                >
                  Deny
                </button>
                <button
                  onClick={() => handleRespondApproval(true)}
                  className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium"
                >
                  Run
                </button>
              </div>
            </div>
            <pre className="p-2 rounded bg-[#010409] border border-[#30363D] font-mono text-[11px] text-white overflow-x-auto">
              $ {pendingApproval.command}
            </pre>
          </div>
        )}

        <div ref={messagesEndRef} />
        {isLoading && !pendingApproval && (
          <div className="text-sm text-left">
            <div className="inline-block px-3 py-2 rounded-xl bg-[#0D1117] border border-[#30363D]">
              <div className="flex gap-1 items-center h-4">
                <div className="w-1.5 h-1.5 rounded-full bg-[#8B949E] animate-bounce" />
                <div
                  className="w-1.5 h-1.5 rounded-full bg-[#8B949E] animate-bounce"
                  style={{ animationDelay: '150ms' }}
                />
                <div
                  className="w-1.5 h-1.5 rounded-full bg-[#8B949E] animate-bounce"
                  style={{ animationDelay: '300ms' }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Composer Box */}
      <div className="p-3 border-t border-[#30363D] bg-[#010409] shrink-0">
        <div className="relative bg-[#0D1117] rounded-xl border border-[#30363D] focus-within:border-[#7C3AED] shadow-sm flex flex-col transition-colors">
          {aiContext.length > 0 && (
            <div className="p-2 pb-0 flex flex-wrap gap-1.5">
              {aiContext.map((ctx) => (
                <div
                  key={ctx.id}
                  className="flex items-center gap-1 px-2 py-0.5 bg-[#161B22] border border-[#30363D] rounded-md text-[11px] text-[#C9D1D9]"
                >
                  <FileIcon size={11} className="text-[#8B949E]" />
                  <span className="truncate max-w-[130px]">{ctx.name.split('/').pop()}</span>
                  <button
                    onClick={() => removeAiContext(ctx.id)}
                    className="ml-0.5 text-[#8B949E] hover:text-red-400"
                  >
                    <X size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
          {showMentionPopup && (
            <MentionPopup
              filter={mentionFilter}
              onSelect={handleSelectMention}
              onClose={() => setShowMentionPopup(false)}
            />
          )}
          <textarea
            value={input}
            onChange={handleInputChange}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              quickMode === 'ask'
                ? 'Ask about your code... (@ for context)'
                : quickMode === 'plan'
                ? 'Describe feature to architect & plan...'
                : 'Describe edits or tasks for Agent... (@ for context)'
            }
            className="w-full bg-transparent p-2.5 text-xs text-[#C9D1D9] outline-none resize-none min-h-[72px] max-h-[180px] leading-relaxed"
          />
          <div className="flex items-center justify-between px-2 pb-2 pt-0.5">
            <div className="flex items-center gap-1">
              <button
                onClick={attachActiveFile}
                disabled={
                  !activeFileId ||
                  aiContext.some(
                    (c) => c.name === flattenFileTree(files).find((f) => f.id === activeFileId)?.path
                  )
                }
                className="p-1.5 text-[#8B949E] hover:text-[#C9D1D9] disabled:opacity-40 disabled:cursor-not-allowed rounded-md transition-colors flex items-center gap-1 text-[11px]"
                title="Attach Active File"
              >
                <Paperclip size={13} />
                <span className="hidden sm:inline">Attach</span>
              </button>
              <button
                onClick={() => {
                  setMentionFilter('');
                  setShowMentionPopup((prev) => !prev);
                }}
                className="px-1.5 py-1 text-[#8B949E] hover:text-purple-400 rounded-md transition-colors flex items-center gap-1 text-[11px] font-mono font-semibold"
                title="Mention Context (@Files, @Codebase, @Problems, @Web)"
              >
                @ Context
              </button>
            </div>
            {isLoading ? (
              <button
                onClick={handleStop}
                className="p-1.5 bg-red-500/20 text-red-400 rounded-md hover:bg-red-500/30 transition-colors"
                title="Stop generation"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                onClick={() => handleSubmit()}
                disabled={!input.trim()}
                className="p-1.5 bg-[#7C3AED] text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#6D28D9] transition-colors"
              >
                <Send size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {reviewingChangeSet && (
        <DiffReviewModal changeSet={reviewingChangeSet} onClose={() => setReviewingChangeSet(null)} />
      )}

      {isAgentManagerOpen && <AgentManagerModal onClose={() => setIsAgentManagerOpen(false)} />}
    </div>
  );
}

function ModePill({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: any;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors',
        active ? 'bg-purple-600 text-white shadow-sm' : 'text-[#8B949E] hover:text-white'
      )}
    >
      <Icon size={11} />
      <span>{label}</span>
    </button>
  );
}
