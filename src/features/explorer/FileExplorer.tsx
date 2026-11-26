import React, { useState } from 'react';
import { useIDEStore } from '../../store';
import { ChevronRight, ChevronDown, File, Folder, FolderOpen, FileJson, FileCode2, Image, FileText, Plus, FolderPlus, RefreshCw, Trash } from 'lucide-react';
import { FileNode } from '../../types';
import { cn } from '../../lib/utils';
import { v4 as uuidv4 } from 'uuid';

export function FileExplorer() {
  const { projectName, workspaceMode, workspaceRoot, files, openFile, addFile, loadLocalWorkspace, refreshWorkspaceTree } = useIDEStore();

  if (!projectName) return null;

  const handleOpenFolder = async () => {
    let target: string | null = null;
    if (window.floatDesktop?.openFolderDialog) {
      target = await window.floatDesktop.openFolderDialog();
    } else {
      target = window.prompt('Enter local workspace folder path:', workspaceRoot || '');
    }
    if (target && target.trim()) {
      try {
        await loadLocalWorkspace(target.trim());
      } catch (err: any) {
        window.alert(err.message || 'Could not open folder');
      }
    }
  };

  const handleNewFile = () => {
    const name = window.prompt("New File Name (relative path or name):");
    if (name) {
      addFile(null, { id: uuidv4(), name, type: 'file', content: '' });
    }
  };

  const handleNewFolder = () => {
    const name = window.prompt("New Folder Name:");
    if (name) {
      addFile(null, { id: uuidv4(), name, type: 'folder', isOpen: true, children: [] });
    }
  };

  return (
    <div className="h-full flex flex-col text-sm">
      <div className="group px-4 py-3 flex items-center justify-between select-none border-b border-[#30363D]/40">
        <div className="flex items-center gap-1.5 min-w-0 pr-2">
          <span className="font-semibold text-xs tracking-wider uppercase text-[#8B949E] truncate" title={workspaceRoot || projectName}>
            {projectName}
          </span>
          <span className={cn(
            "text-[9px] px-1.5 py-0.2 rounded font-mono shrink-0",
            workspaceMode === 'local'
              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
              : "bg-gray-800 text-[#8B949E]"
          )}>
            {workspaceMode === 'local' ? 'DISK' : 'VIRTUAL'}
          </span>
        </div>
        <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100 transition-opacity shrink-0">
          <button onClick={handleOpenFolder} className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-gray-800" title="Open Local Folder"><FolderOpen size={14} /></button>
          {workspaceMode === 'local' && (
            <button onClick={() => refreshWorkspaceTree()} className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-gray-800" title="Refresh Explorer"><RefreshCw size={13} /></button>
          )}
          <button onClick={handleNewFile} className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-gray-800" title="New File"><Plus size={14} /></button>
          <button onClick={handleNewFolder} className="p-1 text-[#8B949E] hover:text-white rounded hover:bg-gray-800" title="New Folder"><FolderPlus size={14} /></button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto pb-4 group">
        {files.map(node => (
          <FileTreeNode key={node.id} node={node} level={0} onFileClick={openFile} />
        ))}
      </div>
    </div>
  );
}

function FileTreeNode({ node, level, onFileClick }: { node: FileNode, level: number, onFileClick: (id: string) => void }) {
  const { activeFileId } = useIDEStore();
  const deleteFile = useIDEStore(state => state.deleteFile);
  const [isOpen, setIsOpen] = React.useState(node.isOpen ?? false);
  const isFolder = node.type === 'folder';
  const isActive = activeFileId === node.id;

  const handleClick = () => {
    if (isFolder) {
      setIsOpen(!isOpen);
    } else {
      onFileClick(node.id);
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(`Delete ${node.name}?`)) {
      deleteFile(node.id);
    }
  };

  const paddingLeft = `${(level * 12) + 16}px`;

  return (
    <div>
      <div 
        className={cn(
          "flex items-center py-1.5 pr-2 cursor-pointer select-none transition-colors group/node",
          isActive 
            ? "bg-gray-800 font-semibold text-white" 
            : "hover:bg-gray-800 text-[#C9D1D9]"
        )}
        style={{ paddingLeft }}
        onClick={handleClick}
      >
        <div className="w-4 h-4 flex items-center justify-center mr-1 text-[#8B949E] shrink-0">
          {isFolder ? (
            isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />
          ) : null}
        </div>
        <FileIcon name={node.name} isFolder={isFolder} isOpen={isOpen} />
        <span className="ml-1.5 truncate flex-1">{node.name}</span>
        <button 
          onClick={handleDelete}
          className="p-1 opacity-0 group-hover/node:opacity-100 text-[#8B949E] hover:text-red-500 transition-opacity"
        >
          <Trash size={12} />
        </button>
      </div>
      
      {isFolder && isOpen && node.children && (
        <div>
          {node.children.map(child => (
            <FileTreeNode key={child.id} node={child} level={level + 1} onFileClick={onFileClick} />
          ))}
        </div>
      )}
    </div>
  );
}

function FileIcon({ name, isFolder, isOpen }: { name: string, isFolder: boolean, isOpen: boolean }) {
  if (isFolder) {
    return <Folder size={14} className={isOpen ? "text-[#79C0FF]" : "text-[#8B949E]"} fill={isOpen ? "currentColor" : "none"} />;
  }
  
  if (name.endsWith('.ts') || name.endsWith('.tsx')) return <FileCode2 size={14} className="text-[#79C0FF]" />;
  if (name.endsWith('.js') || name.endsWith('.jsx')) return <FileCode2 size={14} className="text-[#FFA657]" />;
  if (name.endsWith('.json')) return <FileJson size={14} className="text-[#7EE787]" />;
  if (name.endsWith('.css')) return <FileCode2 size={14} className="text-[#79C0FF]" />;
  if (name.endsWith('.svg') || name.endsWith('.png')) return <Image size={14} className="text-[#D2A8FF]" />;
  
  return <File size={14} className="text-[#8B949E]" />;
}
