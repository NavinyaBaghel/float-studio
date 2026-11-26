import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { WorkspaceFS } from '../fs/workspaceFs';
import { GitService } from '../git/gitService';
import { CodebaseIndexer } from '../indexing/codebaseIndex';
import { runCommandCaptured } from '../terminal/terminalService';
import { resolveCommandApproval } from '../agent/unifiedAgentLoop';
import { CodeOssService } from '../codeOss/codeOssService';
import { PieceTreeBuffer } from '../../features/editor/PieceTreeBuffer';
import { DebugService } from '../debug/debugService';
import { AgentOrchestrator } from '../agentOrchestrator';
import { workspaceFs } from '../fs/workspaceFs';
import { TsLspService } from '../lsp/tsLspService';

test('WorkspaceFS rejects path traversal, encoded %2e%2e, and protected files', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'float-fs-test-'));
  const wfs = new WorkspaceFS(tmpDir);

  await assert.rejects(() => wfs.resolveSafePath('../secret.txt'), /Path traversal rejected/);
  await assert.rejects(() => wfs.resolveSafePath('src/%2e%2e/%2e%2e/etc/passwd'), /Path traversal rejected/);
  await assert.rejects(() => wfs.resolveSafePath('.env'), /protected path/);
  await assert.rejects(() => wfs.resolveSafePath('.git/config'), /protected path/);

  const valid = await wfs.resolveSafePath('src/hello.ts');
  assert.equal(valid.rel, 'src/hello.ts');

  await wfs.writeFile('src/hello.ts', 'export const x = 42;');
  const read = await wfs.readFile('src/hello.ts');
  assert.equal(read.content, 'export const x = 42;');

  const tree = await wfs.buildFileTree(true);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].name, 'src');

  await wfs.close();
  await fs.rm(tmpDir, { recursive: true, force: true });
});

test('CodebaseIndexer chunks and ranks matching files accurately', async () => {
  const indexer = new CodebaseIndexer();
  const files = [
    { path: 'src/auth.ts', type: 'file' as const, content: 'export function verifyJwtToken(token: string) { return true; }' },
    { path: 'src/theme.ts', type: 'file' as const, content: 'export const darkPalette = { bg: "#010409" };' },
  ];

  const { results, mode } = await indexer.searchSemantic(files, 'verifyJwtToken', 2);
  assert.ok(mode === 'lexical' || mode === 'hybrid-vector');
  assert.equal(results[0].filePath, 'src/auth.ts');
});

test('runCommandCaptured executes real OS command in workspace and captures exit code', async () => {
  const res = await runCommandCaptured('echo float_ok_579', process.cwd(), 5000);
  assert.equal(res.exitCode, 0);
  assert.match(res.stdout, /float_ok_579/);
});

test('GitService inspects workspace repository status cleanly', async () => {
  const gs = new GitService();
  const status = await gs.getStatus();
  assert.equal(typeof status.isRepo, 'boolean');
  assert.ok(status.branch.length > 0);
});

test('resolveCommandApproval returns false for unknown id', () => {
  assert.equal(resolveCommandApproval('non-existent-id', true), false);
});

test('PieceTreeBuffer supports edits, line/offset mapping, and undo/redo', () => {
  const buf = new PieceTreeBuffer('line1\nline2');
  assert.equal(buf.getLineCount(), 2);
  assert.equal(buf.getLineContent(2), 'line2');
  const off = buf.getOffsetAt(2, 1);
  assert.equal(off, 6);
  const pos = buf.getPositionAt(off);
  assert.deepEqual(pos, { lineNumber: 2, column: 1 });

  buf.applyEdit(6, 5, 'updated');
  assert.equal(buf.getText(), 'line1\nupdated');
  assert.equal(buf.undo(), 'line1\nline2');
  assert.equal(buf.redo(), 'line1\nupdated');
});

test('CodeOssService detects cloned Code - OSS subsystems and built-in extensions', async () => {
  const svc = new CodeOssService();
  const status = await svc.getStatus();
  assert.equal(status.cloned, true);
  assert.equal(status.subsystems.pieceTreeTextBuffer, true);
  assert.equal(status.subsystems.electronWindowManagement, true);
  assert.equal(status.subsystems.nodeExtensionHost, true);
  assert.equal(status.subsystems.accessibilityLayer, true);
  assert.equal(status.subsystems.localizationNls, true);
  assert.ok(status.subsystems.builtInExtensionsCount >= 60);
});

test('DebugService attaches V8 Inspector, hits breakpoint, inspects locals, and evaluates', async () => {
  const relScript = '.float-debug-test.cjs';
  const absScript = path.join(workspaceFs.getRoot(), relScript);
  await fs.writeFile(
    absScript,
    [
      'function compute(x) {',
      '  const y = x * 2;',
      '  return y + 1;',
      '}',
      'console.log(compute(21));',
    ].join('\n'),
    'utf-8'
  );

  const dbg = new DebugService();
  try {
    let sawEntryPause = false;
    const hitBreakpoint = new Promise<{ callFrames: any[]; variables: any[] }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for V8 breakpoint')), 8000);
      dbg.on('paused', async (payload) => {
        try {
          const top = payload.callFrames?.[0];
          if (!sawEntryPause) {
            sawEntryPause = true;
            await dbg.setBreakpoints(relScript, [3]);
            await dbg.continue();
            return;
          }
          if (top && top.filePath.includes(relScript) && top.line === 3) {
            clearTimeout(timer);
            resolve(payload);
          } else {
            await dbg.continue();
          }
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
    });

    await dbg.launch({ entryFile: relScript, stopOnEntry: true });
    const paused = await hitBreakpoint;
    assert.equal(paused.callFrames[0].functionName, 'compute');
    assert.equal(paused.callFrames[0].line, 3);
    assert.ok(paused.variables.some((v) => v.name === 'y' && v.value === '42'));

    const evalRes = await dbg.evaluate('y + 8', paused.callFrames[0].callFrameId);
    assert.equal(evalRes.isError, undefined);
    assert.equal(evalRes.result, '50');
  } finally {
    await dbg.stop();
    await fs.unlink(absScript).catch(() => {});
  }
});

test('AgentOrchestrator creates isolated worktree/sandbox and cleans it up cleanly', async () => {
  const orchestrator = new AgentOrchestrator();
  const taskId = 'test-worktree-1234';
  const wt = await orchestrator.createWorktree(taskId);
  try {
    assert.ok(wt.worktreePath.includes(taskId.slice(0, 8)));
    const stat = await fs.stat(wt.worktreePath);
    assert.equal(stat.isDirectory(), true);
  } finally {
    await orchestrator.cleanupWorktree({
      worktreePath: wt.worktreePath,
      branch: wt.branch,
      isGitWorktree: wt.isGitWorktree,
    });
  }
  await assert.rejects(() => fs.stat(wt.worktreePath));
});

test('TsLspService reports semantic diagnostics, quick info hover, and definitions', async () => {
  const lsp = new TsLspService();
  const relPath = 'src/lib/utils.ts';
  const sample = [
    'export function addNums(a: number, b: number): number {',
    '  return a + b;',
    '}',
    'const bad: number = "not_a_number";',
    'const sum = addNums(1, 2);',
  ].join('\n');

  const diags = await lsp.getDiagnostics(relPath, sample);
  assert.ok(diags.some((d) => d.line === 4 && d.severity === 'error'));

  const info = await lsp.getQuickInfo(relPath, 5, 15, sample);
  assert.ok(info && info.display.includes('addNums'));

  const def = await lsp.getDefinition(relPath, 5, 15, sample);
  assert.ok(def && def.filePath === relPath && def.line === 1);
});

test('AgentOrchestrator ingests remote webhook runner events cleanly', async () => {
  const orchestrator = new AgentOrchestrator();
  const task = orchestrator.createTask({
    name: 'Cloud Webhook Test',
    description: 'Check cloud ingestion',
    runnerMode: 'cloud',
  });
  await new Promise((r) => setTimeout(r, 25));
  const updated = orchestrator.ingestWebhookEvent(task.id, {
    status: 'COMPLETED',
    progress: 100,
    summary: 'Applied remote patch',
    diff: '+ export const ok = true;',
  });
  assert.equal(updated.status, 'COMPLETED');
  assert.equal(updated.summary, 'Applied remote patch');
  assert.equal(updated.diff, '+ export const ok = true;');
});

after(async () => {
  await workspaceFs.close();
});
