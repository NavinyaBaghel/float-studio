import React, { useState, useEffect } from 'react';
import { useAIStore } from '../../store/aiStore';
import { ChevronDown, Check, Info, Search, Zap, Brain, Eye, Wrench } from 'lucide-react';
import { INITIAL_MODELS } from './registry';

export function ModelSelector({ activeModelId, onModelChange, agentId }: { activeModelId?: string, onModelChange: (modelId: string) => void, agentId?: string }) {
  const { models, setModels, providers } = useAIStore();
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (models.length === 0) {
      setModels(INITIAL_MODELS);
    }
  }, [models, setModels]);

  const activeModels = models.length > 0 ? models : INITIAL_MODELS;
  const currentModel = activeModels.find(m => m.id === (activeModelId || useAIStore.getState().selectedModel)) || activeModels[0];

  const filteredModels = activeModels.filter(m => 
    m.displayName.toLowerCase().includes(searchTerm.toLowerCase()) || 
    m.providerId.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const groupedModels = filteredModels.reduce((acc, model) => {
    const p = model.providerId.toUpperCase();
    if (!acc[p]) acc[p] = [];
    acc[p].push(model);
    return acc;
  }, {} as Record<string, typeof activeModels>);

  return (
    <div className="relative">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 bg-[#1E1C18] border border-white/10 rounded-md text-sm text-white hover:bg-[#2A2824] transition-colors w-full"
      >
        <span className="flex-1 text-left truncate">{currentModel.displayName}</span>
        <ChevronDown size={14} className="text-[#A1A1AA]" />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-72 bg-[#161410] border border-white/10 rounded-lg shadow-2xl z-50 overflow-hidden flex flex-col max-h-[400px]">
          <div className="p-2 border-b border-white/10">
             <div className="flex items-center gap-2 bg-[#0F0F0B] border border-white/5 rounded px-2 py-1.5">
                <Search size={14} className="text-[#A1A1AA]" />
                <input 
                  type="text" 
                  placeholder="Search models..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-transparent text-white text-xs w-full focus:outline-none placeholder:text-[#A1A1AA]"
                />
             </div>
          </div>
          
          <div className="overflow-y-auto flex-1 p-2 scrollbar-thin">
            {Object.keys(groupedModels).map(providerName => (
              <div key={providerName} className="mb-3 last:mb-0">
                <div className="text-[10px] text-[#A1A1AA] font-bold uppercase tracking-wider px-2 mb-1">{providerName}</div>
                {groupedModels[providerName].map(model => {
                   const isNotConfigured = model.status === 'NOT_CONFIGURED';
                   return (
                    <div 
                      key={model.id}
                      onClick={() => {
                        if (!isNotConfigured) {
                          onModelChange(model.id);
                          setIsOpen(false);
                        }
                      }}
                      className={`flex flex-col gap-1 px-2 py-2 rounded-md transition-colors ${
                        isNotConfigured ? 'opacity-50 cursor-not-allowed' : 'hover:bg-white/5 cursor-pointer'
                      } ${currentModel.id === model.id ? 'bg-white/5' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-white font-medium">{model.displayName}</span>
                        {currentModel.id === model.id && <Check size={12} className="text-white" />}
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#A1A1AA]">
                        <span className="truncate">{model.providerId}</span>
                        <div className="flex items-center gap-1.5">
                           {model.status === 'AVAILABLE' && <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-green-500"/> Available</span>}
                           {model.status === 'NOT_CONFIGURED' && <span className="flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-yellow-500"/> Not configured</span>}
                        </div>
                      </div>
                      <div className="flex gap-1 mt-1">
                         {model.speed === 'fast' && <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#FFBD2E] uppercase"><Zap size={8} /> Fast</span>}
                         {model.capabilities.reasoning && <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase"><Brain size={8} /> Reason</span>}
                         {model.capabilities.tools && <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase"><Wrench size={8} /> Tools</span>}
                         {model.capabilities.vision && <span className="bg-[#1E1C18] border border-white/5 px-1 rounded flex items-center gap-0.5 text-[8px] text-[#A1A1AA] uppercase"><Eye size={8} /> Vision</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
