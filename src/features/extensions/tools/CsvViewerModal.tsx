import React, { useState, useEffect } from 'react';
import { X, Table, Search, Filter, Download, Plus } from 'lucide-react';
import { useExtensionsStore } from '../../../store/extensionsStore';
import { useIDEStore } from '../../../store';
import { flattenFileTree } from '../../../lib/utils';

const RAINBOW_COLORS = [
  '#F87171', // Red
  '#FB923C', // Orange
  '#FACC15', // Yellow
  '#4ADE80', // Green
  '#38BDF8', // Sky
  '#818CF8', // Indigo
  '#C084FC', // Purple
  '#F472B6', // Pink
];

export function CsvViewerModal() {
  const { activeCsvViewerOpen, toggleCsvViewer } = useExtensionsStore();
  const { files, activeFileId } = useIDEStore();

  const sampleCsv = `id,name,role,department,salary,status
1,Alex Mercer,Lead AI Engineer,Core Platform,185000,Active
2,Sarah Chen,Staff Frontend Architect,Studio UI,172000,Active
3,Devon Vance,Systems Specialist,Model Infrastructure,168000,Active
4,Elena Rostova,Security Lead,Supply Chain,164000,Active
5,Marcus Brody,Developer Advocate,Community,142000,Active`;

  const [csvText, setCsvText] = useState(sampleCsv);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!activeCsvViewerOpen) return;
    const flat = flattenFileTree(files);
    const activeCsv = flat.find((f) => f.id === activeFileId && (f.path.endsWith('.csv') || f.path.endsWith('.tsv')));
    const firstCsv = flat.find((f) => f.path.endsWith('.csv') || f.path.endsWith('.tsv'));
    const target = activeCsv || firstCsv;
    if (target?.content) {
      setCsvText(target.content);
    }
  }, [activeCsvViewerOpen, files, activeFileId]);

  if (!activeCsvViewerOpen) return null;

  const rows = csvText
    .trim()
    .split('\n')
    .map((r) => r.split(',').map((c) => c.trim()));

  const headers = rows[0] || [];
  const dataRows = rows.slice(1).filter((r) =>
    r.some((cell) => cell.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className="relative w-full max-w-5xl h-[80vh] bg-[#090D11] border border-[#30363D] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#C9D1D9]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] bg-[#010409]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Table size={13} />
            </div>
            <span className="font-semibold text-sm text-white flex items-center gap-2">
              Rainbow CSV — Tabular Inspector
              <span className="text-[10px] text-emerald-400 font-mono bg-emerald-950/60 px-1.5 py-0.2 rounded border border-emerald-800/40">
                Extension
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 bg-[#12171F] border border-[#30363D] rounded-md px-2 py-1 text-xs">
              <Search size={12} className="text-[#8B949E]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter rows..."
                className="bg-transparent outline-none text-white text-xs w-32"
              />
            </div>

            <button
              onClick={toggleCsvViewer}
              className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/5 rounded transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Rainbow Table Area */}
        <div className="flex-1 overflow-auto p-4 bg-[#0D1117]">
          <div className="border border-[#30363D] rounded-xl overflow-hidden bg-[#010409]">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#30363D] bg-[#161B22]">
                  <th className="px-3 py-2 text-[#8B949E] text-[10px] uppercase border-r border-[#30363D] w-12 text-center">
                    #
                  </th>
                  {headers.map((h, i) => (
                    <th
                      key={i}
                      className="px-3 py-2 font-bold uppercase tracking-wider border-r border-[#30363D] last:border-r-0"
                      style={{ color: RAINBOW_COLORS[i % RAINBOW_COLORS.length] }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b border-[#30363D]/40 hover:bg-white/5 transition-colors"
                  >
                    <td className="px-3 py-2 text-[#8B949E] text-[10px] border-r border-[#30363D]/40 text-center select-none">
                      {rIdx + 1}
                    </td>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className="px-3 py-2 border-r border-[#30363D]/40 last:border-r-0 font-medium"
                        style={{ color: RAINBOW_COLORS[cIdx % RAINBOW_COLORS.length] }}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#8B949E] mt-3 font-mono">
            <span>
              Showing {dataRows.length} of {rows.length - 1} rows · {headers.length} columns
            </span>
            <span className="text-emerald-400">Rainbow CSV syntax highlighting active</span>
          </div>
        </div>
      </div>
    </div>
  );
}
