import React, { useEffect, useState } from 'react';
import { useIDEStore } from '../../store';
import { useComposerStore } from '../../store/composerStore';
import {
  GitBranch,
  Sparkles,
  AlertCircle,
  Zap,
  Cpu,
} from 'lucide-react';
import { flattenFileTree, cn } from '../../lib/utils';

export function StatusBar() {
  const {
    settings,
    updateSettings,
    aiModel,
    activeFileId,
    files,
    terminalEntries,
    diagnostics,
    workspaceMode,
    setActiveSidebarView,
  } = useIDEStore();

  const { toggleComposer, isOpen: composerOpen } = useComposerStore();
  const [branch, setBranch] = useState('main');

  useEffect(() => {
    if (workspaceMode !== 'local') {
      setBranch('main');
      return;
    }
    fetch('/api/git/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.branch) setBranch(d.branch);
      })
      .catch(() => {});
  }, [workspaceMode, files]);

  const flat = flattenFileTree(files);
  const activeFile = flat.find((f) => f.id === activeFileId);

  const getLanguageName = (fileName?: string) => {
    if (!fileName) return 'Plain Text';
    if (fileName.endsWith('.tsx')) return 'TypeScript React';
    if (fileName.endsWith('.ts')) return 'TypeScript';
    if (fileName.endsWith('.jsx')) return 'JavaScript React';
    if (fileName.endsWith('.js')) return 'JavaScript';
    if (fileName.endsWith('.json')) return 'JSON';
    if (fileName.endsWith('.css')) return 'CSS';
    if (fileName.endsWith('.html')) return 'HTML';
    if (fileName.endsWith('.py')) return 'Python';
    if (fileName.endsWith('.md') || fileName.endsWith('.mdc')) return 'Markdown';
    if (fileName.endsWith('.csv')) return 'CSV';
    return 'Plain Text';
  };

  const errorCount = diagnostics.length + terminalEntries.filter((e) => e.type === 'error').length;

  return (
    <div className="h-6 w-full bg-[#010409] border-t border-[#30363D] flex items-center justify-between px-3 text-[11px] text-[#8B949E] font-sans select-none shrink-0 z-40">
      {/* Left Items */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => setActiveSidebarView('git')}
          className="flex items-center gap-1 hover:text-white cursor-pointer transition-colors"
          title={`Git Branch: ${branch} (Open Source Control)`}
        >
          <GitBranch size={12} className="text-purple-400" />
          <span className="font-mono">{branch}</span>
        </button>

        <button
          type="button"
          className={cn(
            'flex items-center gap-1.5 cursor-pointer transition-colors',
            errorCount > 0 ? 'text-red-400 font-semibold' : 'hover:text-white'
          )}
          onClick={() => useIDEStore.getState().setActiveBottomTab('problems')}
          title="View Problems Panel"
        >
          <AlertCircle size={11} className={errorCount > 0 ? 'text-red-400' : 'text-[#8B949E]'} />
          <span>{errorCount}</span>
        </button>
      </div>

      {/* Center AI Status */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => updateSettings({ cursorTabEnabled: !settings.cursorTabEnabled })}
          className={cn(
            'flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer transition-colors text-[10px] font-mono',
            settings.cursorTabEnabled !== false
              ? 'bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 border border-purple-500/30'
              : 'text-[#8B949E] hover:text-white bg-white/5'
          )}
          title="Click to toggle Cursor Tab inline autocomplete"
        >
          <Zap size={10} className={settings.cursorTabEnabled !== false ? 'text-purple-400' : ''} />
          <span>Tab: {settings.cursorTabEnabled !== false ? 'Active' : 'Off'}</span>
        </button>

        <button
          onClick={toggleComposer}
          className={cn(
            'flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer transition-colors text-[10px] font-mono',
            composerOpen
              ? 'bg-purple-600 text-white'
              : 'hover:text-white bg-white/5 hover:bg-white/10 text-[#C9D1D9]'
          )}
          title="Toggle Cursor Composer (Cmd+I)"
        >
          <Sparkles size={10} className="text-purple-400" />
          <span>Composer</span>
        </button>
      </div>

      {/* Right Items */}
      <div className="flex items-center gap-3 font-mono text-[10px]">
        <button
          type="button"
          onClick={() => useIDEStore.getState().setSettingsOpen(true)}
          className="flex items-center gap-1 text-purple-400 hover:text-purple-300 cursor-pointer bg-purple-950/40 px-1.5 py-0.5 rounded border border-purple-800/40 transition-colors"
          title="Click to configure Gemini API key"
        >
          <Cpu size={10} />
          <span>Gemini 4 Hydrogen</span>
        </button>

        <span className="hidden sm:inline">{getLanguageName(activeFile?.path)}</span>
        <span className="hidden md:inline">UTF-8</span>
      </div>
    </div>
  );
}
