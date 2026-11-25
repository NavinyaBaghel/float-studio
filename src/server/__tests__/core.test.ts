import test from 'node:test';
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
