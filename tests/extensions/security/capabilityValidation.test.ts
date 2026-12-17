/**
 * FLOAT Extension Security — Capability Validation Tests
 *
 * Tests for capability schema validation, token validation, and boundary enforcement.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	getCapabilityDefinition,
	isValidCapability,
	normalizeScope,
	isPathGranted,
	isHostGranted,
	validateAgainstSchema
} from '../../../src/extensions/security/capabilities.js';
import {
	validateCapabilityToken,
	createCapabilityToken,
	revokeGrant,
	generateNonce
} from '../../../src/extensions/security/tokenValidator.js';
import { CapabilityGrant, CapabilityScope } from '../../../src/extensions/security/extensionSecurityTypes.js';

describe('Capability Definitions', () => {
	it('should have all required built-in capabilities', () => {
		const caps = ['fs.read', 'fs.write', 'fs.list', 'fs.stat', 'net.connect', 'net.listen', 'shell.exec', 'clipboard.read', 'clipboard.write', 'window.create', 'workspace.read', 'extension.install'];
		for (const cap of caps) {
			expect(isValidCapability(cap)).toBe(true);
			const def = getCapabilityDefinition(cap);
			expect(def).toBeDefined();
			expect(def!.id).toBe(cap);
			expect(def!.inputSchema).toBeDefined();
			expect(def!.outputSchema).toBeDefined();
		}
	});

	it('should reject unknown capabilities', () => {
		expect(isValidCapability('fs.delete')).toBe(false);
		expect(isValidCapability('net.scan')).toBe(false);
		expect(isValidCapability('secret.get')).toBe(false);
		expect(getCapabilityDefinition('fs.delete')).toBeUndefined();
	});

	it('should have correct risk levels', () => {
		expect(getCapabilityDefinition('fs.list')?.risk).toBe(1); // Low
		expect(getCapabilityDefinition('fs.read')?.risk).toBe(2); // Medium
		expect(getCapabilityDefinition('fs.write')?.risk).toBe(3); // High
		expect(getCapabilityDefinition('shell.exec')?.risk).toBe(4); // Critical
		expect(getCapabilityDefinition('extension.install')?.risk).toBe(4); // Critical
	});

	it('should require user consent for sensitive capabilities', () => {
		expect(getCapabilityDefinition('fs.read')?.requiresUserConsent).toBe(true);
		expect(getCapabilityDefinition('fs.write')?.requiresUserConsent).toBe(true);
		expect(getCapabilityDefinition('net.connect')?.requiresUserConsent).toBe(true);
		expect(getCapabilityDefinition('shell.exec')?.requiresUserConsent).toBe(true);
		expect(getCapabilityDefinition('clipboard.read')?.requiresUserConsent).toBe(true);
		expect(getCapabilityDefinition('clipboard.write')?.requiresUserConsent).toBe(false);
		expect(getCapabilityDefinition('fs.list')?.requiresUserConsent).toBe(false);
	});
});

describe('Schema Validation', () => {
	it('should validate fs.read arguments', () => {
		const result = validateAgainstSchema({ path: '/workspace/file.ts' }, getCapabilityDefinition('fs.read')!.inputSchema);
		expect(result.valid).toBe(true);

		const missingPath = validateAgainstSchema({}, getCapabilityDefinition('fs.read')!.inputSchema);
		expect(missingPath.valid).toBe(false);
		expect(missingPath.errors?.[0].path).toBe('.path');
	});

	it('should validate fs.write arguments', () => {
		const result = validateAgainstSchema({ path: '/config/file.json', content: '{}' }, getCapabilityDefinition('fs.write')!.inputSchema);
		expect(result.valid).toBe(true);

		const missingContent = validateAgainstSchema({ path: '/config/file.json' }, getCapabilityDefinition('fs.write')!.inputSchema);
		expect(missingContent.valid).toBe(false);
	});

	it('should validate net.connect arguments', () => {
		const result = validateAgainstSchema({ method: 'GET', url: 'https://api.example.com/data' }, getCapabilityDefinition('net.connect')!.inputSchema);
		expect(result.valid).toBe(true);

		const invalidUrl = validateAgainstSchema({ method: 'GET', url: 'ftp://example.com' }, getCapabilityDefinition('net.connect')!.inputSchema);
		expect(invalidUrl.valid).toBe(false);

		const missingMethod = validateAgainstSchema({ url: 'https://api.example.com' }, getCapabilityDefinition('net.connect')!.inputSchema);
		expect(missingMethod.valid).toBe(false);
	});

	it('should validate shell.exec arguments', () => {
		const result = validateAgainstSchema({ command: 'echo', args: ['hello'] }, getCapabilityDefinition('shell.exec')!.inputSchema);
		expect(result.valid).toBe(true);

		const pathCommand = validateAgainstSchema({ command: '/bin/echo' }, getCapabilityDefinition('shell.exec')!.inputSchema);
		expect(pathCommand.valid).toBe(false); // Must be basename only
	});
});

describe('Scope Normalization', () => {
	it('should normalize filesystem scopes', () => {
		const scope = normalizeScope('fs.read', { paths: ['/workspace/src', '/config/settings'] });
		expect(scope.paths).toEqual(['/workspace/src', '/config/settings']);
	});

	it('should reject relative paths in filesystem scope', () => {
		expect(() => normalizeScope('fs.read', { paths: ['src/file.ts'] })).toThrow();
		expect(() => normalizeScope('fs.read', { paths: ['../outside'] })).toThrow();
	});

	it('should normalize network scopes', () => {
		const scope = normalizeScope('net.connect', {
			hosts: [
				{ host: 'api.example.com', ports: [443], tlsRequired: true },
				{ host: '*.internal.corp', ports: [80, 443], tlsRequired: true }
			]
		});
		expect(scope.hosts).toHaveLength(2);
		expect(scope.hosts?.[0].tlsRequired).toBe(true);
	});

	it('should reject invalid network host patterns', () => {
		expect(() => normalizeScope('net.connect', { hosts: [{ host: 'example.*', ports: [443], tlsRequired: true }] })).toThrow();
		expect(() => normalizeScope('net.connect', { hosts: [{ host: 'api.example.com', ports: [0], tlsRequired: true }] })).toThrow();
		expect(() => normalizeScope('net.connect', { hosts: [{ host: 'api.example.com', ports: [65536], tlsRequired: true }] })).toThrow();
	});

	it('should normalize shell scopes', () => {
		const scope = normalizeScope('shell.exec', { commands: ['git', 'npm', 'node'] });
		expect(scope.commands).toEqual(['git', 'npm', 'node']);
	});

	it('should reject shell commands with paths', () => {
		expect(() => normalizeScope('shell.exec', { commands: ['/usr/bin/git'] })).toThrow();
		expect(() => normalizeScope('shell.exec', { commands: ['../bin/git'] })).toThrow();
	});
});

describe('Path Grant Checking', () => {
	const grant: CapabilityScope = {
		paths: ['/workspace', '/config/extensions', '/tmp/float-ext-*']
	};

	it('should allow paths within granted roots', () => {
		expect(isPathGranted(grant, '/workspace/src/main.ts')).toBe(true);
		expect(isPathGranted(grant, '/workspace/')).toBe(true);
		expect(isPathGranted(grant, '/config/extensions/myext/storage.sqlite')).toBe(true);
	});

	it('should deny paths outside granted roots', () => {
		expect(isPathGranted(grant, '/etc/passwd')).toBe(false);
		expect(isPathGranted(grant, '/home/user/.ssh/id_rsa')).toBe(false);
		expect(isPathGranted(grant, '/workspace/../../etc/passwd')).toBe(false);
	});

	it('should handle workspace:* special prefix', () => {
		const wsGrant: CapabilityScope = { paths: ['workspace:*'] };
		expect(isPathGranted(wsGrant, '/workspace/src/main.ts')).toBe(true);
		expect(isPathGranted(wsGrant, '/workspace/')).toBe(true);
	});

	it('should handle config:* and temp:* special prefixes', () => {
		const configGrant: CapabilityScope = { paths: ['config:*'] };
		expect(isPathGranted(configGrant, '/config/extensions/myext/storage.sqlite')).toBe(true);

		const tempGrant: CapabilityScope = { paths: ['temp:*'] };
		expect(isPathGranted(tempGrant, '/tmp/float-ext-abc123/file.tmp')).toBe(true);
	});
});

describe('Host Grant Checking', () => {
	const grant: CapabilityScope = {
		hosts: [
			{ host: 'api.example.com', ports: [443], tlsRequired: true },
			{ host: '*.internal.corp', ports: [80, 443], tlsRequired: true },
			{ host: 'localhost', ports: [3000, 8080], tlsRequired: false }
		]
	};

	it('should allow exact host matches', () => {
		expect(isHostGranted(grant, 'api.example.com', 443, true)).toBe(true);
	});

	it('should allow wildcard subdomain matches', () => {
		expect(isHostGranted(grant, 'service.internal.corp', 443, true)).toBe(true);
		expect(isHostGranted(grant, 'api.internal.corp', 80, true)).toBe(true);
	});

	it('should deny non-matching hosts', () => {
		expect(isHostGranted(grant, 'evil.com', 443, true)).toBe(false);
		expect(isHostGranted(grant, 'example.com', 443, true)).toBe(false); // Not a subdomain of *.internal.corp
	});

	it('should enforce port restrictions', () => {
		expect(isHostGranted(grant, 'api.example.com', 80, true)).toBe(false); // Port 80 not allowed
		expect(isHostGranted(grant, 'localhost', 3000, false)).toBe(true);
		expect(isHostGranted(grant, 'localhost', 8080, false)).toBe(true);
		expect(isHostGranted(grant, 'localhost', 443, false)).toBe(false);
	});

	it('should enforce TLS requirements', () => {
		expect(isHostGranted(grant, 'api.example.com', 443, false)).toBe(false); // TLS required but not used
		expect(isHostGranted(grant, 'localhost', 3000, true)).toBe(true); // TLS not required, but used is OK
	});
});

describe('Capability Tokens', () => {
	let grant: CapabilityGrant = {
		capability: 'fs.read',
		extensionId: 'publisher.myext',
		scope: { paths: ['workspace:*'] },
		grantedAt: Date.now(),
		expiresAt: Date.now() + 24 * 60 * 60 * 1000,
		userConsent: true,
		grantId: 'grant-123'
	};

	let nonce: string;

	beforeEach(() => {
		nonce = generateNonce();
		grant.grantId = `grant-${nonce}`;
	});

	afterEach(() => {
		// Clear revocation list
		revokeGrant(grant.grantId); // Each test uses its own grant ID.
	});

	it('should create a valid token', () => {
		const token = createCapabilityToken(grant, nonce);
		expect(token).toMatch(/^flt_cap_/);
	});

	it('should validate a correct token', () => {
		const token = createCapabilityToken(grant, nonce);
		const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
		expect(result.valid).toBe(true);
		expect(result.grant?.capability).toBe('fs.read');
		expect(result.grant?.extensionId).toBe('publisher.myext');
	});

	it('should reject token for wrong capability', () => {
		const token = createCapabilityToken(grant, nonce);
		const result = validateCapabilityToken(token, 'fs.write', 'publisher.myext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('wrong_capability');
	});

	it('should reject token for wrong extension', () => {
		const token = createCapabilityToken(grant, nonce);
		const result = validateCapabilityToken(token, 'fs.read', 'other.ext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('wrong_extension');
	});

	it('should reject expired token', () => {
		const expiredGrant = { ...grant, expiresAt: Date.now() - 1000 };
		const token = createCapabilityToken(expiredGrant, nonce);
		const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('expired');
	});

	it('should reject revoked token', () => {
		const token = createCapabilityToken(grant, nonce);
		revokeGrant(grant.grantId);
		const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('revoked');
	});

	it('should reject malformed token', () => {
		const result = validateCapabilityToken('flt_cap_invalid', 'fs.read', 'publisher.myext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('malformed');
	});

	it('should reject token with invalid signature', () => {
		const token = createCapabilityToken(grant, nonce);
		// Mutate the HMAC itself rather than an unused base64url padding bit.
		const parsed = JSON.parse(Buffer.from(token.slice('flt_cap_'.length), 'base64url').toString('utf8'));
		parsed.sig = (parsed.sig[0] === 'A' ? 'B' : 'A') + parsed.sig.slice(1);
		const tampered = 'flt_cap_' + Buffer.from(JSON.stringify(parsed)).toString('base64url');
		const result = validateCapabilityToken(tampered, 'fs.read', 'publisher.myext');
		expect(result.valid).toBe(false);
		expect(result.error).toBe('invalid_signature');
	});
});

describe('Nonce Generation', () => {
	it('should generate unique nonces', () => {
		const nonces = new Set<string>();
		for (let i = 0; i < 100; i++) {
			nonces.add(generateNonce());
		}
		expect(nonces.size).toBe(100);
	});

	it('should generate URL-safe base64 nonces', () => {
		const nonce = generateNonce();
		expect(nonce).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(nonce.length).toBeGreaterThan(20);
	});
});