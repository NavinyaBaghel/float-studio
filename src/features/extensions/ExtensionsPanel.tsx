import React, { useEffect, useState } from 'react';
import {
  Search,
  Check,
  Download,
  Trash2,
  Power,
  Star,
  ShieldCheck,
  Blocks,
  Filter,
  ExternalLink,
  PenTool,
  FileText,
  Table,
  Bookmark,
  GitBranch,
  GitPullRequest,
  Palette,
  FolderTree,
  Package,
  Pipette,
  MessageSquareText,
  Cpu,
} from 'lucide-react';
import { useExtensionsStore, ExtensionItem } from '../../store/extensionsStore';
import { cn } from '../../lib/utils';

interface CodeOssBuiltInExt {
  id: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  hasMain: boolean;
}

interface CodeOssStatus {
  cloned: boolean;
  version?: string;
  electronVersion?: string;
  subsystems: {
    electronWindowManagement: boolean;
    pieceTreeTextBuffer: boolean;
    accessibilityLayer: boolean;
    localizationNls: boolean;
    nodeExtensionHost: boolean;
    builtInExtensionsCount: number;
  };
  builtInExtensions: CodeOssBuiltInExt[];
}

export function ExtensionsPanel() {
  const {
    extensions,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    activeView,
    setActiveView,
    installExtension,
    uninstallExtension,
    toggleEnableExtension,
    toggleWhiteboard,
    toggleMarkdownPreview,
    toggleCsvViewer,
  } = useExtensionsStore();

  const [codeOss, setCodeOss] = useState<CodeOssStatus | null>(null);
  const [activatedIds, setActivatedIds] = useState<string[]>([]);
  const [extHostPid, setExtHostPid] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([
      fetch('/api/code-oss/status').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/code-oss/exthost').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([statusData, hostData]) => {
        if (statusData) setCodeOss(statusData);
        if (hostData) {
          setActivatedIds(hostData.activatedExtensions || []);
          setExtHostPid(hostData.pid || null);
        }
      })
      .catch(() => {});
  }, []);

  const handleActivateBuiltIn = async (extensionId: string) => {
    try {
      const res = await fetch('/api/code-oss/exthost/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ extensionId }),
      });
      if (res.ok) {
        const data = await res.json();
        setActivatedIds(data.activatedExtensions || []);
      }
    } catch {
      // Ignore activation error
    }
  };

  const categories = [
    'All',
    'Source Control',
    'Collaboration',
    'Frontend / CSS',
    'Productivity',
    'JavaScript / Node',
    'UI / Styling',
    'Readability',
    'Navigation',
    'Documentation',
    'Data',
    'Diagramming',
  ];

  const filtered = extensions.filter((ext) => {
    const matchesSearch =
      ext.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ext.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ext.publisher.toLowerCase().includes(searchQuery.toLowerCase()) ||
      ext.keyBenefit.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesCategory =
      selectedCategory === 'All' || ext.category === selectedCategory;

    const matchesView =
      activeView === 'installed' ? ext.isInstalled : true;

    return matchesSearch && matchesCategory && matchesView;
  });

  const installedCount = extensions.filter((e) => e.isInstalled).length;

  const renderIcon = (iconName: string) => {
    switch (iconName) {
      case 'GitBranch':
        return <GitBranch size={16} className="text-orange-400" />;
      case 'GitPullRequest':
        return <GitPullRequest size={16} className="text-emerald-400" />;
      case 'Palette':
        return <Palette size={16} className="text-cyan-400" />;
      case 'FolderTree':
        return <FolderTree size={16} className="text-yellow-400" />;
      case 'Package':
        return <Package size={16} className="text-red-400" />;
      case 'Pipette':
        return <Pipette size={16} className="text-pink-400" />;
      case 'MessageSquareText':
        return <MessageSquareText size={16} className="text-blue-400" />;
      case 'Bookmark':
        return <Bookmark size={16} className="text-purple-400" />;
      case 'FileText':
        return <FileText size={16} className="text-blue-400" />;
      case 'Table':
        return <Table size={16} className="text-green-400" />;
      case 'PenTool':
        return <PenTool size={16} className="text-purple-400" />;
      default:
        return <Blocks size={16} className="text-purple-400" />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#010409] text-[#C9D1D9] font-sans select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#30363D] text-xs font-semibold text-[#8B949E] uppercase tracking-wider">
        <div className="flex items-center gap-1.5 text-white">
          <Blocks size={14} className="text-purple-400" />
          <span>Extensions: Marketplace</span>
        </div>
        <span
          className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-800/40 text-purple-300"
          title="Extensions sourced via Open VSX & Verified Anysphere registry"
        >
          Open VSX
        </span>
      </div>

      {/* Search Input Bar */}
      <div className="p-3 border-b border-[#30363D]/60 flex flex-col gap-2">
        <div className="flex items-center gap-2 bg-[#0D1117] border border-[#30363D] focus-within:border-purple-500 rounded-lg px-2.5 py-1.5 transition-colors">
          <Search size={14} className="text-[#8B949E]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search extensions in Marketplace (Ctrl+Shift+X)..."
            className="flex-1 bg-transparent text-xs text-white placeholder:text-[#8B949E] outline-none"
          />
        </div>

        {/* View Toggle Tabs */}
        <div className="flex items-center justify-between pt-1 text-xs gap-1">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              onClick={() => setActiveView('installed')}
              className={cn(
                'px-2 py-1 rounded-md text-[10px] font-medium transition-colors',
                activeView === 'installed'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30'
                  : 'text-[#8B949E] hover:text-white'
              )}
            >
              Installed ({installedCount})
            </button>
            <button
              onClick={() => setActiveView('recommended')}
              className={cn(
                'px-2 py-1 rounded-md text-[10px] font-medium transition-colors',
                activeView === 'recommended'
                  ? 'bg-purple-600/20 text-purple-300 border border-purple-500/30'
                  : 'text-[#8B949E] hover:text-white'
              )}
            >
              Featured ({extensions.length})
            </button>
            <button
              onClick={() => setActiveView('code-oss')}
              className={cn(
                'px-2 py-1 rounded-md text-[10px] font-medium transition-colors',
                activeView === 'code-oss'
                  ? 'bg-blue-600/20 text-blue-300 border border-blue-500/30'
                  : 'text-[#8B949E] hover:text-white'
              )}
            >
              Code-OSS ({codeOss?.subsystems.builtInExtensionsCount || 0})
            </button>
          </div>

          {activeView !== 'code-oss' && (
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-[#161B22] border border-[#30363D] rounded px-1.5 py-0.5 text-[10px] text-[#8B949E] outline-none"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Extension Cards List */}
      <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-2">
        {activeView === 'code-oss' ? (
          <div className="flex flex-col gap-2">
            <div className="p-2.5 rounded-xl bg-[#0D1117] border border-blue-500/30 text-[11px] flex flex-col gap-1.5">
              <div className="flex items-center justify-between font-semibold text-white">
                <span className="flex items-center gap-1.5">
                  <Cpu size={13} className="text-blue-400" />
                  Code - OSS v{codeOss?.version || 'unknown'}
                </span>
                <span className="text-[10px] font-mono text-emerald-400">
                  ExtHost PID: {extHostPid || 'active'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px] text-[#8B949E] font-mono">
                <span>PieceTree: {codeOss?.subsystems.pieceTreeTextBuffer ? '✓' : '✗'}</span>
                <span>Electron Main: {codeOss?.subsystems.electronWindowManagement ? '✓' : '✗'}</span>
                <span>Node ExtHost: {codeOss?.subsystems.nodeExtensionHost ? '✓' : '✗'}</span>
                <span>NLS / A11y: {codeOss?.subsystems.localizationNls && codeOss?.subsystems.accessibilityLayer ? '✓' : '✗'}</span>
              </div>
            </div>

            {(codeOss?.builtInExtensions || [])
              .filter(
                (b) =>
                  !searchQuery ||
                  b.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  b.id.toLowerCase().includes(searchQuery.toLowerCase())
              )
              .map((b) => {
                const isActive = activatedIds.includes(b.id);
                return (
                  <div
                    key={b.id}
                    className="p-2.5 bg-[#0D1117] border border-[#30363D] rounded-xl flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{b.displayName}</div>
                      <div className="text-[10px] font-mono text-[#8B949E] truncate">
                        {b.id} · v{b.version}
                      </div>
                    </div>
                    <button
                      onClick={() => handleActivateBuiltIn(b.id)}
                      className={cn(
                        'px-2 py-1 rounded text-[10px] font-mono shrink-0 transition-colors',
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-white/5 hover:bg-purple-600 text-[#C9D1D9] hover:text-white'
                      )}
                    >
                      {isActive ? 'Active' : 'Activate'}
                    </button>
                  </div>
                );
              })}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-xs text-[#8B949E] italic py-8 text-center">
            No matching extensions found.
          </div>
        ) : (
          filtered.map((ext) => (
            <div
              key={ext.id}
              className="p-3 bg-[#0D1117] border border-[#30363D] hover:border-purple-500/40 rounded-xl flex flex-col gap-2 transition-all group"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-[#161B22] border border-[#30363D] flex items-center justify-center shrink-0 mt-0.5">
                    {renderIcon(ext.icon)}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-xs text-white group-hover:text-purple-300 transition-colors">
                        {ext.displayName}
                      </span>
                      {ext.verifiedPublisher && (
                        <span title="Verified Publisher & Malware Scanned" className="inline-flex items-center">
                          <ShieldCheck size={12} className="text-blue-400 shrink-0" />
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#8B949E] font-mono mt-0.5">
                      {ext.publisher} · v{ext.version}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  {ext.isInstalled ? (
                    <button
                      onClick={() => uninstallExtension(ext.id)}
                      className="p-1 text-[#8B949E] hover:text-red-400 hover:bg-white/5 rounded transition-colors"
                      title="Uninstall extension"
                    >
                      <Trash2 size={13} />
                    </button>
                  ) : (
                    <button
                      onClick={() => installExtension(ext.id)}
                      className="flex items-center gap-1 px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded text-xs font-medium transition-colors"
                    >
                      <Download size={11} />
                      Install
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-[#A1A1AA] leading-relaxed line-clamp-2">
                {ext.description}
              </p>

              {/* Key Benefit Highlight */}
              <div className="p-1.5 rounded bg-purple-950/30 border border-purple-800/30 text-[10px] text-purple-200">
                <span className="font-semibold text-purple-400">Benefit:</span> {ext.keyBenefit}
              </div>

              {/* Footer Controls & Interactive Tool Launchers */}
              <div className="flex items-center justify-between pt-1 border-t border-[#30363D]/40 text-[10px] text-[#8B949E]">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1">
                    <Star size={10} className="text-yellow-400 fill-yellow-400" />
                    {ext.rating}
                  </span>
                  <span>{ext.downloads} downloads</span>
                  <span className="px-1.5 py-0.2 rounded bg-white/5 font-mono">{ext.category}</span>
                </div>

                {ext.isInstalled && (
                  <div className="flex items-center gap-2">
                    {/* Launch Special Interactive Tools for Featured Extensions */}
                    {ext.id === 'tldraw-org.tldraw-vscode' && (
                      <button
                        onClick={toggleWhiteboard}
                        className="px-2 py-0.5 rounded bg-purple-600 text-white font-medium hover:bg-purple-500 transition-colors flex items-center gap-1"
                      >
                        <PenTool size={10} /> Open Whiteboard
                      </button>
                    )}

                    {ext.id === 'yzhang.markdown-all-in-one' && (
                      <button
                        onClick={toggleMarkdownPreview}
                        className="px-2 py-0.5 rounded bg-blue-600 text-white font-medium hover:bg-blue-500 transition-colors flex items-center gap-1"
                      >
                        <FileText size={10} /> Live Preview
                      </button>
                    )}

                    {ext.id === 'mechatroner.rainbow-csv' && (
                      <button
                        onClick={toggleCsvViewer}
                        className="px-2 py-0.5 rounded bg-emerald-600 text-white font-medium hover:bg-emerald-500 transition-colors flex items-center gap-1"
                      >
                        <Table size={10} /> Table View
                      </button>
                    )}

                    <button
                      onClick={() => toggleEnableExtension(ext.id)}
                      className={cn(
                        'px-2 py-0.5 rounded text-[10px] font-medium transition-colors',
                        ext.isEnabled
                          ? 'bg-white/5 text-[#C9D1D9] hover:bg-white/10'
                          : 'bg-red-500/10 text-red-400'
                      )}
                    >
                      {ext.isEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
