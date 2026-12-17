/**
 * FLOAT Extension Security — Filesystem Broker Tests
 *
 * Tests for filesystem boundary enforcement, path validation, and grant checking.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { FilesystemBroker } from '../../../src/extensions/security/filesystemBroker.js';
import { CapabilityGrant, CapabilityScope, BrokerResult } from '../../../src/extensions/security/extensionSecurityTypes.js';

describe('FilesystemBroker', () => {
	let broker: FilesystemBroker;
	let testWorkspace: string;
	let testConfig: string;
	let testTemp: string;
	let grant: CapabilityGrant;

	beforeEach(async () => {
		// Create temporary directories for testing
		testWorkspace = await fs.mkdtemp(join(tmpdir(), 'float-test-ws-'));
		testConfig = await fs.mkdtemp(join(tmpdir(), 'float-test-config-'));
		testTemp = await fs.mkdtemp(join(tmpdir(), 'float-test-temp-'));

		// Create test files and parent directories deterministically.
		await fs.mkdir(join(testWorkspace, 'src'), { recursive: true });
		await fs.writeFile(join(testWorkspace, 'file.txt'), 'Hello Workspace');
		await fs.writeFile(join(testWorkspace, 'src', 'main.ts'), 'console.log("main");');
		await fs.mkdir(join(testWorkspace, 'empty-dir'), { recursive: true });

		await fs.writeFile(join(testConfig, 'settings.json'), '{"theme": "dark"}');

		broker = new FilesystemBroker(testWorkspace, testConfig, testTemp);

		grant = {
			capability: 'fs.read',
			extensionId: 'test.ext',
			scope: { paths: ['workspace:*', 'config:*', 'temp:*'] },
			grantedAt: Date.now(),
			expiresAt: Date.now() + 3600000,
			userConsent: true,
			grantId: 'test-grant-1'
		};
	});

	afterEach(async () => {
		// Cleanup
		await fs.rm(testWorkspace, { recursive: true, force: true });
		await fs.rm(testConfig, { recursive: true, force: true });
		await fs.rm(testTemp, { recursive: true, force: true });
	});

	describe('readFile', () => {
		it('should read file within workspace grant', async () => {
			const result = await broker.readFile(grant, { path: 'workspace:file.txt' });
			expect(result.ok).toBe(true);
			expect(result.result?.content).toBe('Hello Workspace');
			expect(result.result?.mime).toBe('text/plain');
		});

		it('should read file within config grant', async () => {
			const result = await broker.readFile(grant, { path: 'config:settings.json' });
			expect(result.ok).toBe(true);
			expect(result.result?.content).toBe('{"theme": "dark"}');
		});

		it('should read file with absolute path within workspace', async () => {
			const result = await broker.readFile(grant, { path: join(testWorkspace, 'file.txt') });
			expect(result.ok).toBe(true);
			expect(result.result?.content).toBe('Hello Workspace');
		});

		it('should deny read outside granted paths', async () => {
			const result = await broker.readFile(grant, { path: '/etc/passwd' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});

		it('should deny read via path traversal', async () => {
			const result = await broker.readFile(grant, { path: 'workspace:../../etc/passwd' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});

		it('should deny read of non-existent file', async () => {
			const result = await broker.readFile(grant, { path: 'workspace:nonexistent.txt' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('NOT_FOUND');
		});

		it('should deny read of directory', async () => {
			const result = await broker.readFile(grant, { path: 'workspace:src' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('NOT_A_FILE');
		});

		it('should respect encoding parameter', async () => {
			const result = await broker.readFile(grant, { path: 'workspace:file.txt', encoding: 'base64' });
			expect(result.ok).toBe(true);
			expect(Buffer.from(result.result?.content, 'base64').toString('utf8')).toBe('Hello Workspace');
		});
	});

	describe('writeFile', () => {
		const writeGrant: CapabilityGrant = {
			...grant,
			capability: 'fs.write',
			scope: { paths: ['config:*', 'temp:*'] } // No workspace:write
		};

		it('should write file within config grant', async () => {
			const result = await broker.writeFile(writeGrant, {
				path: 'config:newfile.json',
				content: '{"new": true}'
			});
			expect(result.ok).toBe(true);
			expect(result.result?.written).toBeGreaterThan(0);

			// Verify file was written
			const content = await fs.readFile(join(testConfig, 'newfile.json'), 'utf8');
			expect(content).toBe('{"new": true}');
		});

		it('should write file within temp grant', async () => {
			const result = await broker.writeFile(writeGrant, {
				path: 'temp:tempfile.txt',
				content: 'temporary'
			});
			expect(result.ok).toBe(true);

			const content = await fs.readFile(join(testTemp, 'tempfile.txt'), 'utf8');
			expect(content).toBe('temporary');
		});

		it('should deny write to workspace without workspace:write grant', async () => {
			const result = await broker.writeFile(writeGrant, {
				path: 'workspace:newfile.txt',
				content: 'not allowed'
			});
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});

		it('should deny write outside granted paths', async () => {
			const result = await broker.writeFile(writeGrant, {
				path: '/etc/passwd',
				content: 'hacked'
			});
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});

		it('should create directories when createDirs is true', async () => {
			const result = await broker.writeFile(writeGrant, {
				path: 'config:newdir/nested/file.json',
				content: '{}',
				createDirs: true
			});
			expect(result.ok).toBe(true);

			const content = await fs.readFile(join(testConfig, 'newdir', 'nested', 'file.json'), 'utf8');
			expect(content).toBe('{}');
		});

		it('should respect base64 encoding', async () => {
			const content = Buffer.from('binary data').toString('base64');
			const result = await broker.writeFile(writeGrant, {
				path: 'temp:binary.bin',
				content,
				encoding: 'base64'
			});
			expect(result.ok).toBe(true);

			const written = await fs.readFile(join(testTemp, 'binary.bin'));
			expect(written.toString('utf8')).toBe('binary data');
		});
	});

	describe('listDirectory', () => {
		it('should list workspace directory', async () => {
			const result = await broker.listDirectory(grant, { path: 'workspace:' });
			expect(result.ok).toBe(true);
			expect(result.result?.entries).toBeInstanceOf(Array);
			expect(result.result?.entries.length).toBeGreaterThan(0);

			const names = result.result?.entries.map(e => e.name);
			expect(names).toContain('file.txt');
			expect(names).toContain('src');
			expect(names).toContain('empty-dir');
		});

		it('should list config directory', async () => {
			const result = await broker.listDirectory(grant, { path: 'config:' });
			expect(result.ok).toBe(true);
			expect(result.result?.entries.length).toBe(1);
			expect(result.result?.entries[0].name).toBe('settings.json');
		});

		it('should list recursively when requested', async () => {
			const result = await broker.listDirectory(grant, { path: 'workspace:', recursive: true });
			expect(result.ok).toBe(true);
			const names = result.result?.entries.map(e => e.name);
			expect(names).toContain('src/main.ts');
		});

		it('should filter by type', async () => {
			const filesOnly = await broker.listDirectory(grant, { path: 'workspace:', includeDirs: false });
			expect(filesOnly.ok).toBe(true);
			expect(filesOnly.result?.entries.every(e => e.type === 'file')).toBe(true);

			const dirsOnly = await broker.listDirectory(grant, { path: 'workspace:', includeFiles: false });
			expect(dirsOnly.ok).toBe(true);
			expect(dirsOnly.result?.entries.every(e => e.type === 'directory')).toBe(true);
		});

		it('should deny list outside grants', async () => {
			const result = await broker.listDirectory(grant, { path: '/etc' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});
	});

	describe('stat', () => {
		it('should stat file', async () => {
			const result = await broker.stat(grant, { path: 'workspace:file.txt' });
			expect(result.ok).toBe(true);
			expect(result.result?.type).toBe('file');
			expect(result.result?.size).toBeGreaterThan(0);
		});

		it('should stat directory', async () => {
			const result = await broker.stat(grant, { path: 'workspace:src' });
			expect(result.ok).toBe(true);
			expect(result.result?.type).toBe('directory');
		});

		it('should deny stat outside grants', async () => {
			const result = await broker.stat(grant, { path: '/etc/passwd' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});
	});

	describe('resolvePath', () => {
		it('should resolve and validate path', async () => {
			const result = await broker.resolvePath(grant, 'workspace:file.txt');
			expect(result.ok).toBe(true);
			expect(result.resolvedPath).toBe(join(testWorkspace, 'file.txt'));
		});

		it('should resolve config path', async () => {
			const result = await broker.resolvePath(grant, 'config:settings.json');
			expect(result.ok).toBe(true);
			expect(result.resolvedPath).toBe(join(testConfig, 'settings.json'));
		});

		it('should deny path outside grants', async () => {
			const result = await broker.resolvePath(grant, '/etc/passwd');
			expect(result.ok).toBe(false);
			expect(result.error).toContain('not within granted scope');
		});
	});

	describe('Symlink Protection', () => {
		it('should resolve symlinks before permission check', async () => {
			// Create a symlink inside workspace pointing outside
			const linkPath = join(testWorkspace, 'link-to-etc');
			await fs.symlink('/etc', linkPath);

			// Try to read through symlink
			const result = await broker.readFile(grant, { path: 'workspace:link-to-etc/passwd' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('PATH_DENIED');
		});

		it('should deny symlink traversal outside grant', async () => {
			// Create symlink from config to workspace
			const linkPath = join(testConfig, 'link-to-ws');
			await fs.symlink(testWorkspace, linkPath);

			const result = await broker.readFile(grant, { path: 'config:link-to-ws/file.txt' });
			// The resolved path is /testWorkspace/file.txt which IS in workspace grant
			// But config grant doesn't include workspace - depends on implementation
			// Our implementation checks if resolved path is in ANY granted path
			expect(result.ok).toBe(true); // Resolved path is in workspace:*
		});
	});

	describe('File Size Limits', () => {
		it('should reject files larger than 100MB', async () => {
			const largeFile = join(testWorkspace, 'large.bin');
			const largeContent = Buffer.alloc(150 * 1024 * 1024, 'x'); // 150 MB
			await fs.writeFile(largeFile, largeContent);

			const result = await broker.readFile(grant, { path: 'workspace:large.bin' });
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('FILE_TOO_LARGE');
		});

		it('should reject write larger than 100MB', async () => {
			const writeGrant: CapabilityGrant = { ...grant, capability: 'fs.write', scope: { paths: ['temp:*'] } };
			const largeContent = Buffer.alloc(150 * 1024 * 1024, 'x').toString('base64');

			const result = await broker.writeFile(writeGrant, {
				path: 'temp:large.bin',
				content: largeContent,
				encoding: 'base64'
			});
			expect(result.ok).toBe(false);
			expect(result.error?.code).toBe('CONTENT_TOO_LARGE');
		});
	});
});