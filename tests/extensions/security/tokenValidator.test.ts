/**
 * FLOAT Extension Security — Token Validator Tests
 *
 * Tests for capability token creation, validation, revocation, and rotation.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
	validateCapabilityToken,
	createCapabilityToken,
	revokeGrant,
	generateNonce,
	rotateSigningKey,
	getKeyVersion
} from '../../../src/extensions/security/tokenValidator.js';
import { CapabilityGrant } from '../../../src/extensions/security/extensionSecurityTypes.js';

describe('TokenValidator', () => {
	const grant: CapabilityGrant = {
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
		// Ensure clean revocation state
		revokeGrant('grant-123');
		revokeGrant('grant-456');
		revokeGrant('grant-789');
	});

	afterEach(() => {
		revokeGrant('grant-123');
		revokeGrant('grant-456');
		revokeGrant('grant-789');
	});

	describe('Token Creation', () => {
		it('should create token with correct format', () => {
			const token = createCapabilityToken(grant, nonce);
			expect(token).toMatch(/^flt_cap_[A-Za-z0-9_-]+$/);
		});

		it('should create different tokens for same grant', () => {
			const token1 = createCapabilityToken(grant, generateNonce());
			const token2 = createCapabilityToken(grant, generateNonce());
			expect(token1).not.toBe(token2);
		});

		it('should include all required fields in payload', () => {
			const token = createCapabilityToken(grant, nonce);
			const payload = JSON.parse(Buffer.from(token.slice(9), 'base64url').toString('utf8'));
			expect(payload.cap).toBe('fs.read');
			expect(payload.ext).toBe('publisher.myext');
			expect(payload.grant).toBe('grant-123');
			expect(payload.iat).toBeDefined();
			expect(payload.exp).toBeDefined();
			expect(payload.nonce).toBe(nonce);
			expect(payload.scopeHash).toBeDefined();
			expect(payload.sig).toBeDefined();
		});
	});

	describe('Token Validation', () => {
		it('should validate correct token', () => {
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

		it('should accept token expiring in future', () => {
			const futureGrant = { ...grant, expiresAt: Date.now() + 3600000 };
			const token = createCapabilityToken(futureGrant, nonce);
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(true);
		});

		it('should reject token issued in future (clock skew)', () => {
			const futureGrant = { ...grant, grantedAt: Date.now() + 10 * 60 * 1000 };
			const token = createCapabilityToken(futureGrant, nonce);
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('malformed');
		});

		it('should tolerate small clock skew (5 min)', () => {
			const slightFutureGrant = { ...grant, grantedAt: Date.now() + 2 * 60 * 1000 };
			const token = createCapabilityToken(slightFutureGrant, nonce);
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(true);
		});
	});

	describe('Token Revocation', () => {
		it('should reject revoked token', () => {
			const token = createCapabilityToken(grant, nonce);
			revokeGrant(grant.grantId);
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('revoked');
		});

		it('should not affect other grants when one is revoked', () => {
			const grant2: CapabilityGrant = { ...grant, grantId: 'grant-456', capability: 'fs.write' };
			const token1 = createCapabilityToken(grant, nonce);
			const token2 = createCapabilityToken(grant2, generateNonce());

			revokeGrant(grant.grantId);

			const result1 = validateCapabilityToken(token1, 'fs.read', 'publisher.myext');
			const result2 = validateCapabilityToken(token2, 'fs.write', 'publisher.myext');

			expect(result1.valid).toBe(false);
			expect(result1.error).toBe('revoked');
			expect(result2.valid).toBe(true);
		});

		it('should reject token revoked after issuance', () => {
			const token = createCapabilityToken(grant, nonce);
			// Verify it's valid first
			expect(validateCapabilityToken(token, 'fs.read', 'publisher.myext').valid).toBe(true);

			// Then revoke
			revokeGrant(grant.grantId);
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('revoked');
		});
	});

	describe('Token Tampering', () => {
		it('should reject token with modified payload', () => {
			const token = createCapabilityToken(grant, nonce);
			// Decode, modify, re-encode (without valid signature)
			const payload = JSON.parse(Buffer.from(token.slice(9), 'base64url').toString('utf8'));
		.payload.cap = 'fs.write';
			const tampered = 'flt_cap_' + Buffer.from(JSON.stringify(payload)).toString('base64url');

			const result = validateCapabilityToken(tampered, 'fs.write', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('invalid_signature');
		});

		it('should reject token with modified signature', () => {
			const token = createCapabilityToken(grant, nonce);
			const tampered = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A');

			const result = validateCapabilityToken(tampered, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('invalid_signature');
		});

		it('should reject completely invalid token', () => {
			const result = validateCapabilityToken('flt_cap_invalid', 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('malformed');
		});

		it('should reject token with missing prefix', () => {
			const token = createCapabilityToken(grant, nonce);
			const noPrefix = token.slice(9); // Remove 'flt_cap_'
			const result = validateCapabilityToken(noPrefix, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('malformed');
		});
	});

	describe('Key Rotation', () => {
		it('should invalidate all existing tokens after rotation', async () => {
			const token = createCapabilityToken(grant, nonce);
			expect(validateCapabilityToken(token, 'fs.read', 'publisher.myext').valid).toBe(true);

			await rotateSigningKey();

			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(false);
			expect(result.error).toBe('invalid_signature');
		});

		it('should increment key version', async () => {
			const v1 = getKeyVersion();
			await rotateSigningKey();
			const v2 = getKeyVersion();
			expect(v2).toBe(v1 + 1);
		});

		it('should clear revocation list on rotation', async () => {
			revokeGrant('grant-123');
			await rotateSigningKey();

			// Tokens are already invalid due to key change, but revocation list should be clear
			const token = createCapabilityToken(grant, generateNonce());
			const result = validateCapabilityToken(token, 'fs.read', 'publisher.myext');
			expect(result.valid).toBe(true); // New token with new key works
		});
	});

	describe('Nonce Generation', () => {
		it('should generate unique nonces', () => {
			const nonces = new Set<string>();
			for (let i = 0; i < 1000; i++) {
				nonces.add(generateNonce());
			}
			expect(nonces.size).toBe(1000);
		});

		it('should generate URL-safe base64', () => {
			for (let i = 0; i < 100; i++) {
				const nonce = generateNonce();
				expect(nonce).toMatch(/^[A-Za-z0-9_-]+$/);
				// Base64url of 16 bytes = 22 chars (no padding)
				expect(nonce.length).toBe(22);
			}
		});
	});

	describe('Scope Hash', () => {
		it('should include scope hash in token', () => {
			const token = createCapabilityToken(grant, nonce);
			const payload = JSON.parse(Buffer.from(token.slice(9), 'base64url').toString('utf8'));
			expect(payload.scopeHash).toBeDefined();
			expect(payload.scopeHash.length).toBeGreaterThan(0);
		});

		it('should produce different scope hashes for different scopes', () => {
			const grant2: CapabilityGrant = { ...grant, scope: { paths: ['config:*'] } };
			const token1 = createCapabilityToken(grant, nonce);
			const token2 = createCapabilityToken(grant2, nonce);

			const payload1 = JSON.parse(Buffer.from(token1.slice(9), 'base64url').toString('utf8'));
			const payload2 = JSON.parse(Buffer.from(token2.slice(9), 'base64url').toString('utf8'));

			expect(payload1.scopeHash).not.toBe(payload2.scopeHash);
		});
	});
});