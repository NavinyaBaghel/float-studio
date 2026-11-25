import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { workspaceFs } from '../fs/workspaceFs';

export interface McpToolSchema {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
}

export interface McpServerRecord {
  id: string;
  name: string;
  transport: 'stdio' | 'sse';
  command?: string;
  args?: string[];
  url?: string;
  env?: Record<string, string>;
  enabled: boolean;
  status: 'connected' | 'disconnected' | 'error';
  error?: string;
  description?: string;
  tools: McpToolSchema[];
}

interface McpJsonFile {
  mcpServers: Record<
    string,
    {
      name?: string;
      command?: string;
      args?: string[];
      url?: string;
      env?: Record<string, string>;
      enabled?: boolean;
      description?: string;
    }
  >;
}

const DEFAULT_SERVERS: McpJsonFile = {
  mcpServers: {
    'notion-mcp': {
      name: 'Notion Workspace MCP',
      url: 'https://mcp.notion.com/v1',
      enabled: false,
      description: 'Search Notion docs, query databases, and sync specifications.',
    },
    'slack-mcp': {
      name: 'Slack Team Sync MCP',
      url: 'https://mcp.slack.com/events',
      enabled: false,
      description: 'Send agent completion notifications and read Slack threads.',
    },
    'github-mcp': {
      name: 'GitHub Repository MCP',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-github'],
      enabled: false,
      description: 'Manage GitHub issues, PRs, and repository files via MCP.',
    },
    'filesystem-mcp': {
      name: 'Workspace Filesystem MCP',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '.'],
      enabled: false,
      description: 'Standard MCP filesystem server scoped to the workspace.',
    },
  },
};

export class McpManager {
  private configs = new Map<string, McpServerRecord>();
  private clients = new Map<string, Client>();
  private initialized = false;

  private getConfigPath(): string {
    return path.join(workspaceFs.getRoot(), '.cursor', 'mcp.json');
  }

  async ensureLoaded(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    await this.loadFromDisk();
  }

  async loadFromDisk(): Promise<void> {
    const configPath = this.getConfigPath();
    let parsed: McpJsonFile = DEFAULT_SERVERS;

    if (fsSync.existsSync(configPath)) {
      try {
        const raw = await fs.readFile(configPath, 'utf-8');
        const json = JSON.parse(raw);
        if (json && typeof json.mcpServers === 'object') {
          parsed = json;
        }
      } catch {
        // Fallback to default if malformed
      }
    } else {
      // Seed .cursor/mcp.json lazily only if workspace is writable, otherwise keep in memory
      try {
        await fs.mkdir(path.dirname(configPath), { recursive: true });
        await fs.writeFile(configPath, JSON.stringify(DEFAULT_SERVERS, null, 2), 'utf-8');
      } catch {
        // Ignore if read-only
      }
    }

    this.configs.clear();
    for (const [id, entry] of Object.entries(parsed.mcpServers || {})) {
      const transport: 'stdio' | 'sse' = entry.url ? 'sse' : 'stdio';
      this.configs.set(id, {
        id,
        name: entry.name || id,
        transport,
        command: entry.command,
        args: entry.args || [],
        url: entry.url,
        env: entry.env,
        enabled: entry.enabled ?? false,
        status: 'disconnected',
        description: entry.description,
        tools: [],
      });
    }

    // Auto-connect any enabled servers
    for (const srv of this.configs.values()) {
      if (srv.enabled) {
        await this.connectServer(srv.id).catch(() => {});
      }
    }
  }

  private async saveToDisk(): Promise<void> {
    const out: McpJsonFile = { mcpServers: {} };
    for (const srv of this.configs.values()) {
      out.mcpServers[srv.id] = {
        name: srv.name,
        ...(srv.transport === 'sse'
          ? { url: srv.url }
          : { command: srv.command, args: srv.args || [] }),
        ...(srv.env ? { env: srv.env } : {}),
        enabled: srv.enabled,
        ...(srv.description ? { description: srv.description } : {}),
      };
    }

    const configPath = this.getConfigPath();
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    await fs.writeFile(configPath, JSON.stringify(out, null, 2), 'utf-8');
  }

  async listServers(): Promise<McpServerRecord[]> {
    await this.ensureLoaded();
    return Array.from(this.configs.values());
  }

  async addServer(input: {
    id?: string;
    name: string;
    endpoint: string;
    description?: string;
    connectNow?: boolean;
  }): Promise<McpServerRecord> {
    await this.ensureLoaded();
    const id =
      (input.id || input.name)
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, '-')
        .replace(/^-|-$/g, '') || `mcp-${Date.now()}`;

    const isSse = /^https?:\/\//i.test(input.endpoint.trim());
    let command: string | undefined;
    let args: string[] | undefined;
    let url: string | undefined;

    if (isSse) {
      url = input.endpoint.trim();
    } else {
      const parts = input.endpoint.trim().match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) || [];
      command = parts[0] || input.endpoint.trim();
      args = parts.slice(1).map((a) => a.replace(/^["']|["']$/g, ''));
    }

    const record: McpServerRecord = {
      id,
      name: input.name.trim(),
      transport: isSse ? 'sse' : 'stdio',
      command,
      args,
      url,
      enabled: input.connectNow ?? true,
      status: 'disconnected',
      description: input.description || 'Custom MCP server configured in .cursor/mcp.json',
      tools: [],
    };

    this.configs.set(id, record);
    await this.saveToDisk();

    if (record.enabled) {
      await this.connectServer(id);
    }

    return this.configs.get(id)!;
  }

  async removeServer(id: string): Promise<void> {
    await this.ensureLoaded();
    await this.disconnectServer(id);
    this.configs.delete(id);
    await this.saveToDisk();
  }

  async toggleServer(id: string): Promise<McpServerRecord> {
    await this.ensureLoaded();
    const srv = this.configs.get(id);
    if (!srv) throw new Error(`MCP server "${id}" not found`);

    if (srv.status === 'connected' || srv.enabled) {
      srv.enabled = false;
      await this.disconnectServer(id);
      await this.saveToDisk();
    } else {
      srv.enabled = true;
      await this.saveToDisk();
      await this.connectServer(id);
    }
    return this.configs.get(id)!;
  }

  async connectServer(id: string): Promise<McpServerRecord> {
    await this.ensureLoaded();
    const srv = this.configs.get(id);
    if (!srv) throw new Error(`MCP server "${id}" not found`);

    await this.disconnectServer(id);

    const client = new Client(
      { name: 'float-studio', version: '1.0.0' },
      { capabilities: {} }
    );

    try {
      if (srv.transport === 'sse') {
        if (!srv.url) throw new Error('Missing SSE endpoint URL');
        const transport = new SSEClientTransport(new URL(srv.url));
        await Promise.race([
          client.connect(transport),
          new Promise((_, rej) => setTimeout(() => rej(new Error('MCP SSE connection timeout (8s)')), 8000)),
        ]);
      } else {
        if (!srv.command) throw new Error('Missing stdio command');
        const transport = new StdioClientTransport({
          command: srv.command,
          args: srv.args || [],
          cwd: workspaceFs.getRoot(),
          env: { ...(process.env as Record<string, string>), ...(srv.env || {}) },
        });
        await Promise.race([
          client.connect(transport),
          new Promise((_, rej) => setTimeout(() => rej(new Error('MCP stdio handshake timeout (10s)')), 10000)),
        ]);
      }

      const toolsRes = await client.listTools();
      this.clients.set(id, client);
      srv.status = 'connected';
      srv.error = undefined;
      srv.tools = (toolsRes.tools || []).map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: (t.inputSchema as Record<string, any>) || { type: 'object', properties: {} },
      }));
    } catch (err: any) {
      srv.status = 'error';
      srv.error = err?.message || 'Connection failed';
      srv.tools = [];
      try {
        await client.close();
      } catch {
        // Ignore close error
      }
    }

    return srv;
  }

  async disconnectServer(id: string): Promise<void> {
    const client = this.clients.get(id);
    if (client) {
      try {
        await client.close();
      } catch {
        // Ignore
      }
      this.clients.delete(id);
    }
    const srv = this.configs.get(id);
    if (srv) {
      srv.status = 'disconnected';
      srv.tools = [];
    }
  }

  async getAvailableAgentTools(): Promise<
    Array<{
      namespacedName: string;
      serverId: string;
      toolName: string;
      description: string;
      inputSchema: Record<string, any>;
    }>
  > {
    await this.ensureLoaded();
    const out: Array<{
      namespacedName: string;
      serverId: string;
      toolName: string;
      description: string;
      inputSchema: Record<string, any>;
    }> = [];

    for (const srv of this.configs.values()) {
      if (srv.status !== 'connected') continue;
      for (const tool of srv.tools) {
        const cleanServer = srv.id.replace(/[^a-zA-Z0-9_]/g, '_');
        const cleanTool = tool.name.replace(/[^a-zA-Z0-9_]/g, '_');
        out.push({
          namespacedName: `mcp__${cleanServer}__${cleanTool}`,
          serverId: srv.id,
          toolName: tool.name,
          description: `[MCP:${srv.name}] ${tool.description || tool.name}`,
          inputSchema: tool.inputSchema || { type: 'object', properties: {} },
        });
      }
    }
    return out;
  }

  async callNamespacedTool(namespacedName: string, args: Record<string, any>): Promise<any> {
    const tools = await this.getAvailableAgentTools();
    const match = tools.find((t) => t.namespacedName === namespacedName);
    if (!match) {
      throw new Error(`MCP tool "${namespacedName}" is not currently connected.`);
    }
    const client = this.clients.get(match.serverId);
    if (!client) {
      throw new Error(`MCP server "${match.serverId}" client is disconnected.`);
    }
    return client.callTool({
      name: match.toolName,
      arguments: args || {},
    });
  }
}

export const mcpManager = new McpManager();
