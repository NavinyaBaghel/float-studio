import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Bug,
  CheckCircle,
  Sparkles,
  Loader2,
  FileCode,
} from 'lucide-react';
import { useIDEStore } from '../../store';
import { useComposerStore } from '../../store/composerStore';

export interface BugBotFinding {
  id: string;
  type: 'security' | 'bug' | 'performance' | 'style';
  file: string;
  line: number;
  message: string;
  recommendation: string;
  source?: 'ai' | 'static';
}

export function BugBotModal({ onClose }: { onClose: () => void }) {
  const { aiModel, openFile } = useIDEStore();
  const { openComposer } = useComposerStore();

  const [isScanning, setIsScanning] = useState(false);
  const [scannedScope, setScannedScope] = useState<string>('initializing...');
  const [findings, setFindings] = useState<BugBotFinding[]>([]);
  const [scanError, setScanError] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await fetch('/api/git/bugbot-scan', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key-gemini': localStorage.getItem('float_byok_gemini') || '',
          'x-api-key-openai': localStorage.getItem('float_byok_openai') || '',
          'x-api-key-anthropic': localStorage.getItem('float_byok_anthropic') || '',
        },
        body: JSON.stringify({ model: aiModel }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'BugBot scan failed');
      }
      const data = await res.json();
      setFindings(Array.isArray(data.findings) ? data.findings : []);
      setScannedScope(data.scannedScope || 'workspace');
    } catch (err: any) {
      setScanError(err.message || 'Scan failed');
    } finally {
      setIsScanning(false);
    }
  }, [aiModel]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const handleApplyFix = (finding: BugBotFinding) => {
    onClose();
    openComposer();
    setTimeout(() => {
      document.dispatchEvent(
        new CustomEvent('composer-prompt', {
          detail: {
            prompt: `BugBot PR Review found this issue in ${finding.file} at line ${finding.line}: "${finding.message}". Please apply this recommendation: ${finding.recommendation}`,
          },
        })
      );
    }, 150);
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <div className="relative w-full max-w-3xl bg-[#0D1117] text-[#C9D1D9] border border-[#30363D] rounded-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#30363D] bg-[#010409]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-red-500/20 text-red-400 flex items-center justify-center">
              <Bug size={16} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                BugBot — Automated Pull Request & Code Review
                <span className="text-[10px] font-mono bg-purple-950/60 text-purple-300 border border-purple-800/40 px-2 py-0.2 rounded-full">
                  Live Diff Analyzer
                </span>
              </h2>
              <p className="text-xs text-[#8B949E]">
                Scanning: <span className="font-mono text-[#C9D1D9]">{scannedScope}</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-[#8B949E] hover:text-white hover:bg-white/10 rounded transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#30363D]/60">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8B949E]">
              Review Findings ({findings.length})
            </span>
            <button
              onClick={runScan}
              disabled={isScanning}
              className="flex items-center gap-1.5 px-3 py-1 bg-white/5 hover:bg-white/10 text-white rounded-lg text-xs font-medium transition-colors border border-white/10 disabled:opacity-50"
            >
              {isScanning ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
              {isScanning ? 'Scanning Diff & Source...' : 'Re-run BugBot Scan'}
            </button>
          </div>

          {scanError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {scanError}
            </div>
          )}

          {isScanning ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#8B949E]">
              <Loader2 size={24} className="animate-spin text-purple-400" />
              <span>Inspecting working tree diffs and workspace source files...</span>
            </div>
          ) : findings.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-center">
              <CheckCircle size={28} className="text-emerald-400" />
              <div className="text-sm font-medium text-white">No issues detected by BugBot</div>
              <p className="text-xs text-[#8B949E] max-w-md">
                Checked <span className="font-mono">{scannedScope}</span>. No security sinks, regressions, or critical bugs were found.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {findings.map((f) => (
                <div
                  key={f.id}
                  className="p-4 bg-[#161B22] border border-[#30363D] rounded-xl flex flex-col gap-2 hover:border-purple-500/40 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full font-mono ${
                          f.type === 'security'
                            ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                            : f.type === 'bug'
                            ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                            : 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30'
                        }`}
                      >
                        {f.type}
                      </span>
                      <button
                        onClick={() => {
                          openFile(f.file);
                          onClose();
                        }}
                        className="font-mono text-xs text-white hover:text-purple-300 font-medium flex items-center gap-1"
                        title="Open file in editor"
                      >
                        <FileCode size={13} className="text-[#8B949E]" />
                        {f.file}:{f.line}
                      </button>
                    </div>

                    <button
                      onClick={() => handleApplyFix(f)}
                      className="flex items-center gap-1 px-3 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-xs font-medium transition-colors shadow-sm"
                    >
                      <Sparkles size={11} />
                      Fix with Composer
                    </button>
                  </div>

                  <p className="text-xs text-[#C9D1D9] leading-relaxed font-medium">
                    {f.message}
                  </p>

                  <div className="p-2.5 rounded-lg bg-[#010409] border border-[#30363D]/60 text-xs text-[#8B949E]">
                    <span className="font-semibold text-emerald-400">Recommendation:</span>{' '}
                    {f.recommendation}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
