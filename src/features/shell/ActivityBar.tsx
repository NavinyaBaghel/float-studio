import React from 'react';
import { Files, Search, Settings, MessageSquare, Terminal, Bot, BarChart2, BugPlay, Cpu, Sparkles, GitBranch, Blocks, Server } from 'lucide-react';
import { useIDEStore } from '../../store';
import { useComposerStore } from '../../store/composerStore';
import { cn } from '../../lib/utils';

export function ActivityBar() {
  const { 
    activeWorkspace, setActiveWorkspace,
    leftSidebarOpen, toggleLeftSidebar,
    activeSidebarView, setActiveSidebarView,
    rightSidebarOpen, toggleRightSidebar,
    bottomPanelOpen, toggleBottomPanel,
    setSettingsOpen,
  } = useIDEStore();
  const { isOpen: composerOpen, toggleComposer } = useComposerStore();

  const handleSidebarClick = (view: 'explorer' | 'search' | 'git' | 'debug' | 'extensions') => {
    if (activeWorkspace !== 'code') setActiveWorkspace('code');
    if (leftSidebarOpen && activeSidebarView === view) {
      toggleLeftSidebar();
    } else {
      setActiveSidebarView(view);
    }
  };

  return (
    <div className="w-12 h-full bg-[#010409] border-r border-[#30363D] flex flex-col items-center py-2.5 select-none flex-shrink-0">
      <div className="flex-1 flex flex-col gap-3">
        <ActivityIcon 
          icon={Files} 
          isActive={leftSidebarOpen && activeSidebarView === 'explorer'} 
          onClick={() => handleSidebarClick('explorer')} 
          title="Explorer" 
        />
        <ActivityIcon 
          icon={Search} 
          isActive={leftSidebarOpen && activeSidebarView === 'search'} 
          onClick={() => handleSidebarClick('search')} 
          title="Search" 
        />
        <ActivityIcon 
          icon={GitBranch} 
          isActive={leftSidebarOpen && activeSidebarView === 'git'} 
          onClick={() => handleSidebarClick('git')} 
          title="Source Control" 
        />
        <ActivityIcon 
          icon={BugPlay} 
          isActive={leftSidebarOpen && activeSidebarView === 'debug'} 
          onClick={() => handleSidebarClick('debug')} 
          title="Run & Debug (V8 Inspector)" 
        />
        <ActivityIcon 
          icon={Blocks} 
          isActive={leftSidebarOpen && activeSidebarView === 'extensions'} 
          onClick={() => handleSidebarClick('extensions')} 
          title="Extensions (Ctrl+Shift+X)" 
        />
      </div>
      
      <div className="flex flex-col gap-4">
        <ActivityIcon 
          icon={Terminal} 
          isActive={bottomPanelOpen} 
          onClick={toggleBottomPanel} 
          title="Terminal" 
        />
        <ActivityIcon 
          icon={Sparkles} 
          isActive={composerOpen} 
          onClick={toggleComposer} 
          title="Composer (Cmd+I)" 
        />
        <ActivityIcon 
          icon={MessageSquare} 
          isActive={rightSidebarOpen} 
          onClick={toggleRightSidebar} 
          title="AI Assistant (Cmd+L)" 
        />
        <ActivityIcon 
           icon={Cpu} 
           isActive={activeWorkspace === 'agents'} 
           onClick={() => setActiveWorkspace(activeWorkspace === 'agents' ? 'code' : 'agents')} 
           title="Agent Command Center" 
         />
        <ActivityIcon 
           icon={BarChart2} 
           isActive={activeWorkspace === 'evals'} 
           onClick={() => setActiveWorkspace(activeWorkspace === 'evals' ? 'code' : 'evals')} 
           title="Evals" 
         />
        <ActivityIcon 
           icon={Bot} 
          isActive={false} 
          onClick={() => document.dispatchEvent(new Event('open-agent-manager'))} 
          title="Agent Manager" 
        />
        <ActivityIcon 
          icon={Server} 
          isActive={false} 
          onClick={() => document.dispatchEvent(new Event('open-mcp-manager'))} 
          title="Model Context Protocol (MCP) Servers" 
        />
        <ActivityIcon 
          icon={Settings} 
          isActive={false} 
          onClick={() => setSettingsOpen(true)} 
          title="Settings" 
        />
      </div>
    </div>
  );
}

function ActivityIcon({ icon: Icon, isActive, onClick, title }: { icon: any, isActive: boolean, onClick: () => void, title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        "p-2.5 rounded-xl transition-colors cursor-pointer group flex items-center justify-center",
        isActive 
          ? "text-white opacity-100" 
          : "text-[#8B949E] hover:text-white"
      )}
    >
      <Icon size={22} strokeWidth={isActive ? 2 : 1.5} className={cn("transition-transform group-active:scale-95", isActive && "opacity-100")} />
    </button>
  );
}
