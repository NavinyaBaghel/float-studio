import React, { useState, useEffect } from 'react';
import {
  FileCode,
  Folder,
  Database,
  GitBranch,
  Terminal,
  AlertCircle,
  BookOpen,
  Globe,
  Search,
} from 'lucide-react';
import { useIDEStore } from '../../store';
import { flattenFileTree, cn } from '../../lib/utils';
import { ContextTag } from './contextEngine';

interface MentionPopupProps {
  filter: string;
  onSelect: (tag: ContextTag) => void;
  onClose: () => void;
}

export function MentionPopup({ filter, onSelect, onClose }: MentionPopupProps) {
  const { files } = useIDEStore();
  const flat = flattenFileTree(files);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const query = filter.toLowerCase().trim();

  // Standard system mentions
  const systemMentions: ContextTag[] = [
    { id: 'codebase', type: 'codebase', name: 'Codebase' },
    { id: 'web', type: 'web', name: 'web (Live Web Search)' },
    { id: 'browser', type: 'browser', name: 'browser (Computer Use)' },
    { id: 'git', type: 'git', name: 'Git' },
    { id: 'terminal', type: 'terminal', name: 'Terminal' },
    { id: 'problems', type: 'problems', name: 'Problems' },
    { id: 'docs', type: 'docs', name: 'Docs' },
  ];

  // File mentions from current project
  const fileMentions: ContextTag[] = flat.map((f) => ({
    id: f.id,
    type: f.type === 'folder' ? 'folder' : 'file',
    name: f.path,
  }));

  const allItems = [...systemMentions, ...fileMentions].filter((item) =>
    item.name.toLowerCase().includes(query)
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [filter]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % Math.max(allItems.length, 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + allItems.length) % Math.max(allItems.length, 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (allItems[selectedIndex]) {
          onSelect(allItems[selectedIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [allItems, selectedIndex, onSelect, onClose]);

  const getIcon = (type: ContextTag['type']) => {
    switch (type) {
      case 'codebase':
        return <Database size={13} className="text-purple-400" />;
      case 'file':
        return <FileCode size={13} className="text-blue-400" />;
      case 'folder':
        return <Folder size={13} className="text-yellow-400" />;
      case 'git':
        return <GitBranch size={13} className="text-orange-400" />;
      case 'terminal':
        return <Terminal size={13} className="text-emerald-400" />;
      case 'problems':
        return <AlertCircle size={13} className="text-red-400" />;
      case 'docs':
        return <BookOpen size={13} className="text-cyan-400" />;
      case 'web':
        return <Globe size={13} className="text-emerald-400" />;
      case 'browser':
        return <Globe size={13} className="text-purple-400" />;
    }
  };

  if (allItems.length === 0) {
    return (
      <div className="absolute bottom-full mb-1 left-0 w-64 bg-[#12171F] border border-[#30363D] shadow-2xl rounded-xl p-2 text-xs text-[#8B949E] z-50">
        No matching context found.
      </div>
    );
  }

  return (
    <div className="absolute bottom-full mb-1 left-0 w-72 max-h-60 overflow-y-auto bg-[#12171F]/98 backdrop-blur-md border border-[#30363D] shadow-2xl rounded-xl p-1 z-50 flex flex-col gap-0.5 text-xs text-[#C9D1D9]">
      <div className="px-2 py-1 text-[10px] uppercase font-semibold text-[#8B949E] border-b border-[#30363D]/60 mb-0.5 flex items-center justify-between">
        <span>@ Context Mentions</span>
        <span className="lowercase font-mono text-[9px]">↑↓ to navigate</span>
      </div>

      {allItems.slice(0, 15).map((item, index) => (
        <div
          key={item.id + item.name}
          onClick={() => onSelect(item)}
          className={cn(
            'flex items-center gap-2 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors',
            index === selectedIndex
              ? 'bg-purple-600/30 text-white border border-purple-500/40'
              : 'hover:bg-white/5 text-[#C9D1D9] border border-transparent'
          )}
        >
          {getIcon(item.type)}
          <span className="font-mono text-xs truncate flex-1">{item.name}</span>
          <span className="text-[10px] uppercase font-sans text-[#8B949E]">{item.type}</span>
        </div>
      ))}
    </div>
  );
}
