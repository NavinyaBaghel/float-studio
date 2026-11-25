import React, { useState } from 'react';
import { useIDEStore } from '../../store';
import { ChangeSet, Change } from '../../types';
import { X, Check, XCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { FloatDiffView } from './FloatDiffView';
import { applyChangeSetItem } from '../../lib/floatBrain';

export function DiffReviewModal({ changeSet, onClose }: { changeSet: ChangeSet, onClose: () => void }) {
  const [selectedChangeIdx, setSelectedChangeIdx] = useState(0);
  const [localChanges, setLocalChanges] = useState<Change[]>(changeSet.changes);

  const selectedChange = localChanges[selectedChangeIdx];

  const handleAcceptAll = () => {
    const store = useIDEStore.getState();
    for (const change of localChanges) {
      if (change.status === 'pending' || change.status === 'approved') {
        applyChangeSetItem(change, true);
      }
    }
    store.updateAiMessageChangeSet(changeSet.id, { ...changeSet, status: 'applied', changes: localChanges.map(c => ({...c, status: 'applied'})) });
    onClose();
  };

  const handleRejectAll = () => {
    const store = useIDEStore.getState();
    store.updateAiMessageChangeSet(changeSet.id, { ...changeSet, status: 'rejected', changes: localChanges.map(c => ({...c, status: 'rejected'})) });
    onClose();
  };

  const toggleChangeStatus = (idx: number, status: 'approved' | 'rejected') => {
    const newChanges = [...localChanges];
    newChanges[idx] = { ...newChanges[idx], status };
    setLocalChanges(newChanges);
  };

  return (
    <div className="fixed inset-0 z-[100] flex justify-center items-center">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-5xl h-[80vh] bg-[#0D1117] rounded-xl shadow-2xl border border-[#30363D] flex flex-col overflow-hidden text-[#C9D1D9]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#30363D] shrink-0 bg-[#010409]">
          <div>
            <h2 className="text-lg font-semibold">Review Changes</h2>
            <p className="text-xs text-[#8B949E]">{localChanges.length} files changed</p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={handleRejectAll} className="px-3 py-1.5 text-sm bg-[#161B22] border border-[#30363D] hover:bg-gray-800 rounded-md transition-colors">
              Reject All
            </button>
            <button onClick={handleAcceptAll} className="px-3 py-1.5 text-sm bg-[#7C3AED] hover:bg-[#6D28D9] text-white rounded-md transition-colors">
              Accept All
            </button>
            <div className="w-px h-6 bg-[#30363D] mx-2" />
            <button onClick={onClose} className="p-1 text-[#8B949E] hover:text-[#C9D1D9] hover:bg-gray-800 rounded">
              <X size={18} />
            </button>
          </div>
        </div>
        
        <div className="flex flex-1 min-h-0">
          {/* Sidebar */}
          <div className="w-64 border-r border-[#30363D] bg-[#010409] flex flex-col overflow-y-auto">
            {localChanges.map((change, idx) => (
              <div 
                key={idx}
                onClick={() => setSelectedChangeIdx(idx)}
                className={cn(
                  "px-4 py-3 border-b border-[#30363D] cursor-pointer flex flex-col gap-2 transition-colors",
                  selectedChangeIdx === idx ? "bg-[#161B22] border-l-2 border-l-[#7C3AED]" : "hover:bg-gray-800 border-l-2 border-l-transparent"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium truncate" title={change.path}>{change.path.split('/').pop()}</span>
                  <span className={cn(
                    "text-[10px] font-bold uppercase px-1.5 py-0.5 rounded",
                    change.operation === 'create' ? "bg-[#7EE787]/20 text-[#7EE787]" :
                    change.operation === 'delete' ? "bg-red-500/20 text-red-500" :
                    "bg-[#FFA657]/20 text-[#FFA657]"
                  )}>
                    {change.operation}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={(e) => { e.stopPropagation(); toggleChangeStatus(idx, 'approved'); }}
                    className={cn("flex-1 py-1 text-xs rounded-md flex items-center justify-center gap-1", change.status === 'approved' ? "bg-[#7EE787]/20 text-[#7EE787]" : "bg-[#0D1117] border border-[#30363D] hover:bg-gray-800")}
                  >
                    <Check size={12} /> Accept
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); toggleChangeStatus(idx, 'rejected'); }}
                    className={cn("flex-1 py-1 text-xs rounded-md flex items-center justify-center gap-1", change.status === 'rejected' ? "bg-red-500/20 text-red-500" : "bg-[#0D1117] border border-[#30363D] hover:bg-gray-800")}
                  >
                    <XCircle size={12} /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
          
          {/* Diff View */}
          <div className="flex-1 bg-[#0D1117] flex flex-col">
            <div className="px-4 py-2 bg-[#161B22] border-b border-[#30363D] flex items-center gap-2 text-xs font-mono text-[#8B949E]">
              {selectedChange.path}
            </div>
            <div className="flex-1 relative">
               {selectedChange.operation === 'delete' ? (
                 <FloatDiffView
                   original={selectedChange.originalContent || ''}
                   modified=""
                 />
               ) : selectedChange.operation === 'create' ? (
                 <FloatDiffView
                   original=""
                   modified={selectedChange.proposedContent || ''}
                 />
               ) : (
                 <FloatDiffView
                   original={selectedChange.originalContent || ''}
                   modified={selectedChange.proposedContent || ''}
                 />
               )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
