import { GoogleGenAI } from '@google/genai';
import { v4 as uuidv4 } from 'uuid';
import { workspaceFs, WorkspaceFS } from '../fs/workspaceFs';
import { codebaseIndexer, VirtualFile } from '../indexing/codebaseIndex';
import { webSearchService } from '../context/webSearchService';
import { runCommandCaptured } from '../terminal/terminalService';
import { mcpManager } from '../mcp/mcpManager';

interface ToolDef {
  name: string;
  description: string;
  parameters: Record<string, any>;
}

const pendingApprovals = new Map<string, (approved: boolean) => void>();

export function resolveCommandApproval(approvalId: string, approved: boolean): boolean {
  const resolver = pendingApprovals.get(approvalId);
  if (!resolver) return false;
  pendingApprovals.delete(approvalId);
  resolver(approved);
  return true;
}

function waitForApproval(approvalId: string, timeoutMs = 60000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingApprovals.delete(approvalId);
      resolve(false);
    }, timeoutMs);

    pendingApprovals.set(approvalId, (approved: boolean) => {
      clearTimeout(timer);
      resolve(approved);
    });
  });
}

function flattenDiskNodes(nodes: any[]): VirtualFile[] {
  const out: VirtualFile[] = [];
  for (const n of nodes) {
    out.push({ path: n.path, type: n.type, content: n.content });
    if (n.children) out.push(...flattenDiskNodes(n.children));
  }
  return out;
}

export interface HeadlessAgentOptions {
  provider: 'google' | 'openai' | 'anthropic' | 'xai';
  model: string;
  prompt: string;
  virtualFiles?: VirtualFile[];
  cwd?: string;
  autoRunCommands?: boolean;
  signal?: AbortSignal;
  onEvent?: (ev: { type: string; message?: string }) => void;
  onApprovalRequired?: (payload: { approvalId: string; command: string }) => void;
}

export async function runHeadlessAgentLoop(
  options: HeadlessAgentOptions
): Promise<{ text: string; changeSet?: any }> {
  const {
    provider,
    model,
    prompt,
    virtualFiles = [],
    cwd,
    autoRunCommands = false,
    signal,
    onEvent,
    onApprovalRequired,
  } = options;

  const targetFs = cwd ? new WorkspaceFS(cwd, { watch: false }) : workspaceFs;
  const emitEvent = (ev: { type: string; message?: string }) => onEvent?.(ev);

  emitEvent({ type: 'task_started', message: `Agent started (${provider}: ${model})...` });
  emitEvent({ type: 'planning', message: 'Analyzing workspace and context...' });

  const fileMap = new Map<string, VirtualFile>();
  for (const f of virtualFiles) {
    if (f?.path) fileMap.set(f.path, f);
  }
  if (fileMap.size === 0) {
    try {
      const diskTree = await targetFs.buildFileTree(true);
      for (const f of flattenDiskNodes(diskTree)) {
        fileMap.set(f.path, f);
      }
    } catch {
      // Ignore if disk unavailable
    }
  }

  const mcpTools = await mcpManager.getAvailableAgentTools().catch(() => []);

  const baseTools: ToolDef[] = [
    {
      name: 'list_files',
      description: 'Lists all files and folders in the workspace.',
      parameters: { type: 'object', properties: {} },
    },
    {
      name: 'read_file',
      description: 'Reads the full text content of a workspace file.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative file path, e.g., src/App.tsx' },
        },
        required: ['path'],
      },
    },
    {
      name: 'search_codebase',
      description: 'Performs hybrid semantic & keyword search across codebase files.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search query or symbol/concept description' },
        },
        required: ['query'],
      },
    },
    {
      name: 'web_search',
      description: 'Searches the live web or fetches a URL for up-to-date documentation and APIs.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Search keywords or https:// URL to fetch' },
        },
        required: ['query'],
      },
    },
    {
      name: 'run_terminal_command',
      description:
        'Executes a shell command inside the workspace root (e.g., npx tsc --noEmit, npm test, git status). Requires user approval unless auto-run is enabled.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'The shell command to run' },
        },
        required: ['command'],
      },
    },
    {
      name: 'propose_changes',
      description:
        'Submits the final multi-file change set for the user to review and apply. Provide full complete file contents in proposedContent.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Summary of changes proposed' },
          changes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                path: { type: 'string', description: 'Relative file path' },
                operation: { type: 'string', enum: ['create', 'modify', 'delete'] },
                proposedContent: { type: 'string', description: 'Full new file content' },
              },
              required: ['path', 'operation'],
            },
          },
        },
        required: ['description', 'changes'],
      },
    },
  ];

  const allTools: ToolDef[] = [
    ...baseTools,
    ...mcpTools.map((t) => ({
      name: t.namespacedName,
      description: t.description,
      parameters: t.inputSchema || { type: 'object', properties: {} },
    })),
  ];

  const systemInstruction = `You are Cursor Agent inside Float Studio, a full-stack autonomous AI coding assistant.
Use your tools to inspect the codebase, search semantically, search the web if needed, invoke connected MCP tools, or run verification commands.
When editing or creating files, ALWAYS read existing files first, then submit complete file contents via propose_changes (no placeholders or partial diffs).`;

  let changeSet: any = null;

  const executeTool = async (name: string, args: Record<string, any>) => {
    if (name === 'list_files') {
      emitEvent({ type: 'searching', message: 'Listing workspace files...' });
      return { files: Array.from(fileMap.values()).map((f) => f.path) };
    }

    if (name === 'read_file') {
      const targetPath = String(args.path || '').replace(/^\/+/, '');
      emitEvent({ type: 'reading_file', message: `Reading ${targetPath}...` });
      if (targetPath.includes('..')) {
        return { error: 'Path traversal is not allowed.' };
      }
      const vf = fileMap.get(targetPath);
      if (vf && vf.type === 'file' && typeof vf.content === 'string') {
        return { content: vf.content };
      }
      try {
        const disk = await targetFs.readFile(targetPath);
        return { content: disk.content };
      } catch (err: any) {
        return { error: err?.message || 'File not found' };
      }
    }

    if (name === 'search_codebase') {
      const query = String(args.query || '');
      emitEvent({ type: 'searching', message: `Searching codebase: "${query}"...` });
      const { results, mode } = await codebaseIndexer.searchSemantic(Array.from(fileMap.values()), query, 6);
      return {
        mode,
        results: results.map((r) => ({
          filePath: r.filePath,
          startLine: r.startLine,
          endLine: r.endLine,
          score: r.score,
          snippet: r.content.slice(0, 800),
        })),
      };
    }

    if (name === 'web_search') {
      const query = String(args.query || '');
      emitEvent({ type: 'searching', message: `Searching web: "${query}"...` });
      return webSearchService.search(query, 5);
    }

    if (name === 'run_terminal_command') {
      const command = String(args.command || '').trim();
      if (!command) return { error: 'Command cannot be empty' };

      if (!autoRunCommands) {
        const approvalId = uuidv4();
        onApprovalRequired?.({ approvalId, command });
        emitEvent({ type: 'validation_started', message: `Waiting approval for: ${command}` });
        const approved = await waitForApproval(approvalId, 60000);
        if (!approved) {
          return { error: 'Command execution denied or timed out waiting for user approval.' };
        }
      }

      emitEvent({ type: 'applying', message: `Running: ${command}` });
      return runCommandCaptured(command, cwd);
    }

    if (name === 'propose_changes') {
      emitEvent({ type: 'review_ready', message: 'Proposed changes ready for review.' });
      const changes = Array.isArray(args.changes) ? args.changes : [];
      changeSet = {
        id: uuidv4(),
        description: String(args.description || 'Proposed code changes'),
        status: 'pending',
        changes: await Promise.all(
          changes.map(async (c: any) => {
            const p = String(c.path || '').replace(/^\/+/, '');
            let orig = fileMap.get(p)?.content;
            if (orig === undefined) {
              try {
                orig = (await targetFs.readFile(p)).content;
              } catch {
                orig = undefined;
              }
            }
            return {
              path: p,
              operation: c.operation || 'modify',
              originalContent: orig,
              proposedContent: c.proposedContent,
              status: 'pending',
            };
          })
        ),
      };
      return { status: 'Changes proposed to user.' };
    }

    if (name.startsWith('mcp__')) {
      emitEvent({ type: 'searching', message: `Calling MCP tool ${name}...` });
      try {
        return await mcpManager.callNamespacedTool(name, args);
      } catch (err: any) {
        return { error: err?.message || 'MCP tool invocation failed' };
      }
    }

    return { error: `Unknown tool: ${name}` };
  };

  let finalText = '';
  const MAX_ITERATIONS = 10;
  const isAborted = () => Boolean(signal?.aborted);

  try {
    if (provider === 'google') {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        throw new Error('GEMINI_API_KEY is not configured. Add it in Settings -> API Keys (BYOK).');
      }
      const resolvedGoogleModel = model === 'auto' || model === 'composer' ? 'gemini-3.5-flash' : model;
      const ai = new GoogleGenAI({ apiKey });
      const geminiTools = [
        {
          functionDeclarations: allTools.map((t) => ({
            name: t.name,
            description: t.description,
            parametersJsonSchema: t.parameters,
          })),
        },
      ];

      const contents: any[] = [{ role: 'user', parts: [{ text: prompt }] }];

      for (let i = 0; i < MAX_ITERATIONS && !isAborted(); i++) {
        const response = await ai.models.generateContent({
          model: resolvedGoogleModel,
          contents,
          config: {
            systemInstruction,
            tools: geminiTools as any,
          },
        });

        const calls = response.functionCalls || [];
        if (response.text) {
          finalText = response.text;
          emitEvent({ type: 'generating', message: 'Synthesizing response...' });
        }

        const candidateContent = response.candidates?.[0]?.content;
        if (candidateContent) contents.push(candidateContent);

        if (calls.length === 0) break;

        const fnParts: any[] = [];
        for (const call of calls) {
          const result = await executeTool(call.name!, (call.args as Record<string, any>) || {});
          fnParts.push({
            functionResponse: {
              name: call.name,
              response: result,
            },
          });
        }
        contents.push({ role: 'user', parts: fnParts });
        if (changeSet) break;
      }
    } else if (provider === 'openai' || provider === 'xai') {
      const isXai = provider === 'xai';
      const apiKey = isXai ? process.env.XAI_API_KEY : process.env.OPENAI_API_KEY;
      if (!apiKey) {
        throw new Error(`${isXai ? 'XAI_API_KEY' : 'OPENAI_API_KEY'} is not configured.`);
      }
      const endpoint = isXai
        ? 'https://api.x.ai/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';
      const resolvedModel = isXai
        ? 'grok-2-latest'
        : model === 'gpt-6-astra'
        ? 'gpt-4o'
        : model;

      const openAiTools = allTools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }));

      const messages: any[] = [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: prompt },
      ];

      for (let i = 0; i < MAX_ITERATIONS && !isAborted(); i++) {
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: resolvedModel,
            messages,
            tools: openAiTools,
          }),
        });
        if (!r.ok) throw new Error(`${provider} API error: ${await r.text()}`);
        const data: any = await r.json();
        const msg = data.choices?.[0]?.message;
        if (!msg) break;

        messages.push(msg);
        if (msg.content) {
          finalText = msg.content;
          emitEvent({ type: 'generating', message: 'Synthesizing response...' });
        }

        const toolCalls = msg.tool_calls || [];
        if (toolCalls.length === 0) break;

        for (const tc of toolCalls) {
          let parsedArgs = {};
          try {
            parsedArgs = JSON.parse(tc.function?.arguments || '{}');
          } catch {
            parsedArgs = {};
          }
          const result = await executeTool(tc.function?.name, parsedArgs);
          messages.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: JSON.stringify(result),
          });
        }
        if (changeSet) break;
      }
    } else if (provider === 'anthropic') {
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        throw new Error('ANTHROPIC_API_KEY is not configured.');
      }
      const resolvedModel = model.includes('3.7')
        ? 'claude-3-7-sonnet-20250219'
        : 'claude-3-5-sonnet-20241022';

      const anthropicTools = allTools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }));

      const messages: any[] = [{ role: 'user', content: prompt }];

      for (let i = 0; i < MAX_ITERATIONS && !isAborted(); i++) {
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: resolvedModel,
            max_tokens: 4096,
            system: systemInstruction,
            tools: anthropicTools,
            messages,
          }),
        });
        if (!r.ok) throw new Error(`Anthropic API error: ${await r.text()}`);
        const data: any = await r.json();
        const blocks: any[] = data.content || [];
        messages.push({ role: 'assistant', content: blocks });

        const textBlocks = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        if (textBlocks) {
          finalText = textBlocks;
          emitEvent({ type: 'generating', message: 'Synthesizing response...' });
        }

        const toolUses = blocks.filter((b) => b.type === 'tool_use');
        if (toolUses.length === 0) break;

        const toolResults: any[] = [];
        for (const tu of toolUses) {
          const result = await executeTool(tu.name, tu.input || {});
          toolResults.push({
            type: 'tool_result',
            tool_use_id: tu.id,
            content: JSON.stringify(result),
          });
        }
        messages.push({ role: 'user', content: toolResults });
        if (changeSet) break;
      }
    }

    return {
      changeSet: changeSet || undefined,
      text: finalText || (changeSet ? changeSet.description : 'Task completed.'),
    };
  } catch (err: any) {
    console.error('Unified agent loop error:', err);
    emitEvent({ type: 'failed', message: err?.message || 'Agent execution error' });
    throw err;
  }
}

export async function runUnifiedAgentLoop(options: {
  req: any;
  res: any;
  provider: 'google' | 'openai' | 'anthropic' | 'xai';
  model: string;
  prompt: string;
  virtualFiles: VirtualFile[];
  autoRunCommands?: boolean;
}) {
  const { req, res, provider, model, prompt, virtualFiles, autoRunCommands = false } = options;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });

  const sendEvent = (type: string, data: any) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify({ type, data })}\n\n`);
    }
  };

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const result = await runHeadlessAgentLoop({
      provider,
      model,
      prompt,
      virtualFiles,
      autoRunCommands,
      signal: controller.signal,
      onEvent: (ev) => sendEvent('event', ev),
      onApprovalRequired: (payload) => sendEvent('approval_required', payload),
    });

    sendEvent('result', result);
  } catch (err: any) {
    sendEvent('result', { text: `Error: ${err?.message || 'Agent failed'}` });
  }

  if (!res.writableEnded) {
    res.end();
  }
}
