import React, { useState, useEffect, useRef } from 'react';
import { useAIStore } from '../../store/aiStore';
import { ChevronDown, Check, Zap, Brain, Eye, Wrench } from 'lucide-react';
import { INITIAL_MODELS } from './registry';

export function ModelSelector({
  activeModelId,
  onModelChange,
}: {
  activeModelId?: string;
  onModelChange: (modelId: string) => void;
  agentId?: string;
}) {
  const { models, setModels } = useAIStore();
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (models.length === 0) {
      setModels(INITIAL_MODELS);
    }
  }, [models.length, setModels]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const activeModels = models.length > 0 ? models : INITIAL_MODELS;
  const currentModel =
    activeModels.find((m) => m.id === (activeModelId || activeModels[0].id)) || activeModels[0];

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 bg-[#1E1C18] border border-white/10 rounded-md text-sm text-white hover:bg-[#2A2824] transition-colors w-full"
        title="Active Model: Gemini 4 Hydrogen"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
        <span className="flex-1 text-left truncate">{currentModel.displayName}</span>
        <ChevronDown size={14} className="text-[#A1A1AA] shrink-0" />
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-1 w-64 max-w-[calc(100vw-24px)] bg-[#161410] border border-white/10 rounded-lg shadow-2xl z-50 overflow-hidden p-2">
          <div className="text-[10px] text-[#A1A1AA] font-bold uppercase tracking-wider px-2 mb-1">
            Google Gemini
          </div>
          {activeModels.map((model) => (
            <button
              type="button"
              key={model.id}
              onClick={() => {
                onModelChange(model.id);
                setIsOpen(false);
              }}
              className="w-full text-left flex flex-col gap-1 px-2 py-2 rounded-md bg-white/5 hover:bg-white/10 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-white font-medium">{model.displayName}</span>
                <Check size={12} className="text-emerald-400" />
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#A1A1AA]">
                <span className="font-mono">{model.id}</span>
                <span className="flex items-center gap-1 text-emerald-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Active
                </span>
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {model.speed === 'fast' && (
                  <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#FFBD2E] uppercase">
                    <Zap size={8} /> Fast
                  </span>
                )}
                {model.capabilities.reasoning && (
                  <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase">
                    <Brain size={8} /> Reason
                  </span>
                )}
                {model.capabilities.tools && (
                  <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase">
                    <Wrench size={8} /> Tools
                  </span>
                )}
                {model.capabilities.vision && (
                  <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase">
                    <Eye size={8} /> Vision
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
