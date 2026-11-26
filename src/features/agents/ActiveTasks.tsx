import React, { useState } from 'react';
import { useAgentOrchestratorStore } from '../../store/agentOrchestratorStore';
import { useIDEStore } from '../../store';
import {
  Play,
  Pause,
  XCircle,
  GitBranch,
  GitMerge,
  Trash2,
  Eye,
  Plus,
  X,
  CheckCircle,
} from 'lucide-react';
import { FloatDiffView } from '../agent/FloatDiffView';
import { getByokHeaders } from '../../lib/floatBrain';

export function ActiveTasks() {
  const { tasks, fetchTasks } = useAgentOrchestratorStore();
  const { refreshWorkspaceTree } = useIDEStore();

  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [runnerMode, setRunnerMode] = useState<'local' | 'cloud'>('local');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [reviewTask, setReviewTask] = useState<any | null>(null);

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskDesc.trim() || creating) return;
    setCreating(true);
    setCreateError(null);
    try {
      const res = await fetch('/api/agents/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getByokHeaders(),
        },
        body: JSON.stringify({
          name: newTaskDesc.trim().slice(0, 48),
          description: newTaskDesc.trim(),
          assignedAgentId: runnerMode === 'cloud' ? 'cloud-webhook-agent' : 'cloud-worktree-agent',
          runnerMode,
          modelId: 'gemini-4-hydrogen',
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Failed to create task (HTTP ${res.status})`);
      }
      setNewTaskDesc('');
      await fetchTasks();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to launch background task.');
    } finally {
      setCreating(false);
    }
  };

  const handlePause = async (id: string) => {
    await fetch(`/api/agents/tasks/${id}/pause`, { method: 'POST' });
    fetchTasks();
  };
  const handleResume = async (id: string) => {
    await fetch(`/api/agents/tasks/${id}/resume`, { method: 'POST' });
    fetchTasks();
  };
  const handleCancel = async (id: string) => {
    await fetch(`/api/agents/tasks/${id}/cancel`, { method: 'POST' });
    fetchTasks();
  };
  const handleMerge = async (id: string) => {
    const res = await fetch(`/api/agents/tasks/${id}/merge`, { method: 'POST' });
    if (res.ok) {
      await refreshWorkspaceTree();
      await fetchTasks();
    }
  };
  const handleDiscard = async (id: string) => {
    await fetch(`/api/agents/tasks/${id}/discard`, { method: 'POST' });
    fetchTasks();
  };

  const visibleTasks = tasks.filter((t) => t.status !== 'CANCELLED');

  return (
    <div className="p-4 md:p-8 max-w-6xl mx-auto flex flex-col gap-6 min-w-0">
      <div className="flex items-center justify-between min-w-0">
        <div className="min-w-0">
          <h1 className="text-xl md:text-2xl font-semibold text-white">Worktree Cloud & Background Agents</h1>
          <p className="text-xs text-[#8B949E] mt-1">
            Each task executes inside an isolated <span className="font-mono text-[#C9D1D9]">git worktree</span> branch or remote cloud runner without touching your active editor until merged.
          </p>
        </div>
      </div>

      {/* Launch Isolated Worktree Task */}
      <form
        onSubmit={handleCreateTask}
        className="bg-[#0D1117] border border-[#30363D] rounded-xl p-4 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 min-w-0"
      >
        <input
          type="text"
          value={newTaskDesc}
          onChange={(e) => setNewTaskDesc(e.target.value)}
          placeholder="Describe a background task to execute in an isolated git worktree..."
          className="flex-1 min-w-0 bg-[#010409] border border-[#30363D] rounded-lg px-3 py-2 text-xs text-white placeholder:text-[#8B949E] outline-none focus:border-purple-500"
        />
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div className="inline-flex rounded-lg bg-[#010409] border border-[#30363D] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setRunnerMode('local')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                runnerMode === 'local' ? 'bg-purple-600 text-white' : 'text-[#8B949E] hover:text-white'
              }`}
            >
              Local Worktree
            </button>
            <button
              type="button"
              onClick={() => setRunnerMode('cloud')}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                runnerMode === 'cloud' ? 'bg-purple-600 text-white' : 'text-[#8B949E] hover:text-white'
              }`}
            >
              Cloud Runner
            </button>
          </div>
          <button
            type="submit"
            disabled={!newTaskDesc.trim() || creating}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
          >
            <Plus size={14} /> Run Worktree Agent
          </button>
        </div>
        {createError && (
          <div className="w-full text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded px-3 py-1.5">
            {createError}
          </div>
        )}
      </form>

      <div className="flex flex-col gap-4">
        {visibleTasks.length === 0 ? (
          <div className="border border-[#30363D] rounded-md p-8 text-center text-[#8B949E] bg-[#0D1117] text-sm">
            No worktree tasks yet. Launch a background task above to spin up an isolated sandbox.
          </div>
        ) : (
          visibleTasks.map((task: any) => (
            <div
              key={task.id}
              className="bg-[#0D1117] border border-[#30363D] rounded-lg p-5 flex flex-col gap-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-medium text-white">{task.name}</h3>
                    {task.branch && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                        <GitBranch size={10} /> {task.branch}
                      </span>
                    )}
                    {task.merged && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        <CheckCircle size={10} /> Merged
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-[#8B949E] mt-1">{task.description}</p>
                  {task.summary && (
                    <p className="text-xs text-[#C9D1D9] mt-2 bg-[#010409] border border-[#30363D]/60 rounded p-2.5">
                      {task.summary}
                    </p>
                  )}
                  {task.error && (
                    <p className="text-xs text-red-300 mt-2 bg-red-500/10 border border-red-500/30 rounded p-2.5">
                      Error: {task.error}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {task.status === 'COMPLETED' && !task.merged && (
                    <>
                      {(task.changeSet?.changes?.length > 0 || task.diff) && (
                        <button
                          onClick={() => setReviewTask(task)}
                          className="px-2.5 py-1.5 text-xs bg-white/5 hover:bg-white/10 text-white border border-[#30363D] rounded-md flex items-center gap-1"
                        >
                          <Eye size={13} /> Diff
                        </button>
                      )}
                      {task.changeSet?.changes?.length > 0 && (
                        <button
                          onClick={() => handleMerge(task.id)}
                          className="px-2.5 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded-md flex items-center gap-1 font-medium"
                        >
                          <GitMerge size={13} /> Merge
                        </button>
                      )}
                      <button
                        onClick={() => handleDiscard(task.id)}
                        className="p-1.5 text-[#8B949E] hover:text-red-400 bg-[#21262D] rounded-md"
                        title="Discard Worktree"
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}

                  {!['COMPLETED', 'FAILED', 'CANCELLED'].includes(task.status) && (
                    <>
                      {task.status === 'PAUSED' ? (
                        <button
                          onClick={() => handleResume(task.id)}
                          className="p-1.5 text-[#8B949E] hover:text-white bg-[#21262D] rounded-md"
                          title="Resume"
                        >
                          <Play size={16} />
                        </button>
                      ) : (
                        <button
                          onClick={() => handlePause(task.id)}
                          className="p-1.5 text-[#8B949E] hover:text-white bg-[#21262D] rounded-md"
                          title="Pause"
                        >
                          <Pause size={16} />
                        </button>
                      )}
                      <button
                        onClick={() => handleCancel(task.id)}
                        className="p-1.5 text-red-400 hover:text-red-300 bg-[#21262D] rounded-md"
                        title="Cancel & Clean Worktree"
                      >
                        <XCircle size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-[#8B949E] mb-1.5">
                  <span className="font-medium px-2 py-0.5 rounded-sm bg-[#161B22] border border-[#30363D]">
                    {task.status}
                  </span>
                  <span>{task.progress}%</span>
                </div>
                <div className="w-full h-2 bg-[#010409] rounded-full overflow-hidden border border-[#30363D]">
                  <div
                    className={`h-full transition-all duration-300 ${
                      task.status === 'FAILED'
                        ? 'bg-red-500'
                        : task.status === 'COMPLETED'
                        ? 'bg-emerald-500'
                        : task.status === 'PAUSED'
                        ? 'bg-yellow-500'
                        : 'bg-[#58A6FF]'
                    }`}
                    style={{ width: `${task.progress}%` }}
                  />
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Worktree Diff Modal */}
      {reviewTask && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-black/70 backdrop-blur-sm">
          <div className="w-full max-w-4xl h-[75vh] bg-[#0D1117] border border-[#30363D] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-[#30363D] bg-[#010409] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GitBranch size={15} className="text-purple-400" />
                <span className="font-semibold text-sm text-white">
                  Worktree Changes: {reviewTask.branch}
                </span>
              </div>
              <button
                onClick={() => setReviewTask(null)}
                className="p-1 text-[#8B949E] hover:text-white rounded"
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
              {(reviewTask.changeSet?.changes || []).map((ch: any) => (
                <div key={ch.path} className="border border-[#30363D] rounded-lg overflow-hidden">
                  <div className="px-3 py-1.5 bg-[#161B22] border-b border-[#30363D] text-xs font-mono text-white flex justify-between">
                    <span>{ch.path}</span>
                    <span className="uppercase text-purple-300">{ch.operation}</span>
                  </div>
                  <div className="max-h-72 overflow-auto">
                    <FloatDiffView
                      original={ch.originalContent || ''}
                      modified={ch.proposedContent || ''}
                    />
                  </div>
                </div>
              ))}
              {(!reviewTask.changeSet?.changes || reviewTask.changeSet.changes.length === 0) &&
                reviewTask.diff && (
                  <pre className="text-xs font-mono text-[#C9D1D9] whitespace-pre-wrap">
                    {reviewTask.diff}
                  </pre>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
