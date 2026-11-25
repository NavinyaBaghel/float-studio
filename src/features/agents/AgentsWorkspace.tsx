import React, { useState, useEffect } from 'react';
import { useAgentOrchestratorStore } from '../../store/agentOrchestratorStore';
import { LayoutDashboard, CheckSquare, List, Users, Activity, ShieldCheck, Clock, Settings, Network } from 'lucide-react';
import { AgentsOverview } from './AgentsOverview';
import { ActiveTasks } from './ActiveTasks';
import { AgentQueue } from './AgentQueue';
import { CustomAgents } from './CustomAgents';
import { AgentActivity } from './AgentActivity';

type AgentTab = 'overview' | 'active' | 'queue' | 'custom' | 'activity';

export function AgentsWorkspace() {
  const [activeTab, setActiveTab] = useState<AgentTab>('overview');
  const { fetchTasks } = useAgentOrchestratorStore();

  useEffect(() => {
    fetchTasks();
    const interval = setInterval(fetchTasks, 2000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex w-full h-full bg-[#0D1117] text-[#C9D1D9]">
      {/* Sidebar for Agents Command Center */}
      <div className="w-56 border-r border-[#30363D] bg-[#010409] flex flex-col py-4">
        <div className="px-4 mb-4 text-xs font-semibold text-[#8B949E] uppercase tracking-wider">
          Agent Command Center
        </div>
        <div className="flex flex-col gap-1 px-2">
          <TabItem icon={LayoutDashboard} label="Overview" isActive={activeTab === 'overview'} onClick={() => setActiveTab('overview')} />
          <TabItem icon={Network} label="Active Tasks" isActive={activeTab === 'active'} onClick={() => setActiveTab('active')} />
          <TabItem icon={List} label="Task Queue" isActive={activeTab === 'queue'} onClick={() => setActiveTab('queue')} />
          <TabItem icon={Users} label="Custom Agents" isActive={activeTab === 'custom'} onClick={() => setActiveTab('custom')} />
          <TabItem icon={Activity} label="Activity Log" isActive={activeTab === 'activity'} onClick={() => setActiveTab('activity')} />
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto">
        {activeTab === 'overview' && <AgentsOverview />}
        {activeTab === 'active' && <ActiveTasks />}
        {activeTab === 'queue' && <AgentQueue />}
        {activeTab === 'custom' && <CustomAgents />}
        {activeTab === 'activity' && <AgentActivity />}
      </div>
    </div>
  );
}

function TabItem({ icon: Icon, label, isActive, onClick }: { icon: any, label: string, isActive: boolean, onClick: () => void }) {
  return (
    <button 
      onClick={onClick}
      className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm transition-colors ${
        isActive 
          ? 'bg-[#161B22] text-white border border-[#30363D]' 
          : 'text-[#8B949E] hover:text-[#C9D1D9] hover:bg-[#161B22]/50 border border-transparent'
      }`}
    >
      <Icon size={16} />
      <span>{label}</span>
    </button>
  );
}
