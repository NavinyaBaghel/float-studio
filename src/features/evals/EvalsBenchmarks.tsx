import React from 'react';
import { Play } from 'lucide-react';

export function EvalsBenchmarks() {
  return (
    <div className="p-8 max-w-6xl mx-auto flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-white">Benchmark Suites</h1>
        <button className="flex items-center gap-2 px-3 py-1.5 bg-[#21262D] hover:bg-[#30363D] text-[#C9D1D9] border border-[#30363D] rounded-md text-sm transition-colors">
          <Play size={14} /> Run Suite
        </button>
      </div>
      
      <div className="grid grid-cols-2 gap-4">
        {[
          { name: 'Coding Fundamentals', desc: 'Basic algorithmic and logical problem solving.', count: 5 },
          { name: 'Debugging', desc: 'Finding and fixing logical errors in existing code.', count: 8 },
          { name: 'Frontend Refactoring', desc: 'Component extraction and state management.', count: 4 },
          { name: 'Security Auditing', desc: 'Identifying vulnerabilities like SQLi and XSS.', count: 6 },
        ].map((suite, i) => (
          <div key={i} className="bg-[#0D1117] border border-[#30363D] rounded-lg p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h3 className="text-white font-medium">{suite.name}</h3>
              <span className="text-xs bg-[#161B22] border border-[#30363D] px-2 py-1 rounded text-[#8B949E]">{suite.count} tasks</span>
            </div>
            <p className="text-sm text-[#8B949E]">{suite.desc}</p>
            <div className="mt-2 text-xs text-[#8B949E]">
              No runs recorded for this suite.
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
