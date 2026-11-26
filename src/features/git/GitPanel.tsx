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
  GitPullRequest,
  ExternalLink,
  MessageSquarePlus,
  GitMerge,
} from 'lucide-react';
import { flattenFileTree, cn } from '../../lib/utils';
import { getByokHeaders } from '../../lib/floatBrain';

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

interface GitHubPullSummary {
  number: number;
  title: string;
  state: string;
  author: string;
  headRef: string;
  baseRef: string;
  htmlUrl: string;
  updatedAt: string;
}

interface GitHubPullFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

export function GitPanel() {
  const { files, openTabs, openFile, markTabModified, aiModel, workspaceMode } = useIDEStore();
  const [activeSubTab, setActiveSubTab] = useState<'changes' | 'pulls'>('changes');
  const [commitMessage, setCommitMessage] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isCommitted, setIsCommitted] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [isLoadingGit, setIsLoadingGit] = useState(false);

  const [isRepo, setIsRepo] = useState(false);
  const [branch, setBranch] = useState('main');
  const [gitFiles, setGitFiles] = useState<GitFileStatus[]>([]);
  const [recentCommits, setRecentCommits] = useState<GitCommitLog[]>([]);

  // GitHub Pull Requests state
  const [prRepoLabel, setPrRepoLabel] = useState<string>('');
  const [pulls, setPulls] = useState<GitHubPullSummary[]>([]);
  const [isLoadingPulls, setIsLoadingPulls] = useState(false);
  const [prError, setPrError] = useState<string | null>(null);
  const [selectedPr, setSelectedPr] = useState<GitHubPullSummary | null>(null);
  const [prFiles, setPrFiles] = useState<GitHubPullFile[]>([]);
  const [isLoadingPrFiles, setIsLoadingPrFiles] = useState(false);
  const [reviewComment, setReviewComment] = useState('');
  const [prActionMessage, setPrActionMessage] = useState<string | null>(null);
  const [isSubmittingPrAction, setIsSubmittingPrAction] = useState(false);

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
    setCommitError(null);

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
                  text: `You are an expert Git commit assistant. Write a concise, professional Conventional Commit message (e.g. "feat(editor): add live diagnostics"). Output ONLY the single commit message line, no quotes, no markdown fences.\nModified files: ${changedPaths || 'workspace updates'}\n${diffSnippet ? `\nGit Diff:\n${diffSnippet}` : ''}`,
                },
              ],
            },
          ],
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.text) {
        throw new Error(data.error || `AI commit generation failed (HTTP ${response.status})`);
      }
      const message = data.text.trim().replace(/^`+|`+$/g, '');
      setCommitMessage(message);
    } catch (err: any) {
      setCommitError(err?.message || 'Could not generate commit message.');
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

  const getGitHubHeaders = (): Record<string, string> => {
    const token = localStorage.getItem('float_byok_github') || '';
    return token ? { 'x-github-token': token } : {};
  };

  const fetchPullRequests = useCallback(async () => {
    if (workspaceMode !== 'local') {
      setPulls([]);
      setPrError('Switch to a local Git workspace to inspect GitHub Pull Requests.');
      return;
    }
    setIsLoadingPulls(true);
    setPrError(null);
    setPrActionMessage(null);
    try {
      const res = await fetch('/api/github/pulls', { headers: getGitHubHeaders() });
      const data = await res.json();
      if (!res.ok) {
        setPrError(data.error || 'Failed to load GitHub pull requests');
        setPulls([]);
      } else {
        setPrRepoLabel(data.owner && data.repo ? `${data.owner}/${data.repo}` : '');
        setPulls(Array.isArray(data.pulls) ? data.pulls : []);
      }
    } catch (err: any) {
      setPrError(err.message || 'Network error fetching GitHub PRs');
    } finally {
      setIsLoadingPulls(false);
    }
  }, [workspaceMode]);

  useEffect(() => {
    if (activeSubTab === 'pulls') {
      fetchPullRequests();
    }
  }, [activeSubTab, fetchPullRequests]);

  const handleSelectPr = async (pr: GitHubPullSummary) => {
    setSelectedPr(pr);
    setPrFiles([]);
    setPrActionMessage(null);
    setIsLoadingPrFiles(true);
    try {
      const res = await fetch(`/api/github/pulls/${pr.number}/files`, { headers: getGitHubHeaders() });
      const data = await res.json();
      if (res.ok) {
        setPrFiles(Array.isArray(data.files) ? data.files : []);
      } else {
        setPrError(data.error || 'Failed to load PR files');
      }
    } catch (err: any) {
      setPrError(err.message || 'Failed to load PR files');
    } finally {
      setIsLoadingPrFiles(false);
    }
  };

  const handleRunBugBotOnPr = async () => {
    if (!selectedPr) return;
    setIsSubmittingPrAction(true);
    setPrActionMessage(null);
    setPrError(null);
    try {
      const patches = prFiles
        .slice(0, 6)
        .map((f) => `File: ${f.filename} (+${f.additions}/-${f.deletions})\n${(f.patch || '').slice(0, 1200)}`)
        .join('\n\n');
      const res = await fetch('/api/ai/chat', {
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
                  text: `Review GitHub PR #${selectedPr.number} "${selectedPr.title}" (${selectedPr.headRef} -> ${selectedPr.baseRef}) as Float BugBot. Summarize potential bugs, security risks, or regressions concisely in Markdown bullets.\n\n${patches || 'No patch diff provided.'}`,
                },
              ],
            },
          ],
        }),
      });
      const data = await res.json();
      if (res.ok && data.text) {
        setReviewComment(data.text.trim());
        setPrActionMessage('Drafted BugBot AI review below. Click "Submit Review" to post on GitHub.');
      } else {
        setPrError(data.error || 'BugBot review generation failed');
      }
    } catch (err: any) {
      setPrError(err.message || 'BugBot review failed');
    } finally {
      setIsSubmittingPrAction(false);
    }
  };

  const handleSubmitPrReview = async () => {
    if (!selectedPr || !reviewComment.trim()) return;
    setIsSubmittingPrAction(true);
    setPrError(null);
    setPrActionMessage(null);
    try {
      const res = await fetch(`/api/github/pulls/${selectedPr.number}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getGitHubHeaders() },
        body: JSON.stringify({ body: reviewComment.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPrError(data.error || 'Failed to post PR review (configure GitHub PAT in Settings > BYOK Keys)');
      } else {
        setReviewComment('');
        setPrActionMessage(`Posted review comment to PR #${selectedPr.number}.`);
      }
    } catch (err: any) {
      setPrError(err.message || 'Failed to post review');
    } finally {
      setIsSubmittingPrAction(false);
    }
  };

  const handleMergePr = async () => {
    if (!selectedPr) return;
    setIsSubmittingPrAction(true);
    setPrError(null);
    setPrActionMessage(null);
    try {
      const res = await fetch(`/api/github/pulls/${selectedPr.number}/merge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getGitHubHeaders() },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setPrError(data.error || 'Failed to merge PR (check GitHub PAT write scope)');
      } else {
        setPrActionMessage(`Merged PR #${selectedPr.number} via squash merge.`);
        setSelectedPr(null);
        fetchPullRequests();
      }
    } catch (err: any) {
      setPrError(err.message || 'Merge failed');
    } finally {
      setIsSubmittingPrAction(false);
    }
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
            onClick={() => (activeSubTab === 'pulls' ? fetchPullRequests() : fetchGitState())}
            className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-white/5 transition-colors"
            title="Refresh"
          >
            <RefreshCw size={12} className={(isLoadingGit || isLoadingPulls) ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Changes | Pull Requests Sub-Tab Bar */}
      <div className="grid grid-cols-2 border-b border-[#30363D] bg-[#0D1117] text-[11px] font-medium">
        <button
          onClick={() => setActiveSubTab('changes')}
          className={cn(
            'py-1.5 flex items-center justify-center gap-1.5 transition-colors border-b-2',
            activeSubTab === 'changes'
              ? 'border-purple-500 text-white bg-purple-500/5'
              : 'border-transparent text-[#8B949E] hover:text-white'
          )}
        >
          <GitBranch size={12} /> Changes
        </button>
        <button
          onClick={() => setActiveSubTab('pulls')}
          className={cn(
            'py-1.5 flex items-center justify-center gap-1.5 transition-colors border-b-2',
            activeSubTab === 'pulls'
              ? 'border-purple-500 text-white bg-purple-500/5'
              : 'border-transparent text-[#8B949E] hover:text-white'
          )}
        >
          <GitPullRequest size={12} /> Pull Requests
        </button>
      </div>

      {activeSubTab === 'pulls' ? (
        <div className="p-3 flex flex-col gap-2.5 flex-1 overflow-y-auto">
          {prRepoLabel && (
            <div className="text-[10px] font-mono text-[#8B949E] flex items-center justify-between px-1">
              <span>Origin: {prRepoLabel}</span>
              <span>{pulls.length} open</span>
            </div>
          )}

          {prError && (
            <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/20 rounded px-2.5 py-2 leading-relaxed">
              {prError}
            </div>
          )}

          {prActionMessage && (
            <div className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded px-2.5 py-2 leading-relaxed">
              {prActionMessage}
            </div>
          )}

          {isLoadingPulls ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#8B949E]">
              <Loader2 size={14} className="animate-spin text-purple-400" /> Loading GitHub PRs...
            </div>
          ) : selectedPr ? (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  onClick={() => setSelectedPr(null)}
                  className="text-[11px] text-purple-400 hover:text-purple-300 font-medium"
                >
                  &larr; Back to PRs
                </button>
                <a
                  href={selectedPr.htmlUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] text-[#8B949E] hover:text-white flex items-center gap-1"
                >
                  GitHub <ExternalLink size={10} />
                </a>
              </div>

              <div className="p-2.5 rounded-lg bg-[#0D1117] border border-[#30363D]">
                <div className="text-xs font-semibold text-white">
                  #{selectedPr.number} {selectedPr.title}
                </div>
                <div className="text-[10px] text-[#8B949E] font-mono mt-1">
                  {selectedPr.headRef} &rarr; {selectedPr.baseRef} · @{selectedPr.author}
                </div>
              </div>

              <div className="flex gap-1.5">
                <button
                  onClick={handleRunBugBotOnPr}
                  disabled={isSubmittingPrAction || isLoadingPrFiles}
                  className="flex-1 py-1.5 px-2 rounded bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 text-[11px] font-medium flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  <Bug size={12} /> BugBot Review
                </button>
                <button
                  onClick={handleMergePr}
                  disabled={isSubmittingPrAction}
                  className="py-1.5 px-2.5 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium flex items-center gap-1 disabled:opacity-50"
                >
                  <GitMerge size={12} /> Merge
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <textarea
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  rows={3}
                  placeholder="Write PR review comment (or click BugBot Review)..."
                  className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg p-2 text-[11px] text-white placeholder:text-[#8B949E] outline-none focus:border-purple-500 resize-none"
                />
                <button
                  onClick={handleSubmitPrReview}
                  disabled={!reviewComment.trim() || isSubmittingPrAction}
                  className="w-full py-1.5 rounded bg-purple-600 hover:bg-purple-500 disabled:bg-white/5 disabled:text-[#8B949E] text-white text-[11px] font-medium flex items-center justify-center gap-1.5"
                >
                  <MessageSquarePlus size={12} /> Submit Review Comment
                </button>
              </div>

              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E] mt-1">
                Changed Files ({prFiles.length})
              </div>
              {isLoadingPrFiles ? (
                <div className="text-[11px] text-[#8B949E] py-2">Loading diffs...</div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {prFiles.map((f) => (
                    <div key={f.filename} className="p-2 rounded bg-[#0D1117] border border-[#30363D]/70 text-[11px]">
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="truncate text-[#C9D1D9]">{f.filename}</span>
                        <span className="shrink-0 text-[10px]">
                          <span className="text-emerald-400">+{f.additions}</span>{' '}
                          <span className="text-red-400">-{f.deletions}</span>
                        </span>
                      </div>
                      {f.patch && (
                        <pre className="mt-1.5 text-[10px] font-mono text-[#8B949E] overflow-x-auto max-h-28 whitespace-pre-wrap">
                          {f.patch.slice(0, 600)}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : pulls.length === 0 ? (
            <div className="text-xs text-[#8B949E] py-6 text-center px-2 leading-relaxed">
              No open pull requests found{prRepoLabel ? ` on ${prRepoLabel}` : ''}. Add a GitHub PAT in Settings &gt; BYOK Keys for private repos or write actions.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {pulls.map((pr) => (
                <button
                  key={pr.number}
                  onClick={() => handleSelectPr(pr)}
                  className="text-left p-2.5 rounded-lg bg-[#0D1117] hover:bg-white/5 border border-[#30363D] transition-colors"
                >
                  <div className="flex items-center gap-1.5 text-xs font-medium text-white">
                    <GitPullRequest size={13} className="text-emerald-400 shrink-0" />
                    <span className="truncate">#{pr.number} {pr.title}</span>
                  </div>
                  <div className="text-[10px] text-[#8B949E] font-mono mt-1">
                    {pr.headRef} &rarr; {pr.baseRef} · @{pr.author}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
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
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E]">
              Commit Message
            </span>
            <button
              type="button"
              onClick={handleGenerateCommitMessage}
              disabled={isGenerating}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 text-[10px] font-medium border border-purple-500/30 transition-colors disabled:opacity-50"
              title="Generate commit message with Gemini 4 Hydrogen"
            >
              {isGenerating ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
              AI Msg
            </button>
          </div>
          <textarea
            value={commitMessage}
            onChange={(e) => setCommitMessage(e.target.value)}
            placeholder="Commit message..."
            rows={3}
            className="w-full bg-[#0D1117] border border-[#30363D] rounded-lg p-2.5 text-xs text-white placeholder:text-[#8B949E] outline-none focus:border-purple-500 transition-colors resize-none"
          />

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
      )}
    </div>
  );
}
