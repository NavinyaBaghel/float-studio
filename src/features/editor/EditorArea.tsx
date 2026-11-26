import React from 'react';
import { useIDEStore } from '../../store';
import { EditorTabs } from './EditorTabs';
import { CodeEditor } from './CodeEditor';
import { flattenFileTree } from '../../lib/utils';
import { useExtensionsStore } from '../../store/extensionsStore';
import { FloatCubeLogo } from '../../components/FloatLogo';
import { FileText, Table } from 'lucide-react';

export function EditorArea() {
  const { openTabs, activeFileId, files } = useIDEStore();
  const { toggleMarkdownPreview, toggleCsvViewer } = useExtensionsStore();

  const flat = flattenFileTree(files);
  const activeNode = activeFileId ? flat.find((f) => f.id === activeFileId) : undefined;
  const activeName = activeNode?.path.split('/').pop() || '';
  const activePath = activeNode?.path || '';
  const activeContent = activeNode?.content || '';

  if (openTabs.length === 0) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#0D1117]">
        <div className="text-center text-[#8B949E] select-none flex flex-col items-center">
          <div className="mb-3">
            <FloatCubeLogo size={54} interactive />
          </div>
          <h2 className="text-lg font-medium text-[#C9D1D9]">Float Studio</h2>
          <p className="text-sm mt-1.5">Select a file from the explorer or press <kbd className="px-1.5 py-0.5 bg-[#161B22] rounded-md mx-1 text-xs font-mono">Ctrl + Shift + P</kbd></p>
        </div>
      </div>
    );
  }

  const isMarkdown = activeName.endsWith('.md') || activeName.endsWith('.mdc');
  const isCsv = activeName.endsWith('.csv') || activeName.endsWith('.tsv');

  return (
    <div className="h-full w-full flex flex-col bg-[#0D1117] min-w-0">
      <div className="flex items-center justify-between bg-[#010409] border-b border-[#30363D]">
        <div className="flex-1 min-w-0">
          <EditorTabs />
        </div>
        {(isMarkdown || isCsv) && (
          <div className="px-3 flex items-center gap-1.5 shrink-0">
            {isMarkdown && (
              <button
                onClick={toggleMarkdownPreview}
                className="flex items-center gap-1 px-2 py-1 rounded bg-blue-500/15 hover:bg-blue-500/25 text-blue-300 border border-blue-500/30 text-[11px] font-medium transition-colors"
              >
                <FileText size={12} /> Live Preview
              </button>
            )}
            {isCsv && (
              <button
                onClick={toggleCsvViewer}
                className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-medium transition-colors"
              >
                <Table size={12} /> Rainbow CSV View
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex-1 relative min-h-0">
        <CodeEditor 
          fileId={activeFileId!} 
          fileName={activeName}
          filePath={activePath}
          content={activeContent} 
        />
      </div>
    </div>
  );
}
