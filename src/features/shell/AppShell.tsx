import React, { useEffect, useState, useRef } from 'react';
import { useIDEStore } from '../../store';
import { TitleBar } from './TitleBar';
import { ActivityBar } from './ActivityBar';
import { FileExplorer } from '../explorer/FileExplorer';
import { EditorArea } from '../editor/EditorArea';
import { AIPanel } from '../ai/AIPanel';
import { BottomPanel } from '../terminal/BottomPanel';
import { SearchPanel } from '../search/SearchPanel';
import { CommandPalette } from '../command-palette/CommandPalette';
import { SettingsModal } from '../settings/SettingsModal';
import { AgentManagerModal } from '../ai/AgentManagerModal';
import { EvalsWorkspace } from '../evals/EvalsWorkspace';
import { AgentsWorkspace } from '../agents/AgentsWorkspace';
import { ComposerModal } from '../composer/ComposerModal';
import { useComposerStore } from '../../store/composerStore';
import { GitPanel } from '../git/GitPanel';
import { DebugPanel } from '../debug/DebugPanel';
import { ExtensionsPanel } from '../extensions/ExtensionsPanel';
import { WhiteboardModal } from '../extensions/tools/WhiteboardModal';
import { MarkdownPreviewModal } from '../extensions/tools/MarkdownPreviewModal';
import { CsvViewerModal } from '../extensions/tools/CsvViewerModal';
import { McpServerManagerModal } from '../mcp/McpServerManagerModal';
import { BugBotModal } from '../git/BugBotModal';
import { StatusBar } from './StatusBar';

export function AppShell() {
  const {
    saveProject,
    files,
    workspaceMode,
    refreshWorkspaceTree,
    activeWorkspace,
    leftSidebarOpen,
    activeSidebarView,
    rightSidebarOpen,
    bottomPanelOpen,
    settings,
  } = useIDEStore();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [agentManagerOpen, setAgentManagerOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [bugbotOpen, setBugbotOpen] = useState(false);

  // Resizable panel dimensions (responsive so center editor never gets squeezed)
  const [leftWidth, setLeftWidth] = useState(236);
  const [rightWidth, setRightWidth] = useState(330);
  const [bottomHeight, setBottomHeight] = useState(210);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );
  const dragRef = useRef<'left' | 'right' | 'bottom' | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const availableWidth = Math.max(600, viewportWidth - 48);
  const minCenterWidth = 380;
  let effectiveLeftWidth = leftSidebarOpen ? leftWidth : 0;
  let effectiveRightWidth = rightSidebarOpen ? rightWidth : 0;
  const maxCombinedSidebars = Math.max(360, availableWidth - minCenterWidth);
  if (effectiveLeftWidth + effectiveRightWidth > maxCombinedSidebars) {
    if (leftSidebarOpen && rightSidebarOpen) {
      effectiveLeftWidth = Math.max(180, Math.min(leftWidth, Math.floor(maxCombinedSidebars * 0.42)));
      effectiveRightWidth = Math.max(240, maxCombinedSidebars - effectiveLeftWidth);
    } else if (leftSidebarOpen) {
      effectiveLeftWidth = Math.min(leftWidth, maxCombinedSidebars);
    } else if (rightSidebarOpen) {
      effectiveRightWidth = Math.min(rightWidth, maxCombinedSidebars);
    }
  }

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!dragRef.current) return;
      if (dragRef.current === 'left') {
        const next = Math.min(460, Math.max(180, e.clientX - 48));
        setLeftWidth(next);
      } else if (dragRef.current === 'right') {
        const next = Math.min(580, Math.max(280, window.innerWidth - e.clientX));
        setRightWidth(next);
      } else if (dragRef.current === 'bottom') {
        const next = Math.min(480, Math.max(130, window.innerHeight - e.clientY - 24));
        setBottomHeight(next);
      }
    };
    const onMouseUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const startResize = (target: 'left' | 'right' | 'bottom') => {
    dragRef.current = target;
    document.body.style.cursor = target === 'bottom' ? 'row-resize' : 'col-resize';
    document.body.style.userSelect = 'none';
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', settings.theme === 'dark');
  }, [settings.theme]);

  // Live filesystem sync over WebSocket when in local disk workspace mode
  useEffect(() => {
    if (workspaceMode !== 'local') return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/events`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'fs_batch') {
          refreshWorkspaceTree();
        }
      } catch {
        // Ignore malformed event
      }
    };
    return () => {
      ws.close();
    };
  }, [workspaceMode, refreshWorkspaceTree]);

  useEffect(() => {
    const handleOpenSettings = () => setSettingsOpen(true);
    const handleOpenAgentManager = () => setAgentManagerOpen(true);
    const handleOpenMcp = () => setMcpOpen(true);
    const handleOpenBugbot = () => setBugbotOpen(true);

    document.addEventListener('open-settings', handleOpenSettings);
    document.addEventListener('open-agent-manager', handleOpenAgentManager);
    document.addEventListener('open-mcp-manager', handleOpenMcp);
    document.addEventListener('open-bugbot', handleOpenBugbot);

    // Global Cursor Shortcuts: Cmd/Ctrl+I (Composer), Cmd/Ctrl+L (AI Chat), Cmd/Ctrl+Shift+X (Extensions), Ctrl+` (Terminal)
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        useComposerStore.getState().toggleComposer();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        useIDEStore.getState().toggleRightSidebar();
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        const store = useIDEStore.getState();
        if (store.leftSidebarOpen && store.activeSidebarView === 'extensions') {
          store.toggleLeftSidebar();
        } else {
          store.setActiveSidebarView('extensions');
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === '`') {
        e.preventDefault();
        useIDEStore.getState().toggleBottomPanel();
      }
    };
    window.addEventListener('keydown', handleGlobalShortcuts);

    const saveTimeout = setTimeout(() => {
      saveProject();
    }, 2000);

    return () => {
      document.removeEventListener('open-settings', handleOpenSettings);
      document.removeEventListener('open-agent-manager', handleOpenAgentManager);
      document.removeEventListener('open-mcp-manager', handleOpenMcp);
      document.removeEventListener('open-bugbot', handleOpenBugbot);
      window.removeEventListener('keydown', handleGlobalShortcuts);
      clearTimeout(saveTimeout);
    };
  }, [files, saveProject]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#010409] text-[#C9D1D9] flex flex-col font-sans selection:bg-[#7C3AED]/30">
      <TitleBar />

      <div className="flex-1 flex min-h-0 min-w-0">
        <ActivityBar />

        <div className="flex-1 flex min-w-0 min-h-0">
          {leftSidebarOpen && (
            <>
              <div
                style={{ width: effectiveLeftWidth }}
                className="bg-[#010409] border-r border-[#30363D] shrink-0 flex flex-col min-w-0"
              >
                {activeSidebarView === 'explorer' && <FileExplorer />}
                {activeSidebarView === 'search' && <SearchPanel />}
                {activeSidebarView === 'git' && <GitPanel />}
                {activeSidebarView === 'debug' && <DebugPanel />}
                {activeSidebarView === 'extensions' && <ExtensionsPanel />}
              </div>
              <div
                onMouseDown={() => startResize('left')}
                className="w-1 cursor-col-resize hover:bg-purple-500/60 transition-colors shrink-0 z-20"
                title="Drag to resize sidebar"
              />
            </>
          )}

          <div className="flex-1 flex flex-col min-w-0 min-h-0">
            <div className="flex-1 min-h-0 relative">
              {activeWorkspace === 'code' && <EditorArea />}
              {activeWorkspace === 'evals' && <EvalsWorkspace />}
              {activeWorkspace === 'agents' && <AgentsWorkspace />}
            </div>

            {bottomPanelOpen && (
              <>
                <div
                  onMouseDown={() => startResize('bottom')}
                  className="h-1 cursor-row-resize hover:bg-purple-500/60 transition-colors shrink-0 z-20"
                  title="Drag to resize terminal"
                />
                <div
                  style={{ height: bottomHeight }}
                  className="border-t border-[#30363D] bg-[#010409] shrink-0"
                >
                  <BottomPanel />
                </div>
              </>
            )}
          </div>

          {rightSidebarOpen && (
            <>
              <div
                onMouseDown={() => startResize('right')}
                className="w-1 cursor-col-resize hover:bg-purple-500/60 transition-colors shrink-0 z-20"
                title="Drag to resize AI sidebar"
              />
              <div
                style={{ width: effectiveRightWidth }}
                className="border-l border-[#30363D] bg-[#010409] shrink-0 flex flex-col min-w-0"
              >
                <AIPanel />
              </div>
            </>
          )}
        </div>
      </div>

      <StatusBar />
      <ComposerModal />
      <WhiteboardModal />
      <MarkdownPreviewModal />
      <CsvViewerModal />
      <CommandPalette />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {agentManagerOpen && <AgentManagerModal onClose={() => setAgentManagerOpen(false)} />}
      {mcpOpen && <McpServerManagerModal onClose={() => setMcpOpen(false)} />}
      {bugbotOpen && <BugBotModal onClose={() => setBugbotOpen(false)} />}
    </div>
  );
}
