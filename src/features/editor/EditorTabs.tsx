import React from 'react';
import { useIDEStore } from '../../store';
import { X, Circle } from 'lucide-react';
import { cn } from '../../lib/utils';

export function EditorTabs() {
  const { openTabs, activeFileId, setActiveFile, closeTab, files } = useIDEStore();

  const getFileName = (id: string) => {
    const findName = (nodes: any[]): string | null => {
      for (const node of nodes) {
        if (node.id === id) return node.name;
        if (node.children) {
          const res = findName(node.children);
          if (res !== null) return res;
        }
      }
      return null;
    };
    return findName(files) || 'Unknown';
  };

  return (
    <div className="flex bg-[#010409] border-b border-[#30363D] overflow-x-auto no-scrollbar select-none">
      {openTabs.map(tab => {
        const isActive = tab.fileId === activeFileId;
        const name = getFileName(tab.fileId);

        return (
          <div 
            key={tab.id}
            onClick={() => setActiveFile(tab.fileId)}
            className={cn(
              "flex items-center min-w-[120px] max-w-[200px] h-9 px-3 text-sm cursor-pointer border-r border-[#30363D] transition-colors group relative",
              isActive 
                ? "bg-[#0D1117] text-[#C9D1D9] border-t-2 border-t-[#7C3AED]" 
                : "text-[#8B949E] hover:bg-gray-800 hover:text-white border-t-2 border-t-transparent"
            )}
          >
            <span className="truncate flex-1 mr-2">{name}</span>
            <button 
              className={cn(
                "w-5 h-5 flex items-center justify-center rounded-md hover:bg-gray-700 transition-colors",
                tab.isModified && !isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              )}
              onClick={(e) => {
                e.stopPropagation();
                closeTab(tab.id);
              }}
            >
              {tab.isModified ? <Circle size={10} className="fill-current" /> : <X size={14} />}
            </button>
          </div>
        );
      })}
    </div>
  );
}
