import React from 'react';
import { useEvalStore } from '../../store/evalStore';
import { Plus, BarChart2 } from 'lucide-react';

export function EvalsOverview({ onCreateEvaluation }: { onCreateEvaluation?: () => void }) {
  const { runs, tasks } = useEvalStore();

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto flex flex-col gap-8">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-2xl font-semibold text-white">Evaluations Overview</h1>
        <button
          type="button"
          onClick={onCreateEvaluation}
          className="flex items-center gap-2 px-3 py-1.5 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]"
        >
          <Plus size={16} /> Create Evaluation
        </button>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(190px,1fr))] gap-4">
        <StatCard title="Total Evaluations" value={runs.length.toString()} />
        <StatCard
          title="Successful"
          value={runs.filter((r) => r.status === 'Completed' && (r.score || 0) >= 80).length.toString()}
        />
        <StatCard title="Failed" value={runs.filter((r) => r.status === 'Failed').length.toString()} />
        <StatCard
          title="Avg Latency"
          value={
            runs.length
              ? `${Math.round(runs.reduce((acc, r) => acc + (r.duration || 0), 0) / runs.length)}s`
              : 'N/A'
          }
        />
      </div>

      <div>
        <h2 className="text-xl font-medium text-white mb-4">Recent Runs</h2>
        {runs.length === 0 ? (
          <div className="border border-[#30363D] rounded-xl p-12 flex flex-col items-center justify-center text-center bg-[#0D1117]">
            <div className="w-12 h-12 bg-[#161B22] rounded-full flex items-center justify-center mb-4 border border-[#30363D]">
              <BarChart2 size={20} className="text-[#8B949E]" />
            </div>
            <h3 className="text-white font-medium mb-2">No evaluations yet.</h3>
            <p className="text-[#8B949E] text-sm mb-6 max-w-sm">
              Create an evaluation task to begin measuring Gemini 4 Hydrogen and agent performance against your codebase.
            </p>
            <button
              type="button"
              onClick={onCreateEvaluation}
              className="flex items-center gap-2 px-4 py-2 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]"
            >
              <Plus size={16} /> Create Evaluation
            </button>
          </div>
        ) : (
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
                {runs.slice(0, 10).map((run) => (
                  <tr key={run.id} className="hover:bg-[#161B22] transition-colors">
                    <td className="px-4 py-3 text-[#C9D1D9] font-medium">
                      {tasks.find((t) => t.id === run.taskId)?.name || run.taskId}
                    </td>
                    <td className="px-4 py-3 text-[#8B949E]">{run.modelId}</td>
                    <td className="px-4 py-3 text-[#8B949E]">{run.agentId}</td>
                    <td className="px-4 py-3 text-[#C9D1D9] font-medium">
                      {run.score ? `${run.score}%` : '-'}
                    </td>
                    <td className="px-4 py-3 text-[#8B949E]">{run.status}</td>
                    <td className="px-4 py-3 text-[#8B949E]">
                      {run.duration ? `${run.duration}s` : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="border border-[#30363D] bg-[#0D1117] rounded-lg p-4 flex flex-col gap-2">
      <div className="text-sm text-[#8B949E]">{title}</div>
      <div className="text-2xl font-semibold text-white">{value}</div>
    </div>
  );
}
