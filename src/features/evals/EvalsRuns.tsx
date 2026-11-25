import React, { useState } from 'react';
import { useEvalStore } from '../../store/evalStore';
import { useAIStore } from '../../store/aiStore';
import { Play } from 'lucide-react';
import { EvalRun } from '../../types/evals';

export function EvalsRuns() {
  const { runs, tasks } = useEvalStore();
  const [isRunning, setIsRunning] = useState(false);

  if (isRunning) return <NewRunForm onCancel={() => setIsRunning(false)} />;

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Evaluation Runs</h1>
        <button 
          onClick={() => setIsRunning(true)}
          className="flex items-center gap-2 px-3 py-1.5 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]"
        >
          <Play size={16} /> Run Evaluation
        </button>
      </div>

      <div className="border border-[#30363D] rounded-md overflow-hidden bg-[#0D1117]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#161B22] text-[#8B949E] border-b border-[#30363D]">
            <tr>
              <th className="px-4 py-3 font-medium">Task</th>
              <th className="px-4 py-3 font-medium">Model</th>
              <th className="px-4 py-3 font-medium">Agent</th>
              <th className="px-4 py-3 font-medium">Score</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Duration</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#30363D]">
            {runs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#8B949E]">
                  No runs found. Execute a task to see results here.
                </td>
              </tr>
            ) : (
              runs.map(run => (
                <tr key={run.id} className="hover:bg-[#161B22] transition-colors cursor-pointer">
                  <td className="px-4 py-3 text-[#C9D1D9] font-medium">{tasks.find(t => t.id === run.taskId)?.name || run.taskId}</td>
                  <td className="px-4 py-3 text-[#8B949E]">{run.modelId}</td>
                  <td className="px-4 py-3 text-[#8B949E]">{run.agentId}</td>
                  <td className="px-4 py-3 text-[#C9D1D9] font-medium">{run.score ? `${run.score}%` : '-'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={run.status} />
                  </td>
                  <td className="px-4 py-3 text-[#8B949E]">{run.duration ? `${run.duration}s` : '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: EvalRun['status'] }) {
  const colors = {
    Queued: 'text-gray-400 bg-gray-400/10 border-gray-400/20',
    Running: 'text-blue-400 bg-blue-400/10 border-blue-400/20',
    Completed: 'text-green-400 bg-green-400/10 border-green-400/20',
    Failed: 'text-red-400 bg-red-400/10 border-red-400/20',
    Cancelled: 'text-orange-400 bg-orange-400/10 border-orange-400/20'
  };
  return (
    <span className={`px-2 py-0.5 rounded text-xs border ${colors[status]}`}>
      {status}
    </span>
  );
}

function NewRunForm({ onCancel }: { onCancel: () => void }) {
  const { tasks, runEval } = useEvalStore();
  const { models, agents } = useAIStore();
  const [selectedTask, setSelectedTask] = useState(tasks[0]?.id || '');
  const [selectedModel, setSelectedModel] = useState(models[0]?.id || '');
  const [selectedAgent, setSelectedAgent] = useState(agents[0]?.id || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || !selectedModel || !selectedAgent) return;
    
    // In a real implementation this would trigger the backend EvalEngine
    runEval(selectedTask, selectedModel, selectedAgent, models.find(m => m.id === selectedModel)?.providerId || '');
    onCancel();
  };

  return (
    <div className="p-8 max-w-xl mx-auto flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Run Evaluation</h1>
        <button onClick={onCancel} className="text-[#8B949E] hover:text-white text-sm">Cancel</button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6 bg-[#0D1117] border border-[#30363D] p-6 rounded-lg">
        
        <div>
          <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Select Task</label>
          <select value={selectedTask} onChange={e => setSelectedTask(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
            {tasks.length === 0 ? <option value="">No tasks available</option> : tasks.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Select Model</label>
          <select value={selectedModel} onChange={e => setSelectedModel(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
            {models.map(m => <option key={m.id} value={m.id}>{m.displayName} ({m.providerId})</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-[#C9D1D9] mb-1">Select Agent</label>
          <select value={selectedAgent} onChange={e => setSelectedAgent(e.target.value)} className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#58A6FF]">
            {agents.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>

        <div className="bg-[#161B22] p-4 rounded-md border border-[#30363D] mt-2">
          <div className="flex items-center gap-2 text-sm font-medium text-white mb-2">
            <span className="text-yellow-400">⚠️</span> Isolation Warning
          </div>
          <p className="text-xs text-[#8B949E] leading-relaxed">
            This evaluation run will operate on an isolated workspace snapshot. Your current working directory will not be modified. True process isolation for arbitrary code execution relies on the underlying container capabilities.
          </p>
        </div>

        <div className="flex justify-end gap-3 mt-4">
          <button type="button" onClick={onCancel} className="px-4 py-2 bg-[#21262D] hover:bg-[#30363D] text-white rounded-md text-sm font-medium transition-colors border border-[#30363D]">
            Cancel
          </button>
          <button type="submit" disabled={!selectedTask} className="px-4 py-2 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)] disabled:opacity-50 disabled:cursor-not-allowed">
            Start Run
          </button>
        </div>
      </form>
    </div>
  );
}
