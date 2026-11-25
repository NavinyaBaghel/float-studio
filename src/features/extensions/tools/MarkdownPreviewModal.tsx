import React, { useState } from 'react';
import { X, FileText, List, BookOpen, Copy, Check } from 'lucide-react';
import { useExtensionsStore } from '../../../store/extensionsStore';
import { useIDEStore } from '../../../store';
import { flattenFileTree } from '../../../lib/utils';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

export function MarkdownPreviewModal() {
  const { activeMarkdownPreviewOpen, toggleMarkdownPreview } = useExtensionsStore();
  const { files, activeFileId } = useIDEStore();
  const [copied, setCopied] = useState(false);

  const flat = flattenFileTree(files);
  const activeFile = flat.find((f) => f.id === activeFileId);
  const markdownFiles = flat.filter((f) => f.path.endsWith('.md') || f.path.endsWith('.mdc'));

  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  if (!activeMarkdownPreviewOpen) return null;

  const effectivePath = selectedPath || (activeFile?.path.endsWith('.md') ? activeFile.path : markdownFiles[0]?.path || 'docs/CURSOR_GUIDE.md');
  const currentFile = flat.find((f) => f.path === effectivePath);
  const content = currentFile?.content || '# No Markdown content available.';

  // Extract headers for Table of Contents
  const headers = content
    .split('\n')
    .filter((line) => line.startsWith('#'))
    .map((line) => {
      const level = line.match(/^#+/)?.[0].length || 1;
      const title = line.replace(/^#+\s*/, '');
      return { level, title };
    });

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
      <div className="relative w-full max-w-5xl h-[85vh] bg-[#090D11] border border-[#30363D] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-[#C9D1D9]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] bg-[#010409]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-blue-500/20 text-blue-400 flex items-center justify-center">
              <FileText size={13} />
            </div>
            <span className="font-semibold text-sm text-white flex items-center gap-2">
              Markdown All in One — Live Preview
              <span className="text-[10px] text-blue-400 font-mono bg-blue-950/60 px-1.5 py-0.2 rounded border border-blue-800/40">
                Extension
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* File Switcher */}
            <select
              value={effectivePath}
              onChange={(e) => setSelectedPath(e.target.value)}
              className="bg-[#12171F] border border-[#30363D] rounded-md px-2.5 py-1 text-xs text-white outline-none"
            >
              {markdownFiles.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                </option>
              ))}
            </select>

            <button
              onClick={handleCopy}
              className="flex items-center gap-1 px-2.5 py-1 bg-white/5 hover:bg-white/10 rounded text-xs text-[#C9D1D9] transition-colors"
            >
              {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
              {copied ? 'Copied' : 'Copy'}
            </button>

            <button
              onClick={toggleMarkdownPreview}
              className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/5 rounded transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Content Body with TOC */}
        <div className="flex-1 flex overflow-hidden">
          {/* Table of Contents Rail */}
          <div className="w-64 border-r border-[#30363D] bg-[#010409] p-3 overflow-y-auto flex flex-col gap-1 shrink-0 text-xs">
            <div className="font-semibold text-[11px] uppercase tracking-wider text-[#8B949E] mb-2 flex items-center gap-1.5">
              <List size={13} />
              <span>Table of Contents</span>
            </div>
            {headers.length === 0 ? (
              <div className="text-[#8B949E] italic text-xs">No headers found.</div>
            ) : (
              headers.map((h, i) => (
                <div
                  key={i}
                  className="truncate text-[#8B949E] hover:text-white cursor-pointer py-0.5 transition-colors"
                  style={{ paddingLeft: `${(h.level - 1) * 12}px` }}
                >
                  {h.title}
                </div>
              ))
            )}
          </div>

          {/* Rendered Markdown Preview */}
          <div className="flex-1 overflow-y-auto p-8 bg-[#0D1117] text-[#C9D1D9]">
            <div className="max-w-3xl mx-auto prose prose-invert prose-purple prose-sm prose-table:border-collapse prose-th:border prose-th:border-[#30363D] prose-th:px-3 prose-th:py-2 prose-th:bg-[#161B22] prose-td:border prose-td:border-[#30363D] prose-td:px-3 prose-td:py-2">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
