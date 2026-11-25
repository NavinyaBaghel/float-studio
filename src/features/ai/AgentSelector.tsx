import React, { useState } from 'react';
import { useAIStore } from '../../store/aiStore';
import { ChevronDown, Check, Search, Bot, Code, Map, Compass, Bug, Layout, Eye } from 'lucide-react';

export function AgentSelector({ activeAgentId, onAgentChange, onAgentManagerOpen }: { activeAgentId?: string, onAgentChange: (agentId: string) => void, onAgentManagerOpen?: () => void }) {
  const { agents } = useAIStore();
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const currentAgent = agents.find(a => a.id === (activeAgentId || useAIStore.getState().selectedAgent)) || agents[0];

  const filteredAgents = agents.filter(a => 
    a.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
    a.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getIcon = (iconName: string) => {
    switch (iconName) {
      case 'Code': return <Code size={14} />;
      case 'Map': return <Map size={14} />;
      case 'Compass': return <Compass size={14} />;
      case 'Bug': return <Bug size={14} />;
      case 'Layout': return <Layout size={14} />;
      case 'Eye': return <Eye size={14} />;
      case 'Bot':
      default: return <Bot size={14} />;
    }
  };

  if (!currentAgent) return null;

  return (
    <div className="relative">
      <button 
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 bg-[#1E1C18] border border-white/10 rounded-md text-sm text-white hover:bg-[#2A2824] transition-colors w-full"
      >
        <span className="text-[#A1A1AA]">{getIcon(currentAgent.icon)}</span>
        <span className="flex-1 text-left truncate">{currentAgent.name}</span>
        <ChevronDown size={14} className="text-[#A1A1AA]" />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 bg-[#161410] border border-white/10 rounded-lg shadow-2xl z-50 overflow-hidden flex flex-col max-h-[400px]">
          <div className="p-2 border-b border-white/10">
             <div className="flex items-center gap-2 bg-[#0F0F0B] border border-white/5 rounded px-2 py-1.5">
                <Search size={14} className="text-[#A1A1AA]" />
                <input 
                  type="text" 
                  placeholder="Search agents..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="bg-transparent text-white text-xs w-full focus:outline-none placeholder:text-[#A1A1AA]"
                />
             </div>
          </div>
          
          <div className="overflow-y-auto flex-1 p-2 scrollbar-thin">
            {filteredAgents.map(agent => (
              <div 
                key={agent.id}
                onClick={() => {
                  onAgentChange(agent.id);
                  setIsOpen(false);
                }}
                className={`flex flex-col gap-1 px-2 py-2 rounded-md transition-colors hover:bg-white/5 cursor-pointer ${currentAgent.id === agent.id ? 'bg-white/5' : ''}`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[#A1A1AA]">{getIcon(agent.icon)}</span>
                    <span className="text-xs text-white font-medium">{agent.name}</span>
                  </div>
                  {currentAgent.id === agent.id && <Check size={12} className="text-white" />}
                </div>
                <div className="text-[10px] text-[#A1A1AA] pl-6">
                  {agent.description}
                </div>
              </div>
            ))}
          </div>

          {onAgentManagerOpen && (
            <div className="p-2 border-t border-white/10 bg-[#0F0F0B]">
              <button 
                onClick={() => {
                  setIsOpen(false);
                  onAgentManagerOpen();
                }}
                className="w-full flex items-center justify-center gap-2 px-2 py-1.5 text-xs text-[#A1A1AA] hover:text-white transition-colors hover:bg-white/5 rounded"
              >
                Agent Manager
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
