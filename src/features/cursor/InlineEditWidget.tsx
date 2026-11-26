import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Check, X, ArrowRight, Loader2, RotateCcw } from 'lucide-react';
import { cn } from '../../lib/utils';
import { getByokHeaders } from '../../lib/floatBrain';

export interface InlineEditSelection {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  text: string;
}

interface InlineEditWidgetProps {
  fileName: string;
  selection: InlineEditSelection;
  fullContent: string;
  onAccept: (replacement: string) => void;
  onReject: () => void;
}

export function InlineEditWidget({
  fileName,
  selection,
  fullContent,
  onAccept,
  onReject,
}: InlineEditWidgetProps) {
  const [instruction, setInstruction] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [proposedText, setProposedText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleGenerate = async () => {
    if (!instruction.trim() || isLoading) return;
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const response = await fetch('/api/ai/edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getByokHeaders(),
        },
        body: JSON.stringify({
          fullContent,
          selectedText: selection.text,
          instruction: instruction.trim(),
          filePath: fileName,
          model: 'gemini-4-hydrogen',
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || `Edit request failed (HTTP ${response.status})`);
      }
      setProposedText(data.replacement);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Inline edit request failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onReject();
    } else if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (proposedText !== null) {
        onAccept(proposedText);
      } else {
        handleGenerate();
      }
    }
  };

  const lineCount = selection.endLine - selection.startLine + 1;

  return (
    <div
      className="absolute top-4 left-1/2 -translate-x-1/2 z-30 w-[90%] max-w-2xl bg-[#090D11]/95 backdrop-blur-md border border-[#30363D] shadow-2xl rounded-xl p-3 flex flex-col gap-3 font-sans text-xs text-[#C9D1D9] animate-in fade-in zoom-in-95 duration-150"
      onKeyDown={handleKeyDown}
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between pb-1 border-b border-[#30363D]/60 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1 font-semibold text-purple-400">
            <Sparkles size={13} className="text-purple-400" />
            Edit with AI
          </span>
          <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[#8B949E] font-mono">
            {fileName}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 font-mono">
            {lineCount > 1 ? `L${selection.startLine}-L${selection.endLine} (${lineCount} lines)` : `Line ${selection.startLine}`}
          </span>
        </div>

        <div className="flex items-center gap-2 text-[#8B949E]">
          <span className="font-mono text-[10px] bg-white/5 px-1.5 py-0.5 rounded">Gemini 4 Hydrogen</span>
          <button
            onClick={onReject}
            className="p-1 hover:text-white hover:bg-white/10 rounded transition-colors"
            title="Dismiss (Esc)"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Main Input Row */}
      <div className="flex items-center gap-2 bg-[#010409] border border-[#30363D] rounded-lg px-3 py-2 focus-within:border-purple-500 transition-colors">
        <input
          ref={inputRef}
          type="text"
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder={
            proposedText !== null
              ? 'Refine with follow-up instruction (or press Enter to accept)...'
              : 'Instruct AI (e.g. "Add error handling", "Refactor into async/await", "Add typing")...'
          }
          className="flex-1 bg-transparent outline-none text-white text-xs placeholder:text-[#8B949E]"
          disabled={isLoading}
        />
        <button
          onClick={handleGenerate}
          disabled={!instruction.trim() || isLoading}
          className={cn(
            'flex items-center gap-1 px-3 py-1 rounded-md font-medium text-xs transition-colors shrink-0',
            instruction.trim() && !isLoading
              ? 'bg-purple-600 hover:bg-purple-500 text-white'
              : 'bg-white/5 text-[#8B949E] cursor-not-allowed'
          )}
        >
          {isLoading ? (
            <>
              <Loader2 size={12} className="animate-spin" />
              Generating...
            </>
          ) : (
            <>
              Generate
              <ArrowRight size={12} />
            </>
          )}
        </button>
      </div>

      {/* Error message */}
      {errorMsg && (
        <div className="text-[11px] text-red-400 bg-red-500/10 border border-red-500/30 rounded-lg px-2.5 py-1.5">
          {errorMsg}
        </div>
      )}

      {/* Diff / Proposed Preview if generated */}
      {proposedText !== null && (
        <div className="flex flex-col gap-2 bg-[#010409] border border-purple-500/30 rounded-lg p-2.5 max-h-56 overflow-y-auto">
          <div className="flex items-center justify-between text-[11px] text-[#8B949E] pb-1 border-b border-[#30363D]/40">
            <span className="font-semibold text-emerald-400">Proposed Code Replacement:</span>
            <div className="flex items-center gap-2">
              <span className="text-[10px]">Press Enter to Accept</span>
            </div>
          </div>
          <pre className="font-mono text-[11px] text-[#A6E22E] bg-black/40 p-2 rounded overflow-x-auto whitespace-pre-wrap">
            {proposedText}
          </pre>

          {/* Quick Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#30363D]/40">
            <button
              onClick={onReject}
              className="flex items-center gap-1 px-2.5 py-1 bg-white/5 hover:bg-white/10 text-[#C9D1D9] rounded transition-colors text-xs"
            >
              <RotateCcw size={12} />
              Reject (Esc)
            </button>
            <button
              onClick={() => onAccept(proposedText)}
              className="flex items-center gap-1 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded transition-colors text-xs"
            >
              <Check size={12} />
              Accept (Enter)
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
