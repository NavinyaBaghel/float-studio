import React, { useState } from 'react';
import { useAIStore } from '../../store/aiStore';
import { X, Bot, Plus, Trash, Edit2, Check, Search, Save } from 'lucide-react';
import { Agent } from '../../types/ai';
import { AgentMode } from '../../types/index';

export function AgentManagerModal({ onClose }: { onClose: () => void }) {
  const { agents, setAgents, models } = useAIStore();
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);

  const handleSave = () => {
    if (editingAgent) {
      setAgents(agents.map(a => a.id === editingAgent.id ? editingAgent : a));
      setEditingAgent(null);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-[#0D1117] border border-[#30363D] w-full max-w-4xl h-[80vh] rounded-xl shadow-2xl flex overflow-hidden">
        
        {/* Left Side: Agent List */}
        <div className="w-1/3 border-r border-[#30363D] bg-[#010409] flex flex-col">
          <div className="p-4 border-b border-[#30363D] flex items-center justify-between">
            <h2 className="text-white font-medium flex items-center gap-2">
              <Bot size={16} /> Agent Manager
            </h2>
          </div>
          <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
            {agents.map(agent => (
              <div 
                key={agent.id}
                onClick={() => setEditingAgent(agent)}
                className={`p-3 rounded-lg mb-2 cursor-pointer transition-colors border ${editingAgent?.id === agent.id ? 'bg-[#161B22] border-[#7C3AED]/50' : 'bg-transparent border-transparent hover:bg-[#161B22]/50'}`}
              >
                <div className="font-medium text-sm text-[#C9D1D9]">{agent.name}</div>
                <div className="text-xs text-[#8B949E] mt-1 line-clamp-1">{agent.description}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Agent Editor */}
        <div className="w-2/3 flex flex-col bg-[#0D1117] relative">
          <button 
            onClick={onClose}
            className="absolute top-4 right-4 p-1.5 text-[#8B949E] hover:text-white rounded-md transition-colors"
          >
            <X size={16} />
          </button>
          
          {editingAgent ? (
            <div className="flex flex-col h-full">
              <div className="p-6 border-b border-[#30363D]">
                <h3 className="text-lg font-medium text-white mb-1">Edit Agent</h3>
                <p className="text-xs text-[#8B949E]">Configure agent behavior and model routing.</p>
              </div>
              
              <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
                <div>
                  <label className="block text-xs font-medium text-[#C9D1D9] mb-2">Agent Name</label>
                  <input 
                    type="text" 
                    value={editingAgent.name}
                    onChange={e => setEditingAgent({...editingAgent, name: e.target.value})}
                    className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
                
                <div>
                  <label className="block text-xs font-medium text-[#C9D1D9] mb-2">Description</label>
                  <input 
                    type="text" 
                    value={editingAgent.description}
                    onChange={e => setEditingAgent({...editingAgent, description: e.target.value})}
                    className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
                
                <div>
                  <label className="block text-xs font-medium text-[#C9D1D9] mb-2">Mode</label>
                  <select 
                    value={editingAgent.mode}
                    onChange={e => setEditingAgent({...editingAgent, mode: e.target.value as AgentMode})}
                    className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  >
                    <option value="ask">Ask (Chat)</option>
                    <option value="edit">Edit (Code changes)</option>
                    <option value="agent">Agent (Autonomous)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#C9D1D9] mb-2">Default Model</label>
                  <select 
                    value={editingAgent.defaultModel}
                    onChange={e => setEditingAgent({...editingAgent, defaultModel: e.target.value})}
                    className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED]"
                  >
                    {models.map(m => (
                      <option key={m.id} value={m.id}>{m.displayName} ({m.providerId})</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#C9D1D9] mb-2">System Instructions</label>

                  <textarea 
                    value={editingAgent.systemInstructions}
                    onChange={e => setEditingAgent({...editingAgent, systemInstructions: e.target.value})}
                    className="w-full bg-[#010409] border border-[#30363D] rounded-md px-3 py-2 text-sm text-white focus:outline-none focus:border-[#7C3AED] h-32 resize-none"
                  />
                </div>
              </div>
              
              <div className="p-4 border-t border-[#30363D] flex justify-end gap-3">
                <button 
                  onClick={() => setEditingAgent(null)}
                  className="px-4 py-2 text-sm text-[#C9D1D9] hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleSave}
                  className="px-4 py-2 bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm rounded-md transition-colors flex items-center gap-2"
                >
                  <Save size={14} /> Save Changes
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[#8B949E] text-sm">
              Select an agent to edit
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
