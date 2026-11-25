import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Server,
  Plus,
  CheckCircle,
  AlertCircle,
  Trash2,
  Shield,
  Layers,
  Loader2,
  Power,
  RefreshCw,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface McpToolSchema {
  name: string;
  description?: string;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: 'stdio' | 'sse';
  command?: string;
  args?: string[];
  url?: string;
  enabled: boolean;
  status: 'connected' | 'disconnected' | 'error';
  error?: string;
  description?: string;
  tools: McpToolSchema[];
}

export function McpServerManagerModal({ onClose }: { onClose: () => void }) {
  const [servers, setServers] = useState<McpServerConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newServerName, setNewServerName] = useState('');
  const [newEndpoint, setNewEndpoint] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const fetchServers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/mcp/servers');
      if (res.ok) {
        const data = await res.json();
        setServers(Array.isArray(data.servers) ? data.servers : []);
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Failed to load MCP servers');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchServers();
  }, [fetchServers]);

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServerName.trim() || !newEndpoint.trim() || adding) return;
    setAdding(true);
    setErrorBanner(null);

    try {
      const res = await fetch('/api/mcp/servers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newServerName.trim(),
          endpoint: newEndpoint.trim(),
          connectNow: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add MCP server');
      await fetchServers();
      setNewServerName('');
      setNewEndpoint('');
      setShowAddForm(false);
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleToggle = async (id: string) => {
    setTogglingId(id);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/mcp/servers/${encodeURIComponent(id)}/toggle`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Toggle failed');
      await fetchServers();
    } catch (err: any) {
      setErrorBanner(err.message);
    } finally {
      setTogglingId(null);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await fetch(`/api/mcp/servers/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setServers((prev) => prev.filter((s) => s.id !== id));
    } catch (err: any) {
      setErrorBanner(err.message);
    }
  };

  const totalConnectedTools = servers
    .filter((s) => s.status === 'connected')
    .reduce((acc, s) => acc + (s.tools?.length || 0), 0);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-md">
      <div className="relative w-full max-w-3xl bg-[#0D1117] text-[#C9D1D9] border border-[#30363D] rounded-2xl shadow-2xl flex flex-col max-h-[85vh] overflow-hidden font-sans">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#30363D] bg-[#010409]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center">
              <Server size={15} />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Model Context Protocol (MCP) Servers</h2>
              <p className="text-xs text-[#8B949E]">
                Live SDK host persisted to <span className="font-mono text-[#C9D1D9]">.cursor/mcp.json</span> · {totalConnectedTools} active tools exposed to Agents
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={fetchServers}
              className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/10 rounded transition-colors"
              title="Refresh MCP Status"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-[#8B949E] hover:text-white hover:bg-white/10 rounded transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-4">
          {errorBanner && (
            <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-400">
              {errorBanner}
            </div>
          )}

          {/* Security Notice */}
          <div className="p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl flex items-start gap-2.5 text-xs">
            <Shield size={16} className="text-purple-400 shrink-0 mt-0.5" />
            <div className="text-[#C9D1D9]">
              <span className="font-semibold text-white">Real MCP Client Host:</span> Enabled servers spawn via{' '}
              <span className="font-mono text-purple-300">@modelcontextprotocol/sdk</span> (`StdioClientTransport` or `SSEClientTransport`), discover live tool schemas, and inject them directly into Composer’s tool loop.
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#8B949E]">
              Configured MCP Servers ({servers.length})
            </span>
            <button
              onClick={() => setShowAddForm(!showAddForm)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-medium transition-colors"
            >
              <Plus size={14} /> Add MCP Server
            </button>
          </div>

          {/* Add Custom MCP Form */}
          {showAddForm && (
            <form
              onSubmit={handleAddServer}
              className="p-4 bg-[#161B22] border border-[#30363D] rounded-xl flex flex-col gap-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-medium text-[#8B949E] mb-1 block">Server Name</label>
                  <input
                    type="text"
                    required
                    value={newServerName}
                    onChange={(e) => setNewServerName(e.target.value)}
                    placeholder="e.g., Memory MCP or Linear"
                    className="w-full bg-[#0D1117] border border-[#30363D] rounded-md px-3 py-1.5 text-xs text-white outline-none focus:border-purple-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-[#8B949E] mb-1 block">
                    Command (stdio) or SSE Endpoint URL
                  </label>
                  <input
                    type="text"
                    required
                    value={newEndpoint}
                    onChange={(e) => setNewEndpoint(e.target.value)}
                    placeholder="e.g., npx -y @modelcontextprotocol/server-memory"
                    className="w-full bg-[#0D1117] border border-[#30363D] rounded-md px-3 py-1.5 text-xs text-white outline-none focus:border-purple-500 font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="px-3 py-1 text-xs text-[#8B949E] hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="px-4 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-md text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                >
                  {adding && <Loader2 size={12} className="animate-spin" />}
                  Save & Connect
                </button>
              </div>
            </form>
          )}

          {/* Servers List */}
          {loading && servers.length === 0 ? (
            <div className="py-10 flex items-center justify-center text-xs text-[#8B949E] gap-2">
              <Loader2 size={16} className="animate-spin text-purple-400" /> Loading `.cursor/mcp.json`...
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {servers.map((srv) => {
                const endpointDisplay =
                  srv.transport === 'sse'
                    ? srv.url
                    : [srv.command, ...(srv.args || [])].filter(Boolean).join(' ');
                return (
                  <div
                    key={srv.id}
                    className="p-4 bg-[#161B22] border border-[#30363D] rounded-xl flex flex-col gap-2.5 hover:border-purple-500/40 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-lg bg-[#010409] border border-[#30363D] flex items-center justify-center shrink-0">
                          <Server size={16} className="text-purple-400" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm text-white">{srv.name}</span>
                            <span
                              className={cn(
                                'flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border font-mono',
                                srv.status === 'connected'
                                  ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                  : srv.status === 'error'
                                  ? 'bg-red-500/15 text-red-400 border-red-500/30'
                                  : 'bg-gray-800 text-[#8B949E] border-[#30363D]'
                              )}
                            >
                              {srv.status === 'connected' ? (
                                <CheckCircle size={10} />
                              ) : (
                                <AlertCircle size={10} />
                              )}
                              {srv.status} ({srv.transport})
                            </span>
                          </div>
                          {srv.description && (
                            <p className="text-xs text-[#8B949E] mt-0.5">{srv.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          onClick={() => handleToggle(srv.id)}
                          disabled={togglingId === srv.id}
                          className={cn(
                            'flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors',
                            srv.enabled || srv.status === 'connected'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-red-500/15 hover:text-red-300 hover:border-red-500/30'
                              : 'bg-white/5 text-[#C9D1D9] border-[#30363D] hover:bg-purple-600 hover:text-white hover:border-purple-500'
                          )}
                          title={srv.enabled ? 'Disconnect MCP server' : 'Connect MCP server'}
                        >
                          {togglingId === srv.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Power size={12} />
                          )}
                          {srv.status === 'connected' ? 'Disconnect' : 'Connect'}
                        </button>
                        <button
                          onClick={() => handleRemove(srv.id)}
                          className="p-1.5 text-[#8B949E] hover:text-red-400 hover:bg-white/5 rounded transition-colors"
                          title="Remove MCP Server"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {srv.error && (
                      <div className="text-[11px] font-mono text-red-400 bg-red-500/10 border border-red-500/20 rounded px-2.5 py-1">
                        {srv.error}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-[#30363D]/60 text-[11px] text-[#8B949E] font-mono">
                      <span className="truncate max-w-md">{endpointDisplay}</span>
                      <span className="flex items-center gap-1 text-purple-300 shrink-0">
                        <Layers size={12} /> {srv.tools?.length || 0} tools discovered
                      </span>
                    </div>

                    {srv.tools && srv.tools.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {srv.tools.map((t) => (
                          <span
                            key={t.name}
                            title={t.description || t.name}
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#010409] border border-[#30363D] text-purple-300"
                          >
                            {t.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
