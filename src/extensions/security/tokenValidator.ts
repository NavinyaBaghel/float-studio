/**
 * FLOAT Extension Security — Capability Token Validator
 *
 * Implements HMAC-SHA256 based capability tokens with short TTL,
 * nonce binding, and revocation support.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import {
	CapabilityToken,
	CapabilityGrant,
	TokenValidationResult,
	ITokenValidator,
	ExtensionTrustTier,
	CapabilityScope
} from './extensionSecurityTypes.js';

/**
 * Token signing key derivation.
 * In production, this should come from a secure key management system.
 */
const TOKEN_KEY_VERSION = 1;
const TOKEN_ALGORITHM = 'sha256';
const TOKEN_PREFIX = 'flt_cap_';

/**
 * In-memory revocation list (persisted to disk in production).
 * Key: grantId, Value: revocation timestamp.
 */
const revokedGrants = new Map<string, number>();

/**
 * Current signing key (rotated periodically).
 * In production: load from HSM / secure enclave / key management service.
 */
let currentSigningKey: Buffer = generateSigningKey();
let currentKeyVersion = TOKEN_KEY_VERSION;

/**
 * Generate a new signing key.
 */
function generateSigningKey(): Buffer {
	// In production: use crypto.randomBytes(32) from secure source
	// For now, derive from a master secret (should be configured at deploy time)
	const masterSecret = process.env.FLOAT_EXTENSION_TOKEN_SECRET ||
		'development-only-insecure-secret-do-not-use-in-production';
	return createHmac('sha256', 'float-extension-token-key')
		.update(masterSecret)
		.digest();
}

/**
 * Create a capability token for a grant.
 */
export function createCapabilityToken(
	grant: CapabilityGrant,
	nonce: string
): string {
	const now = Date.now();
	const payload: Omit<CapabilityToken, 'sig'> = {
		cap: grant.capability,
		ext: grant.extensionId,
		grant: grant.grantId,
		iat: now,
		exp: grant.expiresAt || now + 24 * 60 * 60 * 1000, // 24h default
		nonce,
		scopeHash: hashScope(grant.scope)
	};

	const payloadStr = JSON.stringify(payload);
	const sig = signPayload(payloadStr);

	const token: CapabilityToken = {
		...payload,
		sig
	};

	return TOKEN_PREFIX + Buffer.from(JSON.stringify(token)).toString('base64url');
}

/**
 * Sign a payload with HMAC-SHA256.
 */
function signPayload(payload: string): string {
	return createHmac(TOKEN_ALGORITHM, currentSigningKey)
		.update(`${currentKeyVersion}.${payload}`)
		.digest('base64url');
}

/**
 * Verify a payload signature.
 */
function verifySignature(payload: string, signature: string): boolean {
	const expected = signPayload(payload);
	try {
		return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
	} catch {
		return false;
	}
}

/**
 * Hash a scope for inclusion in token.
 */
function hashScope(scope: CapabilityScope): string {
	return createHmac('sha256', 'scope-hash')
		.update(JSON.stringify(scope))
		.digest('base64url')
		.slice(0, 16);
}

/**
 * Parse and validate a capability token.
 */
export function validateCapabilityToken(
	token: string,
	expectedCapability: string,
	expectedExtensionId: string
): TokenValidationResult {
	// Check prefix
	if (!token.startsWith(TOKEN_PREFIX)) {
		return { valid: false, error: 'malformed' };
	}

	// Decode
	let parsed: CapabilityToken;
	try {
		const json = Buffer.from(token.slice(TOKEN_PREFIX.length), 'base64url').toString('utf8');
		parsed = JSON.parse(json);
	} catch {
		return { valid: false, error: 'malformed' };
	}

	// Verify structure
	if (!parsed.cap || !parsed.ext || !parsed.grant || !parsed.iat || !parsed.exp || !parsed.nonce || !parsed.scopeHash || !parsed.sig) {
		return { valid: false, error: 'malformed' };
	}

	// Check capability matches
	if (parsed.cap !== expectedCapability) {
		return { valid: false, error: 'wrong_capability' };
	}

	// Check extension ID matches
	if (parsed.ext !== expectedExtensionId) {
		return { valid: false, error: 'wrong_extension' };
	}

	// Check expiry
	const now = Date.now();
	if (parsed.exp < now) {
		return { valid: false, error: 'expired' };
	}

	// Check not issued in future (clock skew tolerance: 5 min)
	if (parsed.iat > now + 5 * 60 * 1000) {
		return { valid: false, error: 'malformed' };
	}

	// Check revocation
	const revokedAt = revokedGrants.get(parsed.grant);
	if (revokedAt && revokedAt > parsed.iat) {
		return { valid: false, error: 'revoked' };
	}

	// Verify signature
	const payloadStr = JSON.stringify({
		cap: parsed.cap,
		ext: parsed.ext,
		grant: parsed.grant,
		iat: parsed.iat,
		exp: parsed.exp,
		nonce: parsed.nonce,
		scopeHash: parsed.scopeHash
	});

	if (!verifySignature(payloadStr, parsed.sig)) {
		return { valid: false, error: 'invalid_signature' };
	}

	return {
		valid: true,
		grant: {
			capability: parsed.cap,
			extensionId: parsed.ext,
			grantId: parsed.grant,
			grantedAt: parsed.iat,
			expiresAt: parsed.exp,
			userConsent: true,
			scope: {}
		}
	};
}

/**
 * Revoke all tokens for a grant.
 */
export function revokeGrant(grantId: string): void {
	revokedGrants.set(grantId, Date.now());
}

/**
 * Check if a grant is revoked.
 */
export function isGrantRevoked(grantId: string): boolean {
	const revokedAt = revokedGrants.get(grantId);
	return revokedAt !== undefined;
}

/**
 * Rotate the signing key.
 * All existing tokens become invalid immediately.
 */
export async function rotateSigningKey(): Promise<void> {
	currentSigningKey = generateSigningKey();
	currentKeyVersion++;
	// Clear revocation list (old tokens already invalid due to key change)
	revokedGrants.clear();
}

/**
 * Get current key version (for monitoring).
 */
export function getKeyVersion(): number {
	return currentKeyVersion;
}

/**
 * Token validator implementation.
 */
export class TokenValidator implements ITokenValidator {
	async validate(
		token: string,
		expectedCapability: string,
		expectedExtensionId: string
	): Promise<TokenValidationResult> {
		return validateCapabilityToken(token, expectedCapability, expectedExtensionId);
	}

	createToken(grant: CapabilityGrant, nonce: string): string {
		return createCapabilityToken(grant, nonce);
	}

	revokeGrant(grantId: string): void {
		revokeGrant(grantId);
	}

	async rotateKey(): Promise<void> {
		await rotateSigningKey();
	}
}

/**
 * Generate a secure random nonce.
 */
export function generateNonce(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Buffer.from(bytes).toString('base64url');
}

/**
 * Verify token belongs to a Tier 3 extension (additional check).
 */
export function assertTier3Token(token: string, trustTier: ExtensionTrustTier): void {
	if (trustTier !== ExtensionTrustTier.UntrustedThirdParty) {
		throw new Error('Capability tokens only valid for Tier 3 extensions');
	}
	const result = validateCapabilityToken(token, '', '');
	if (!result.valid) {
		throw new Error(`Invalid token: ${result.error}`);
	}
}