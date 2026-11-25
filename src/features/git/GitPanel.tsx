import React, { useState, useEffect, useCallback } from 'react';
import { useIDEStore } from '../../store';
import {
  GitBranch,
  Check,
  Minus,
  Sparkles,
  FileCode,
  Plus,
  RefreshCw,
  Loader2,
  CheckCheck,
  Bug,
  History,
} from 'lucide-react';
import { flattenFileTree, cn } from '../../lib/utils';

interface GitFileStatus {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
}

interface GitCommitLog {
  hash: string;
  author: string;
  relativeTime: string;
  message: string;
}

export function GitPanel() {
  const { files, openTabs, openFile, markTabModified, aiModel, workspaceMode } = useIDEStore();
  const [commitMessage, setCommitMessage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCommitted, setIsCommitted] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isLoadingGit, setIsLoadingGit] = useState(false);

  const [isRepo, setIsRepo] = useState(false);
  const [branch, setBranch] = useState('main');
  const [gitFiles, setGitFiles] = useState<GitFileStatus[]>([]);
  const [recentCommits, setRecentCommits] = useState<GitCommitLog[]>([]);

  const flat = flattenFileTree(files);

  const fetchGitState = useCallback(async () => {
    if (workspaceMode !== 'local') {
      setIsRepo(false);
      return;
    }
    setIsLoadingGit(true);
    try {
      const [statusRes, logRes] = await Promise.all([
        fetch('/api/git/status'),
        fetch('/api/git/log?limit=5'),
      ]);
      if (statusRes.ok) {
        const data = await statusRes.json();
        setIsRepo(Boolean(data.isRepo));
        setBranch(data.branch || 'main');
        setGitFiles(Array.isArray(data.files) ? data.files : []);
      }
      if (logRes.ok) {
        const logData = await logRes.json();
        setRecentCommits(Array.isArray(logData.commits) ? logData.commits : []);
      }
    } catch {
      // Keep previous state
    } finally {
      setIsLoadingGit(false);
    }
  }, [workspaceMode]);

  useEffect(() => {
    fetchGitState();
  }, [fetchGitState, files]);

  // Fallback for virtual mode
  const modifiedTabs = openTabs.filter((t) => t.isModified);
  const virtualChanged = modifiedTabs.map((t) => {
    const file = flat.find((f) => f.id === t.fileId);
    return {
      id: t.fileId,
      path: file?.path || 'unknown',
      status: 'M' as const,
    };
  });

  const stagedFiles = gitFiles.filter((f) => f.staged);
  const unstagedFiles = gitFiles.filter((f) => f.unstaged || (!f.staged && f.indexStatus === '?'));

  const handleStage = async (paths: string[]) => {
    await fetch('/api/git/stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
    });
    fetchGitState();
  };

  const handleUnstage = async (paths: string[]) => {
    await fetch('/api/git/unstage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths }),
    });
    fetchGitState();
  };

  const handleGenerateCommitMessage = async () => {
    if (isGenerating) return;
    setIsGenerating(true);

    let diffSnippet = '';
    if (workspaceMode === 'local' && isRepo) {
      try {
        const diffRes = await fetch('/api/git/diff');
        if (diffRes.ok) {
          const d = await diffRes.json();
          diffSnippet = (d.diff || '').slice(0, 4000);
        }
      } catch {
        // Ignore diff fetch error
      }
    }

    const changedPaths =
      isRepo && gitFiles.length > 0
        ? gitFiles.map((c) => c.path).join(', ')
        : virtualChanged.map((c) => c.path).join(', ');

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: aiModel,
          messages: [
            {
              role: 'user',
              parts: [
                {
                  text: `You are an expert Git commit assistant. Write a concise, professional Conventional Commit message (e.g. "feat(editor): add live diagnostics"). Output ONLY the single commit message line, no quotes, no markdown fences.\nModified files: ${changedPaths || 'workspace updates'}\n${diffSnippet ? `\nGit Diff:\n${diffSnippet}` : ''}`,
                },
              ],
            },
          ],
        }),
      });

      const data = await response.json();
      const message =
        data.text?.trim().replace(/^`+|`+$/g, '') || 'feat: update project codebase and workflows';
      setCommitMessage(message);
    } catch {
      setCommitMessage('feat: update workspace implementation');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCommit = async () => {
    if (!commitMessage.trim()) return;
    setCommitError(null);

    if (workspaceMode === 'local' && isRepo) {
      try {
        // Auto-stage all if nothing is staged explicitly (matching Cursor/VS Code convenience)
        if (stagedFiles.length === 0 && unstagedFiles.length > 0) {
          await handleStage([]);
        }
        const res = await fetch('/api/git/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: commitMessage.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setCommitError(data.error || 'Git commit failed');
          return;
        }
        useIDEStore.getState().addTerminalEntry({
          type: 'output',
          content: data.output || `Committed: ${commitMessage.trim()}`,
        });
        await fetchGitState();
      } catch (err: any) {
        setCommitError(err.message || 'Git commit error');
        return;
      }
    } else {
      for (const t of openTabs) {
        markTabModified(t.fileId, false);
      }
      useIDEStore.getState().addTerminalEntry({
        type: 'command',
        content: `git commit -m "${commitMessage.trim()}"`,
      });
    }

    setCommitMessage('');
    setIsCommitted(true);
    setTimeout(() => setIsCommitted(false), 2500);
  };

  return (
    <div className="flex flex-col h-full bg-[#010409] text-[#C9D1D9] font-sans select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] text-xs font-semibold text-[#8B949E] uppercase tracking-wider">
        <div className="flex items-center gap-1.5 text-white">
          <GitBranch size={14} className="text-purple-400" />
          <span>Source Control</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] bg-white/5 px-2 py-0.5 rounded font-mono text-[#8B949E] max-w-[90px] truncate">
            {branch}
          </span>
          <button
            onClick={fetchGitState}
            className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-white/5 transition-colors"
            title="Refresh Git status"
          >
            <RefreshCw size={12} className={isLoadingGit ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      <div className="p-3 flex flex-col gap-3 flex-1 overflow-y-auto">
        {/* BugBot PR Review Quick Action */}
        <button
          onClick={() => document.dispatchEvent(new Event('open-bugbot'))}
          className="w-full py-1.5 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
        >
          <Bug size={13} /> BugBot Automated PR Review
        </button>

        {/* Commit Input Box */}
        <div className="flex flex-col gap-2">
          <div className="relative">
            <textarea
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Commit message..."
              rows={3}
              className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg p-2.5 text-xs text-white placeholder:text-[#8B949E] outline-none focus:border-purple-500 transition-colors resize-none"
            />
            <button
              onClick={handleGenerateCommitMessage}
              disabled={isGenerating}
              className="absolute right-2 bottom-3 flex items-center gap-1 px-2 py-1 rounded bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 text-[10px] font-medium border border-purple-500/30 transition-colors disabled:opacity-50"
              title="Generate commit message with AI"
            >
              {isGenerating ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
              AI Msg
            </button>
          </div>

          {commitError && (
            <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/20 rounded px-2 py-1">
              {commitError}
            </div>
          )}

          <button
            onClick={handleCommit}
            disabled={!commitMessage.trim()}
            className={cn(
              'w-full py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
              commitMessage.trim()
                ? 'bg-purple-600 hover:bg-purple-500 text-white shadow-sm'
                : 'bg-white/5 text-[#8B949E] cursor-not-allowed'
            )}
          >
            {isCommitted ? (
              <>
                <CheckCheck size={14} className="text-emerald-400" /> Committed!
              </>
            ) : (
              <>
                <Check size={14} /> Commit {stagedFiles.length > 0 ? `(${stagedFiles.length} Staged)` : 'Changes'}
              </>
            )}
          </button>
        </div>

        {/* Real Git Repo View */}
        {workspaceMode === 'local' && isRepo ? (
          <>
            {stagedFiles.length > 0 && (
              <div className="flex flex-col gap-1 mt-1">
                <div className="flex items-center justify-between text-xs text-[#8B949E] pb-1 border-b border-[#30363D]/60">
                  <span className="font-semibold uppercase tracking-wider text-[10px]">
                    Staged Changes ({stagedFiles.length})
                  </span>
                  <button
                    onClick={() => handleUnstage([])}
                    className="text-[10px] text-[#8B949E] hover:text-white"
                    title="Unstage all"
                  >
                    Unstage All
                  </button>
                </div>
                {stagedFiles.map((file) => (
                  <div
                    key={`staged-${file.path}`}
                    className="flex items-center justify-between p-1.5 rounded hover:bg-white/5 text-xs group"
                  >
                    <div
                      onClick={() => openFile(file.path)}
                      className="flex items-center gap-2 truncate cursor-pointer flex-1"
                    >
                      <FileCode size={13} className="text-emerald-400 shrink-0" />
                      <span className="truncate font-mono text-[11px] text-[#C9D1D9]">{file.path}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleUnstage([file.path])}
                        className="p-0.5 text-[#8B949E] hover:text-white opacity-0 group-hover:opacity-100"
                        title="Unstage file"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="text-[10px] font-bold text-emerald-400 font-mono px-1 rounded bg-emerald-400/10">
                        {file.indexStatus}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1 mt-1">
              <div className="flex items-center justify-between text-xs text-[#8B949E] pb-1 border-b border-[#30363D]/60">
                <span className="font-semibold uppercase tracking-wider text-[10px]">
                  Changes ({unstagedFiles.length})
                </span>
                {unstagedFiles.length > 0 && (
                  <button
                    onClick={() => handleStage([])}
                    className="text-[10px] text-[#8B949E] hover:text-white"
                    title="Stage all"
                  >
                    Stage All
                  </button>
                )}
              </div>

              {unstagedFiles.length === 0 ? (
                <div className="text-xs text-[#8B949E] italic py-3 text-center">
                  Working tree clean.
                </div>
              ) : (
                unstagedFiles.map((file) => (
                  <div
                    key={`unstaged-${file.path}`}
                    className="flex items-center justify-between p-1.5 rounded hover:bg-white/5 text-xs group"
                  >
                    <div
                      onClick={() => openFile(file.path)}
                      className="flex items-center gap-2 truncate cursor-pointer flex-1"
                    >
                      <FileCode size={13} className="text-[#8B949E] group-hover:text-purple-400 shrink-0" />
                      <span className="truncate font-mono text-[11px] text-[#C9D1D9]">{file.path}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleStage([file.path])}
                        className="p-0.5 text-[#8B949E] hover:text-white opacity-0 group-hover:opacity-100"
                        title="Stage file"
                      >
                        <Plus size={12} />
                      </button>
                      <span className="text-[10px] font-bold text-yellow-400 font-mono px-1 rounded bg-yellow-400/10">
                        {file.worktreeStatus === '?' || file.indexStatus === '?' ? 'U' : file.worktreeStatus}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {recentCommits.length > 0 && (
              <div className="flex flex-col gap-1.5 mt-2 pt-2 border-t border-[#30363D]/60">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8B949E]">
                  <History size={11} /> Recent Commits
                </div>
                {recentCommits.map((c) => (
                  <div key={c.hash} className="text-[11px] px-1.5 py-1 rounded bg-[#0D1117] border border-[#30363D]/50">
                    <div className="text-[#C9D1D9] truncate">{c.message}</div>
                    <div className="text-[10px] text-[#8B949E] font-mono mt-0.5 flex justify-between">
                      <span>{c.hash} · {c.author}</span>
                      <span>{c.relativeTime}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : (
          /* Virtual Mode Fallback */
          <div className="flex flex-col gap-1 mt-2">
            <div className="flex items-center justify-between text-xs text-[#8B949E] pb-1 border-b border-[#30363D]/60">
              <span className="font-semibold uppercase tracking-wider text-[11px]">
                Changes ({virtualChanged.length})
              </span>
            </div>

            {virtualChanged.length === 0 ? (
              <div className="text-xs text-[#8B949E] italic py-4 text-center">
                No unstaged changes in working tree.
              </div>
            ) : (
              virtualChanged.map((file) => (
                <div
                  key={file.id}
                  onClick={() => openFile(file.id)}
                  className="flex items-center justify-between p-1.5 rounded hover:bg-white/5 cursor-pointer text-xs group transition-colors"
                >
                  <div className="flex items-center gap-2 truncate">
                    <FileCode size={13} className="text-[#8B949E] group-hover:text-purple-400 shrink-0" />
                    <span className="truncate font-mono text-[11px] text-[#C9D1D9]">{file.path}</span>
                  </div>
                  <span className="text-[10px] font-bold text-yellow-400 font-mono px-1 rounded bg-yellow-400/10 shrink-0">
                    {file.status}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
