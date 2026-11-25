import React from 'react';
import { useEvalStore } from '../../store/evalStore';
import { Plus } from 'lucide-react';

export function EvalsOverview() {
  const { runs } = useEvalStore();

  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Evaluations Overview</h1>
        <button className="flex items-center gap-2 px-3 py-1.5 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]">
          <Plus size={16} /> Create Evaluation
        </button>
      </div>

      <div className="grid grid-cols-4 gap-4">
        <StatCard title="Total Evaluations" value={runs.length.toString()} />
        <StatCard title="Successful" value={runs.filter(r => r.status === 'Completed' && (r.score || 0) >= 80).length.toString()} />
        <StatCard title="Failed" value={runs.filter(r => r.status === 'Failed').length.toString()} />
        <StatCard title="Avg Latency" value={runs.length ? `${Math.round(runs.reduce((acc, r) => acc + (r.duration || 0), 0) / runs.length)}s` : 'N/A'} />
      </div>

      <div>
        <h2 className="text-xl font-medium text-white mb-4">Recent Runs</h2>
        {runs.length === 0 ? (
          <div className="border border-[#30363D] rounded-xl p-12 flex flex-col items-center justify-center text-center bg-[#0D1117]">
            <div className="w-12 h-12 bg-[#161B22] rounded-full flex items-center justify-center mb-4 border border-[#30363D]">
              <span className="text-[#8B949E]">📊</span>
            </div>
            <h3 className="text-white font-medium mb-2">No evaluations yet.</h3>
            <p className="text-[#8B949E] text-sm mb-6 max-w-sm">
              Create an evaluation task to begin measuring model and agent performance against your codebase.
            </p>
            <button className="flex items-center gap-2 px-4 py-2 bg-[#238636] hover:bg-[#2EA043] text-white rounded-md text-sm font-medium transition-colors border border-[rgba(240,246,252,0.1)]">
              Create Evaluation
            </button>
          </div>
        ) : (
          <div>
            {/* Table placeholder */}
          </div>
        )}
      </div>
    </div>
  );
}

function StatCard({ title, value }: { title: string, value: string }) {
  return (
    <div className="border border-[#30363D] bg-[#0D1117] rounded-lg p-4 flex flex-col gap-2">
      <div className="text-sm text-[#8B949E]">{title}</div>
      <div className="text-2xl font-semibold text-white">{value}</div>
    </div>
  );
}
