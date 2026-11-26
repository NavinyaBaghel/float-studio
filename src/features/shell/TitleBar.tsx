import React from 'react';
import {
  PanelLeft,
  PanelBottom,
  PanelRight,
  Search,
  Sparkles,
  Settings,
  Server,
  FolderOpen,
} from 'lucide-react';
import { useIDEStore } from '../../store';
import { useComposerStore } from '../../store/composerStore';
import { FloatLogoMark } from '../../components/FloatLogo';
import { cn } from '../../lib/utils';

export function TitleBar() {
  const {
    projectName,
    workspaceMode,
    workspaceRoot,
    leftSidebarOpen,
    toggleLeftSidebar,
    bottomPanelOpen,
    toggleBottomPanel,
    rightSidebarOpen,
    toggleRightSidebar,
    loadLocalWorkspace,
    setSettingsOpen,
  } = useIDEStore();
  const { isOpen: composerOpen, toggleComposer } = useComposerStore();

  const handleOpenFolder = async () => {
    let target: string | null = null;
    if (window.floatDesktop?.openFolderDialog) {
      target = await window.floatDesktop.openFolderDialog();
    } else {
      target = window.prompt('Open local workspace folder:', workspaceRoot || '');
    }
    if (target && target.trim()) {
      try {
        await loadLocalWorkspace(target.trim());
      } catch (err: any) {
        window.alert(err.message || 'Could not open folder');
      }
    }
  };

  return (
    <header className="h-9 w-full bg-[#010409] border-b border-[#30363D] px-3 flex items-center justify-between select-none shrink-0 z-40">
      {/* Left: Brand & Active Workspace */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5">
          <FloatLogoMark size={18} />
          <span className="text-xs font-semibold text-white tracking-tight">Float</span>
        </div>

        <span className="text-[#30363D]">/</span>

        <button
          onClick={handleOpenFolder}
          className="flex items-center gap-1.5 px-2 py-0.5 rounded hover:bg-white/5 transition-colors min-w-0 group"
          title={workspaceRoot ? `Local workspace: ${workspaceRoot} (click to switch folder)` : 'Open Local Folder'}
        >
          <FolderOpen size={12} className="text-[#8B949E] group-hover:text-purple-400 shrink-0" />
          <span className="text-xs text-[#C9D1D9] font-medium truncate max-w-[160px]">
            {projectName || 'Workspace'}
          </span>
          <span
            className={cn(
              'text-[9px] font-mono px-1.5 rounded border shrink-0',
              workspaceMode === 'local'
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-white/5 text-[#8B949E] border-[#30363D]'
            )}
          >
            {workspaceMode === 'local' ? 'LOCAL' : 'VIRTUAL'}
          </span>
        </button>
      </div>

      {/* Center: Cursor-style Quick Search / Command Palette Trigger */}
      <button
        onClick={() => document.dispatchEvent(new CustomEvent('open-command-palette', { detail: { mode: 'files' } }))}
        className="hidden sm:flex items-center justify-between w-full max-w-md mx-4 px-3 py-1 rounded-md bg-[#0D1117] hover:bg-[#161B22] border border-[#30363D] hover:border-[#484F58] text-xs text-[#8B949E] transition-colors"
        title="Quick Open Files (Ctrl+P) or Commands (Ctrl+Shift+P)"
      >
        <span className="flex items-center gap-2 truncate">
          <Search size={12} className="text-[#8B949E] shrink-0" />
          <span className="truncate">{projectName || 'Float Studio'} — search files or commands</span>
        </span>
        <kbd className="text-[10px] font-mono bg-[#161B22] border border-[#30363D] px-1.5 py-0.2 rounded text-[#8B949E] shrink-0 ml-2">
          Ctrl+P
        </kbd>
      </button>

      {/* Right: Layout & AI Controls */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          onClick={toggleComposer}
          className={cn(
            'flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors mr-1',
            composerOpen
              ? 'bg-purple-600 text-white'
              : 'bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 border border-purple-500/30'
          )}
          title="Composer Agent (Ctrl+I)"
        >
          <Sparkles size={12} />
          <span className="hidden md:inline">Composer</span>
        </button>

        <LayoutToggleIcon
          icon={PanelLeft}
          active={leftSidebarOpen}
          onClick={toggleLeftSidebar}
          title="Toggle Primary Sidebar"
        />
        <LayoutToggleIcon
          icon={PanelBottom}
          active={bottomPanelOpen}
          onClick={toggleBottomPanel}
          title="Toggle Terminal Panel (Ctrl+`)"
        />
        <LayoutToggleIcon
          icon={PanelRight}
          active={rightSidebarOpen}
          onClick={toggleRightSidebar}
          title="Toggle AI Chat Pane (Ctrl+L)"
        />

        <div className="w-px h-4 bg-[#30363D] mx-1" />

        <LayoutToggleIcon
          icon={Server}
          active={false}
          onClick={() => document.dispatchEvent(new Event('open-mcp-manager'))}
          title="MCP Servers"
        />
        <LayoutToggleIcon
          icon={Settings}
          active={false}
          onClick={() => setSettingsOpen(true)}
          title="Settings"
        />
      </div>
    </header>
  );
}

function LayoutToggleIcon({
  icon: Icon,
  active,
  onClick,
  title,
}: {
  icon: any;
  active: boolean;
  onClick: () => void;
  title: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'p-1.5 rounded transition-colors',
        active ? 'text-white bg-white/10' : 'text-[#8B949E] hover:text-white hover:bg-white/5'
      )}
    >
      <Icon size={14} />
    </button>
  );
}
