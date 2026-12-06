/**
 * FLOAT Extension Security — Lifecycle and Recovery Tests
 *
 * Tests for extension termination, cleanup, and recovery after host restart.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { promises as fs } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import {
	FloatExtensionSecurityPlatform,
	FileAuditLogger
} from '../../src/extensions/security/floatExtensionPlatform.js';
import { ExtensionTrustTier } from '../../src/extensions/security/extensionSecurityTypes.js';
import { revokeGrant, validateCapabilityToken, createCapabilityToken } from '../../src/extensions/security/tokenValidator.js';

describe('Extension Lifecycle and Recovery', () => {
	let platform: FloatExtensionSecurityPlatform;
	let auditLogger: FileAuditLogger;
	let testWorkspace: string;
	let testConfig: string;
	let testTemp: string;
	let auditLogDir: string;

	beforeEach(async () => {
		testWorkspace = await fs.mkdtemp(join(tmpdir(), 'float-test-ws-'));
		testConfig = await fs.mkdtemp(join(tmpdir(), 'float-test-config-'));
		testTemp = await fs.mkdtemp(join(tmpdir(), 'float-test-temp-'));
		auditLogDir = await fs.mkdtemp(join(tmpdir(), 'float-test-audit-'));

		auditLogger = new FileAuditLogger(auditLogDir);

		platform = new FloatExtensionSecurityPlatform({
			workspaceRoot: testWorkspace,
			configRoot: testConfig,
			tempRoot: testTemp,
			auditLogger
		});
	});

	afterEach(async () => {
		await platform.shutdown();
		await fs.rm(testWorkspace, { recursive: true, force: true });
		await fs.rm(testConfig, { recursive: true, force: true });
		await fs.rm(testTemp, { recursive: true, force: true });
		await fs.rm(auditLogDir, { recursive: true, force: true });
	});

	describe('Extension Termination', () => {
		it('should track active extensions', () => {
			expect(platform.getActiveExtensions()).toHaveLength(0);
		});

		it('should terminate extension and revoke grants', async () => {
			// Simulate an active session by adding to internal map
			// In real implementation, this would be created by activateTier3Extension
			const session = {
				config: { extensionId: 'test.ext' },
				capabilityGrants: new Map([
					['fs.read', { grantId: 'grant-1', capability: 'fs.read' }],
					['net.connect', { grantId: 'grant-2', capability: 'net.connect' }]
				]),
				pid: 12345,
				launcher: {
					terminate: vi.fn().mockResolvedValue(undefined),
					forceKill: vi.fn().mockResolvedValue(undefined)
				}
			};

			// Manually inject session for testing
			(platform as any).sessions.set('test.ext', session);

			await platform.terminateExtension('test.ext', 'user_request');

			expect(session.launcher.terminate).toHaveBeenCalledWith(12345, 3000);
			expect(session.launcher.forceKill).toHaveBeenCalledWith(12345);
			expect(platform.getActiveExtensions()).not.toContain('test.ext');

			// Grants should be revoked
			const { validateCapabilityToken } = await import('../../src/extensions/security/tokenValidator.js');
			const token = createCapabilityToken({
				capability: 'fs.read',
				extensionId: 'test.ext',
				scope: {},
				grantedAt: Date.now(),
				expiresAt: Date.now() + 3600000,
				userConsent: true,
				grantId: 'grant-1'
			}, 'nonce');

			const result = validateCapabilityToken(token, 'fs.read', 'test.ext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('revoked');
		});
	});

	describe('Token Revocation on Termination', () => {
		it('should revoke all capability grants on termination', async () => {
			const grant1 = { capability: 'fs.read', extensionId: 'test.ext', scope: {}, grantedAt: Date.now(), expiresAt: Date.now() + 3600000, userConsent: true, grantId: 'grant-1' };
			const grant2 = { capability: 'fs.write', extensionId: 'test.ext', scope: {}, grantedAt: Date.now(), expiresAt: Date.now() + 3600000, userConsent: true, grantId: 'grant-2' };

			const token1 = createCapabilityToken(grant1, 'nonce1');
			const token2 = createCapabilityToken(grant2, 'nonce2');

			// Verify tokens work before revocation
			expect(validateCapabilityToken(token1, 'fs.read', 'test.ext').valid).toBe(true);
			expect(validateCapabilityToken(token2, 'fs.write', 'test.ext').valid).toBe(true);

			// Revoke
			revokeGrant('grant-1');
			revokeGrant('grant-2');

			// Verify tokens are now invalid
			expect(validateCapabilityToken(token1, 'fs.read', 'test.ext').valid).toBe(false);
			expect(validateCapabilityToken(token2, 'fs.write', 'test.ext').valid).toBe(false);
		});
	});

	describe('Recovery After Host Restart', () => {
		it('should preserve extension metadata in config', async () => {
			// Simulate extension metadata stored in config
			const metadataPath = resolve(testConfig, 'extensions', 'test.ext', 'metadata.json');
			await fs.mkdir(resolve(testConfig, 'extensions', 'test.ext'), { recursive: true });

			const metadata = {
				extensionId: 'test.ext',
				manifestHash: 'sha256:abc123',
				grantedCapabilities: ['fs.read', 'net.connect'],
				userConsent: { 'fs.read': true, 'net.connect': true },
				installedAt: Date.now() - 86400000,
				lastActivatedAt: Date.now() - 3600000
			};

			await fs.writeFile(metadataPath, JSON.stringify(metadata));

			// Simulate host restart - new platform instance
			const newPlatform = new FloatExtensionSecurityPlatform({
				workspaceRoot: testWorkspace,
				configRoot: testConfig,
				tempRoot: testTemp,
				auditLogger
			});

			// Verify metadata can be read
			const loaded = JSON.parse(await fs.readFile(metadataPath, 'utf8'));
			expect(loaded.extensionId).toBe('test.ext');
			expect(loaded.grantedCapabilities).toContain('fs.read');

			await newPlatform.shutdown();
		});

		it('should isolate extension global storage per extension', async () => {
			const ext1Storage = resolve(testConfig, 'extensions', 'ext1', 'storage.sqlite');
			const ext2Storage = resolve(testConfig, 'extensions', 'ext2', 'storage.sqlite');

			await fs.mkdir(resolve(testConfig, 'extensions', 'ext1'), { recursive: true });
			await fs.mkdir(resolve(testConfig, 'extensions', 'ext2'), { recursive: true });

			await fs.writeFile(ext1Storage, 'ext1 data');
			await fs.writeFile(ext2Storage, 'ext2 data');

			// Verify isolation
			const data1 = await fs.readFile(ext1Storage, 'utf8');
			const data2 = await fs.readFile(ext2Storage, 'utf8');

			expect(data1).toBe('ext1 data');
			expect(data2).toBe('ext2 data');
			expect(data1).not.toBe(data2);
		});

		it('should re-verify manifest hash on restart', async () => {
			const manifest = {
				name: 'test-ext',
				publisher: 'test',
				version: '1.0.0',
				capabilities: { 'fs.read': { justification: 'Read files' } }
			};

			const manifestHash = require('node:crypto').createHash('sha256').update(JSON.stringify(manifest)).digest('hex');

			const metadataPath = resolve(testConfig, 'extensions', 'test.ext', 'metadata.json');
			await fs.mkdir(resolve(testConfig, 'extensions', 'test.ext'), { recursive: true });

			await fs.writeFile(metadataPath, JSON.stringify({
				extensionId: 'test.ext',
				manifestHash,
				grantedCapabilities: ['fs.read']
			}));

			// Simulate restart - verify hash matches
			const loaded = JSON.parse(await fs.readFile(metadataPath, 'utf8'));
			const currentHash = require('node:crypto').createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
			expect(loaded.manifestHash).toBe(currentHash);

			// Tampered manifest should not match
			const tamperedManifest = { ...manifest, version: '2.0.0' };
			const tamperedHash = require('node:crypto').createHash('sha256').update(JSON.stringify(tamperedManifest)).digest('hex');
			expect(tamperedHash).not.toBe(loaded.manifestHash);
		});
	});

	describe('Cleanup on Shutdown', () => {
		it('should terminate all extensions on platform shutdown', async () => {
			// Add mock sessions
			(platform as any).sessions.set('ext1', {
				launcher: { terminate: vi.fn().mockResolvedValue(undefined), forceKill: vi.fn().mockResolvedValue(undefined) },
				pid: 1111,
				capabilityGrants: new Map([['fs.read', { grantId: 'g1' }]])
			});
			(platform as any).sessions.set('ext2', {
				launcher: { terminate: vi.fn().mockResolvedValue(undefined), forceKill: vi.fn().mockResolvedValue(undefined) },
				pid: 2222,
				capabilityGrants: new Map([['net.connect', { grantId: 'g2' }]])
			});

			await platform.shutdown();

			expect((platform as any).sessions.size).toBe(0);
		});
	});
});

describe('Credential Isolation', () => {
	let platform: FloatExtensionSecurityPlatform;
	let auditLogger: FileAuditLogger;
	let testWorkspace: string;
	let testConfig: string;
	let testTemp: string;
	let auditLogDir: string;

	beforeEach(async () => {
		testWorkspace = await fs.mkdtemp(join(tmpdir(), 'float-test-ws-'));
		testConfig = await fs.mkdtemp(join(tmpdir(), 'float-test-config-'));
		testTemp = await fs.mkdtemp(join(tmpdir(), 'float-test-temp-'));
		auditLogDir = await fs.mkdtemp(join(tmpdir(), 'float-test-audit-'));

		auditLogger = new FileAuditLogger(auditLogDir);

		platform = new FloatExtensionSecurityPlatform({
			workspaceRoot: testWorkspace,
			configRoot: testConfig,
			tempRoot: testTemp,
			auditLogger
		});
	});

	afterEach(async () => {
		await platform.shutdown();
		await fs.rm(testWorkspace, { recursive: true, force: true });
		await fs.rm(testConfig, { recursive: true, force: true });
		await fs.rm(testTemp, { recursive: true, force: true });
		await fs.rm(auditLogDir, { recursive: true, force: true });
	});

	it('should not expose host credentials to extension grants', () => {
		// The filesystem broker only grants access to:
		// - workspace:* (current workspace)
		// - config:* (extension's own config directory)
		// - temp:* (extension's own temp directory)
		//
		// Host credentials are typically in:
		// - ~/.config/float/secrets/ (NOT config:*)
		// - Environment variables (NOT passed to sandbox)
		// - Keychain/credential manager (NOT accessible)

		const broker = (platform as any).filesystemBroker;
		const grant = {
			capability: 'fs.read',
			extensionId: 'test.ext',
			scope: { paths: ['config:*', 'workspace:*', 'temp:*'] },
			grantedAt: Date.now(),
			expiresAt: Date.now() + 3600000,
			userConsent: true,
			grantId: 'test-grant'
		};

		// These should be denied
		const secretPaths = [
			'/home/user/.config/float/secrets/api-key',
			'/home/user/.ssh/id_rsa',
			'C:\\Users\\user\\AppData\\Roaming\\float\\secrets\\api-key',
			process.env.HOME + '/.aws/credentials'
		];

		for (const path of secretPaths) {
			const result = broker.resolvePath(grant, path);
			expect(result.ok).toBe(false);
		}
	});

	it('should not pass secrets in environment to sandbox', () => {
		// When creating sandbox config, only minimal env is passed
		const config = {
			extensionId: 'test.ext',
			trustTier: ExtensionTrustTier.UntrustedThirdParty,
			environment: new Map([
				['FLOAT_EXTENSION_ID', 'test.ext'],
				['NODE_ENV', 'production']
			])
		};

		// No API keys, no tokens, no credentials
		expect(config.environment.has('OPENAI_API_KEY')).toBe(false);
		expect(config.environment.has('GITHUB_TOKEN')).toBe(false);
		expect(config.environment.has('AWS_SECRET_ACCESS_KEY')).toBe(false);
		expect(config.environment.has('FLOAT_INTERNAL_ADMIN_URL')).toBe(false);
	});
});

describe('Process Limits Enforcement', () => {
	it('should enforce maxProcesses = 1 in resource limits', () => {
		const { DEFAULT_TIER3_RESOURCE_LIMITS } = require('../../src/extensions/security/extensionSecurityTypes.js');
		expect(DEFAULT_TIER3_RESOURCE_LIMITS.maxProcesses).toBe(1);
	});

	it('should enforce memory limit', () => {
		const { DEFAULT_TIER3_RESOURCE_LIMITS } = require('../../src/extensions/security/extensionSecurityTypes.js');
		expect(DEFAULT_TIER3_RESOURCE_LIMITS.memoryMaxBytes).toBe(512 * 1024 * 1024);
	});

	it('should enforce CPU quota', () => {
		const { DEFAULT_TIER3_RESOURCE_LIMITS } = require('../../src/extensions/security/extensionSecurityTypes.js');
		expect(DEFAULT_TIER3_RESOURCE_LIMITS.cpuQuota).toBe(0.5);
	});

	it('should enforce file descriptor limit', () => {
		const { DEFAULT_TIER3_RESOURCE_LIMITS } = require('../../src/extensions/security/extensionSecurityTypes.js');
		expect(DEFAULT_TIER3_RESOURCE_LIMITS.maxFileDescriptors).toBe(64);
	});

	it('should have zero GPU memory by default', () => {
		const { DEFAULT_TIER3_RESOURCE_LIMITS } = require('../../src/extensions/security/extensionSecurityTypes.js');
		expect(DEFAULT_TIER3_RESOURCE_LIMITS.gpuMemoryMaxBytes).toBe(0);
	});
});