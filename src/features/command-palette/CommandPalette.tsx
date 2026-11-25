import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useIDEStore } from '../../store';
import { useExtensionsStore } from '../../store/extensionsStore';
import { Search, FileCode, Terminal as TerminalIcon } from 'lucide-react';
import { flattenFileTree, cn } from '../../lib/utils';

interface PaletteItem {
  id: string;
  label: string;
  sublabel?: string;
  kind: 'file' | 'command';
  action: () => void;
}

export function CommandPalette() {
  const { files, openFile, setActiveSidebarView, toggleLeftSidebar, toggleBottomPanel, toggleRightSidebar } = useIDEStore();
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setSearch('>');
        setActiveIndex(0);
        setIsOpen(true);
        setTimeout(() => inputRef.current?.focus(), 30);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setSearch('');
        setActiveIndex(0);
        setIsOpen(true);
        setTimeout(() => inputRef.current?.focus(), 30);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    const handleCustomOpen = (e: any) => {
      const mode = e.detail?.mode;
      setSearch(mode === 'commands' ? '>' : '');
      setActiveIndex(0);
      setIsOpen(true);
      setTimeout(() => inputRef.current?.focus(), 30);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('open-command-palette', handleCustomOpen);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('open-command-palette', handleCustomOpen);
    };
  }, [isOpen]);

  const allCommands: PaletteItem[] = useMemo(
    () => [
      {
        id: 'cmd-extensions',
        label: 'Extensions: Show Marketplace & Installed (Ctrl+Shift+X)',
        kind: 'command',
        action: () => setActiveSidebarView('extensions'),
      },
      {
        id: 'cmd-whiteboard',
        label: 'Tools: Open tldraw Whiteboard Diagramming',
        kind: 'command',
        action: () => useExtensionsStore.getState().toggleWhiteboard(),
      },
      {
        id: 'cmd-markdown',
        label: 'Tools: Open Markdown All in One Live Preview',
        kind: 'command',
        action: () => useExtensionsStore.getState().toggleMarkdownPreview(),
      },
      {
        id: 'cmd-csv',
        label: 'Tools: Open Rainbow CSV Tabular Inspector',
        kind: 'command',
        action: () => useExtensionsStore.getState().toggleCsvViewer(),
      },
      {
        id: 'cmd-mcp',
        label: 'MCP: Open Model Context Protocol (MCP) Server Manager',
        kind: 'command',
        action: () => document.dispatchEvent(new Event('open-mcp-manager')),
      },
      {
        id: 'cmd-bugbot',
        label: 'Git: Run BugBot Automated PR Review',
        kind: 'command',
        action: () => document.dispatchEvent(new Event('open-bugbot')),
      },
      {
        id: 'cmd-composer',
        label: 'Composer: Open Composer Agent (Ctrl+I)',
        kind: 'command',
        action: () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', ctrlKey: true })),
      },
      {
        id: 'cmd-chat',
        label: 'AI: Toggle AI Chat Sidebar (Ctrl+L)',
        kind: 'command',
        action: () => toggleRightSidebar(),
      },
      {
        id: 'cmd-tab',
        label: 'Cursor Tab: Toggle Inline Autocomplete',
        kind: 'command',
        action: () => {
          const cur = useIDEStore.getState().settings.cursorTabEnabled;
          useIDEStore.getState().updateSettings({ cursorTabEnabled: !cur });
        },
      },
      {
        id: 'cmd-settings',
        label: 'Preferences: Open Float Studio Settings',
        kind: 'command',
        action: () => document.dispatchEvent(new Event('open-settings')),
      },
      {
        id: 'cmd-explorer',
        label: 'View: Toggle Primary Sidebar',
        kind: 'command',
        action: () => toggleLeftSidebar(),
      },
      {
        id: 'cmd-terminal',
        label: 'View: Toggle Terminal Panel (Ctrl+`)',
        kind: 'command',
        action: () => toggleBottomPanel(),
      },
      {
        id: 'cmd-theme',
        label: 'Theme: Toggle Dark / Light Mode',
        kind: 'command',
        action: () => {
          const s = useIDEStore.getState();
          s.updateSettings({ theme: s.settings.theme === 'dark' ? 'light' : 'dark' });
        },
      },
    ],
    [setActiveSidebarView, toggleLeftSidebar, toggleBottomPanel, toggleRightSidebar]
  );

  const items = useMemo(() => {
    const trimmed = search.trim();
    const isCommandOnly = trimmed.startsWith('>');
    const q = (isCommandOnly ? trimmed.slice(1) : trimmed).trim().toLowerCase();

    const flatFiles = flattenFileTree(files)
      .filter((f) => f.type === 'file')
      .map<PaletteItem>((f) => ({
        id: `file-${f.id}`,
        label: f.path.split('/').pop() || f.path,
        sublabel: f.path,
        kind: 'file',
        action: () => openFile(f.id),
      }));

    if (isCommandOnly) {
      return allCommands.filter((c) => !q || c.label.toLowerCase().includes(q));
    }

    if (!q) {
      return [...flatFiles.slice(0, 8), ...allCommands.slice(0, 6)];
    }

    const matchedFiles = flatFiles.filter((f) => f.sublabel?.toLowerCase().includes(q));
    const matchedCmds = allCommands.filter((c) => c.label.toLowerCase().includes(q));
    return [...matchedFiles, ...matchedCmds].slice(0, 20);
  }, [search, files, allCommands, openFile]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (items.length > 0 ? (i + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (items.length > 0 ? (i - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
      setIsOpen(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center pt-[12vh]">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setIsOpen(false)} />
      <div className="relative w-full max-w-xl bg-[#0D1117] rounded-xl shadow-2xl border border-[#30363D] overflow-hidden flex flex-col max-h-[55vh]">
        <div className="flex items-center px-4 py-3 border-b border-[#30363D] bg-[#010409]">
          <Search size={16} className="text-[#8B949E] mr-3 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search files by name, or type '>' for commands..."
            className="flex-1 bg-transparent outline-none text-sm text-[#C9D1D9] placeholder:text-[#8B949E]"
          />
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#8B949E]">No matching files or commands.</div>
          ) : (
            items.map((item, idx) => (
              <div
                key={item.id}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.action();
                  setIsOpen(false);
                }}
                className={cn(
                  'px-3 py-2 text-xs rounded-lg cursor-pointer select-none flex items-center justify-between gap-3 transition-colors',
                  idx === activeIndex ? 'bg-[#7C3AED] text-white' : 'text-[#C9D1D9] hover:bg-white/5'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {item.kind === 'file' ? (
                    <FileCode size={14} className={idx === activeIndex ? 'text-white' : 'text-blue-400'} />
                  ) : (
                    <TerminalIcon size={14} className={idx === activeIndex ? 'text-white' : 'text-purple-400'} />
                  )}
                  <span className="font-medium truncate">{item.label}</span>
                </div>
                {item.sublabel && (
                  <span
                    className={cn(
                      'text-[11px] font-mono truncate max-w-[220px]',
                      idx === activeIndex ? 'text-white/80' : 'text-[#8B949E]'
                    )}
                  >
                    {item.sublabel}
                  </span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
