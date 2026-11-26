import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { setupAgentOrchestratorRoutes } from './src/server/agentOrchestrator';
import { FLOAT_MODEL_ID, ModelRouter } from './src/server/providers/router';
import { resolveGeminiApiKey } from './src/server/providers/gemini';
import { GoogleGenAI } from '@google/genai';
import { evalEngine } from './src/server/evalEngine';
import { completionEngine } from './src/server/completionEngine';
import { inlineEditEngine } from './src/server/inlineEditEngine';
import { codebaseIndexer } from './src/server/indexing/codebaseIndex';
import { workspaceFs } from './src/server/fs/workspaceFs';
import { attachWebSocketServices } from './src/server/terminal/terminalService';
import { gitService } from './src/server/git/gitService';
import { bugBotService } from './src/server/git/bugBotService';
import { mcpManager } from './src/server/mcp/mcpManager';
import { webSearchService } from './src/server/context/webSearchService';
import { resolveCommandApproval } from './src/server/agent/unifiedAgentLoop';
import { codeOssService } from './src/server/codeOss/codeOssService';
import { nodeExtensionHost } from './src/server/extHost/extensionHost';
import { githubPrService } from './src/server/git/githubPrService';
import { tsLspService } from './src/server/lsp/tsLspService';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  const modelRouter = new ModelRouter();

  const extractGeminiKey = (req: express.Request): string | undefined => {
    const hdr = req.headers['x-api-key-gemini'] || req.headers['x-api-key'];
    const str = Array.isArray(hdr) ? hdr[0] : hdr;
    return resolveGeminiApiKey(str);
  };

  setupAgentOrchestratorRoutes(app, extractGeminiKey);

  // ==================== Workspace Filesystem Routes ====================
  app.get('/api/workspace/tree', async (req, res) => {
    try {
      const includeContent = req.query.content !== 'false';
      const files = await workspaceFs.buildFileTree(includeContent);
      res.json({
        root: workspaceFs.getRoot(),
        projectName: workspaceFs.getProjectName(),
        files,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to read workspace tree' });
    }
  });

  app.post('/api/workspace/open', async (req, res) => {
    try {
      const targetPath = req.body?.path;
      if (!targetPath || typeof targetPath !== 'string') {
        res.status(400).json({ error: 'Missing directory path' });
        return;
      }
      const root = await workspaceFs.setRoot(targetPath);
      await mcpManager.loadFromDisk();
      res.json({ root, projectName: workspaceFs.getProjectName() });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to open directory' });
    }
  });

  app.get('/api/workspace/file', async (req, res) => {
    try {
      const filePath = String(req.query.path || '');
      const result = await workspaceFs.readFile(filePath);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to read file' });
    }
  });

  app.post('/api/workspace/file', async (req, res) => {
    try {
      const { path: filePath, content } = req.body || {};
      const result = await workspaceFs.writeFile(String(filePath || ''), String(content ?? ''));
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to write file' });
    }
  });

  app.post('/api/workspace/create', async (req, res) => {
    try {
      const { path: entryPath, type = 'file', content = '' } = req.body || {};
      const result = await workspaceFs.createEntry(
        String(entryPath || ''),
        type === 'folder' ? 'folder' : 'file',
        String(content ?? '')
      );
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to create entry' });
    }
  });

  app.delete('/api/workspace/entry', async (req, res) => {
    try {
      const entryPath = String(req.body?.path || req.query.path || '');
      const result = await workspaceFs.deleteEntry(entryPath);
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to delete entry' });
    }
  });

  app.post('/api/workspace/rename', async (req, res) => {
    try {
      const { oldPath, newPath } = req.body || {};
      const result = await workspaceFs.renameEntry(String(oldPath || ''), String(newPath || ''));
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to rename entry' });
    }
  });

  // ==================== Git & BugBot Routes ====================
  app.get('/api/git/status', async (_req, res) => {
    res.json(await gitService.getStatus());
  });

  app.get('/api/git/diff', async (req, res) => {
    const file = req.query.path ? String(req.query.path) : undefined;
    const staged = req.query.staged === 'true';
    const diff = await gitService.getDiff(file, staged);
    res.json({ diff });
  });

  app.post('/api/git/stage', async (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths) ? req.body.paths : [];
      await gitService.stageFiles(paths);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to stage files' });
    }
  });

  app.post('/api/git/unstage', async (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths) ? req.body.paths : [];
      await gitService.unstageFiles(paths);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to unstage files' });
    }
  });

  app.post('/api/git/commit', async (req, res) => {
    try {
      const result = await gitService.commit(String(req.body?.message || ''));
      res.json(result);
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to commit changes' });
    }
  });

  app.get('/api/git/blame', async (req, res) => {
    const filePath = String(req.query.path || '');
    const blame = await gitService.getBlame(filePath);
    res.json({ blame });
  });

  app.get('/api/git/log', async (req, res) => {
    const limit = Number(req.query.limit || 15);
    const commits = await gitService.getLog(limit);
    res.json({ commits });
  });

  app.post('/api/git/bugbot-scan', async (req, res) => {
    try {
      const apiKey = extractGeminiKey(req);
      const { targetFiles } = req.body || {};
      const result = await bugBotService.scanWorkspace({ model: FLOAT_MODEL_ID, targetFiles, apiKey });
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'BugBot scan failed' });
    }
  });

  // ==================== TypeScript LSP Routes ====================
  app.post('/api/lsp/diagnostics', async (req, res) => {
    try {
      const { path: relPath, content } = req.body || {};
      if (!relPath) {
        res.status(400).json({ error: 'path is required' });
        return;
      }
      const diagnostics = await tsLspService.getDiagnostics(String(relPath), content);
      res.json({ diagnostics });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'LSP diagnostics failed', diagnostics: [] });
    }
  });

  app.post('/api/lsp/hover', async (req, res) => {
    try {
      const { path: relPath, line, column, content } = req.body || {};
      if (!relPath || !line) {
        res.status(400).json({ error: 'path and line are required' });
        return;
      }
      const info = await tsLspService.getQuickInfo(String(relPath), Number(line), Number(column || 1), content);
      res.json({ info });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'LSP hover failed', info: null });
    }
  });

  app.post('/api/lsp/definition', async (req, res) => {
    try {
      const { path: relPath, line, column, content } = req.body || {};
      if (!relPath || !line) {
        res.status(400).json({ error: 'path and line are required' });
        return;
      }
      const definition = await tsLspService.getDefinition(String(relPath), Number(line), Number(column || 1), content);
      res.json({ definition });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'LSP definition lookup failed', definition: null });
    }
  });

  // ==================== GitHub Pull Request Routes ====================
  app.get('/api/github/pulls', async (req, res) => {
    try {
      const token = (req.headers['x-github-token'] as string | undefined) || undefined;
      const result = await githubPrService.listPullRequests(token);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to list pull requests' });
    }
  });

  app.get('/api/github/pulls/:number/files', async (req, res) => {
    try {
      const prNumber = Number(req.params.number);
      if (!Number.isFinite(prNumber)) {
        res.status(400).json({ error: 'Invalid PR number' });
        return;
      }
      const token = (req.headers['x-github-token'] as string | undefined) || undefined;
      const files = await githubPrService.getPullRequestFiles(prNumber, token);
      res.json({ files });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to load PR files' });
    }
  });

  app.post('/api/github/pulls/:number/review', async (req, res) => {
    try {
      const prNumber = Number(req.params.number);
      const { body } = req.body || {};
      if (!Number.isFinite(prNumber) || !body) {
        res.status(400).json({ error: 'PR number and review body are required' });
        return;
      }
      const token = (req.headers['x-github-token'] as string | undefined) || undefined;
      const review = await githubPrService.postReview(prNumber, String(body), token);
      res.json(review);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to submit PR review' });
    }
  });

  app.post('/api/github/pulls/:number/merge', async (req, res) => {
    try {
      const prNumber = Number(req.params.number);
      if (!Number.isFinite(prNumber)) {
        res.status(400).json({ error: 'Invalid PR number' });
        return;
      }
      const token = (req.headers['x-github-token'] as string | undefined) || undefined;
      const result = await githubPrService.mergePullRequest(prNumber, token);
      res.json(result);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to merge PR' });
    }
  });

  // ==================== MCP Client Host Routes ====================
  app.get('/api/mcp/servers', async (_req, res) => {
    try {
      const servers = await mcpManager.listServers();
      res.json({ servers });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to list MCP servers' });
    }
  });

  app.post('/api/mcp/servers', async (req, res) => {
    try {
      const { name, endpoint, description, connectNow } = req.body || {};
      if (!name || !endpoint) {
        res.status(400).json({ error: 'Name and endpoint are required' });
        return;
      }
      const server = await mcpManager.addServer({ name, endpoint, description, connectNow });
      res.json({ server });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to add MCP server' });
    }
  });

  app.post('/api/mcp/servers/:id/toggle', async (req, res) => {
    try {
      const server = await mcpManager.toggleServer(req.params.id);
      res.json({ server });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to toggle MCP server' });
    }
  });

  app.delete('/api/mcp/servers/:id', async (req, res) => {
    try {
      await mcpManager.removeServer(req.params.id);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(400).json({ error: error.message || 'Failed to remove MCP server' });
    }
  });

  app.get('/api/mcp/tools', async (_req, res) => {
    try {
      const tools = await mcpManager.getAvailableAgentTools();
      res.json({ tools });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to list MCP tools' });
    }
  });

  // ==================== Code - OSS & Node Extension Host Routes ====================
  app.get('/api/code-oss/status', async (_req, res) => {
    try {
      res.json(await codeOssService.getStatus());
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to inspect Code - OSS' });
    }
  });

  app.get('/api/code-oss/exthost', async (_req, res) => {
    try {
      res.json(await nodeExtensionHost.getState());
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to read Extension Host state' });
    }
  });

  app.post('/api/code-oss/exthost/activate', (req, res) => {
    const extensionId = String(req.body?.extensionId || '');
    if (!extensionId) {
      res.status(400).json({ error: 'extensionId is required' });
      return;
    }
    res.json(nodeExtensionHost.activateExtension(extensionId));
  });

  // ==================== AI Routes ====================
  app.post('/api/ai/test-key', async (req, res) => {
    try {
      const override = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;
      const hdr = req.headers['x-api-key-gemini'] || req.headers['x-api-key'];
      const hdrStr = Array.isArray(hdr) ? hdr[0] : hdr;
      const apiKey = resolveGeminiApiKey(override || hdrStr);
      const ai = new GoogleGenAI({ apiKey });
      const pager = await ai.models.list();
      const models: string[] = [];
      for await (const m of pager) {
        if (m.name) models.push(m.name);
        if (models.length >= 100) break;
      }
      const hasHydrogen = models.some((name) => name === `models/${FLOAT_MODEL_ID}` || name.endsWith(`/${FLOAT_MODEL_ID}`));
      res.json({
        ok: true,
        modelId: FLOAT_MODEL_ID,
        modelAvailable: hasHydrogen,
        checkedCount: models.length,
      });
    } catch (error: any) {
      res.status(400).json({
        ok: false,
        modelId: FLOAT_MODEL_ID,
        error: error?.message || 'Failed to validate Gemini API key.',
      });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    try {
      const apiKey = extractGeminiKey(req);
      const { messages, systemInstruction } = req.body;
      const response = await modelRouter.generateContent({
        model: FLOAT_MODEL_ID,
        messages,
        systemInstruction,
        apiKey,
      });
      res.json({ text: response.text, model: FLOAT_MODEL_ID });
    } catch (error: any) {
      console.error('AI Error:', error);
      res.status(500).json({ error: error.message || 'An error occurred during AI generation.' });
    }
  });

  app.post('/api/ai/agent', async (req, res) => {
    try {
      const apiKey = extractGeminiKey(req);
      const { prompt, virtualFiles, autoRunCommands = false } = req.body;
      await modelRouter.runAgentLoop(req, res, FLOAT_MODEL_ID, prompt, virtualFiles || [], {
        autoRunCommands,
        apiKey,
      });
    } catch (error: any) {
      console.error('Agent Endpoint Error:', error);
      if (!res.headersSent) {
        res.status(500).json({ error: error.message || 'An error occurred.' });
      }
    }
  });

  app.post('/api/ai/agent/approve', (req, res) => {
    const { approvalId, approved } = req.body || {};
    const ok = resolveCommandApproval(String(approvalId || ''), Boolean(approved));
    res.json({ ok });
  });

  app.post('/api/ai/completion', async (req, res) => {
    try {
      const { prefix, suffix, language, filePath } = req.body;
      const apiKey = extractGeminiKey(req);
      const result = await completionEngine.complete({
        prefix: prefix || '',
        suffix: suffix || '',
        language: language || 'plaintext',
        filePath,
        model: FLOAT_MODEL_ID,
        apiKey,
      });
      res.json(result);
    } catch (error: any) {
      console.error('Completion Endpoint Error:', error);
      res.status(500).json({ error: error.message || 'Completion failed' });
    }
  });

  app.post('/api/ai/edit', async (req, res) => {
    try {
      const { fullContent, selectedText, instruction, filePath, language } = req.body;
      const apiKey = extractGeminiKey(req);
      const result = await inlineEditEngine.edit({
        fullContent: fullContent || '',
        selectedText: selectedText || '',
        instruction: instruction || '',
        filePath,
        language: language || 'plaintext',
        model: FLOAT_MODEL_ID,
        apiKey,
      });
      res.json(result);
    } catch (error: any) {
      console.error('Inline Edit Endpoint Error:', error);
      res.status(500).json({ error: error.message || 'Inline edit failed' });
    }
  });

  // ==================== Semantic Index & Web Context Routes ====================
  app.post('/api/codebase/search', async (req, res) => {
    try {
      let apiKey: string | undefined;
      try {
        apiKey = extractGeminiKey(req);
      } catch {
        apiKey = undefined;
      }
      const { virtualFiles, query, topK = 5 } = req.body;
      const { results, mode } = await codebaseIndexer.searchSemantic(virtualFiles || [], query || '', topK, apiKey);
      res.json({ results, mode });
    } catch (error: any) {
      console.error('Codebase Search Error:', error);
      res.status(500).json({ error: error.message || 'Search failed' });
    }
  });

  app.post('/api/context/web', async (req, res) => {
    try {
      const query = String(req.body?.query || '');
      const data = await webSearchService.search(query, 5);
      res.json(data);
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Web search failed' });
    }
  });

  // ==================== Evals API Routes ====================
  app.post('/api/evals/tasks', (req, res) => {
    try {
      const task = evalEngine.createTask(req.body);
      res.json(task);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/evals/tasks', (_req, res) => {
    res.json(evalEngine.getTasks());
  });

  app.post('/api/evals/run', async (req, res) => {
    try {
      const apiKey = extractGeminiKey(req);
      const { taskId, agentId } = req.body;
      const run = await evalEngine.runEval(taskId, FLOAT_MODEL_ID, agentId, 'google', apiKey);
      res.json(run);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/evals/runs', (_req, res) => {
    res.json(evalEngine.getRuns());
  });

  app.get('/api/evals/runs/:id', (req, res) => {
    const run = evalEngine.getRun(req.params.id);
    if (run) res.json(run);
    else res.status(404).json({ error: 'Not found' });
  });

  const httpServer = http.createServer(app);
  attachWebSocketServices(httpServer);

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
