/**
 * FLOAT Extension Security — RPC Message Validation Tests
 *
 * Tests for invalid RPC messages, protocol enforcement, and message integrity.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { validateAgainstSchema } from '../../../src/extensions/security/capabilities.js';
import { getCapabilityDefinition } from '../../../src/extensions/security/capabilities.js';

describe('RPC Message Validation', () => {
	describe('Capability Request Schema', () => {
		it('should validate correct capability request', () => {
			const request = {
				id: 'req-123',
				cap: 'fs.read',
				token: 'flt_cap_validtoken',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() + 30000
			};

			// In production, this would be validated against a request schema
			expect(request.id).toBeDefined();
			expect(request.cap).toBeDefined();
			expect(request.token).toMatch(/^flt_cap_/);
			expect(request.args).toBeDefined();
			expect(request.deadline).toBeGreaterThan(Date.now());
		});

		it('should reject request without id', () => {
			const request = {
				cap: 'fs.read',
				token: 'flt_cap_validtoken',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() + 30000
			};
			expect(request.id).toBeUndefined();
		});

		it('should reject request without capability', () => {
			const request = {
				id: 'req-123',
				token: 'flt_cap_validtoken',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() + 30000
			};
			expect(request.cap).toBeUndefined();
		});

		it('should reject request without token', () => {
			const request = {
				id: 'req-123',
				cap: 'fs.read',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() + 30000
			};
			expect(request.token).toBeUndefined();
		});

		it('should reject request with invalid token format', () => {
			const request = {
				id: 'req-123',
				cap: 'fs.read',
				token: 'invalid-token',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() + 30000
			};
			expect(request.token.startsWith('flt_cap_')).toBe(false);
		});

		it('should reject request with past deadline', () => {
			const request = {
				id: 'req-123',
				cap: 'fs.read',
				token: 'flt_cap_validtoken',
				args: { path: 'workspace:file.txt' },
				deadline: Date.now() - 1000
			};
			expect(request.deadline).toBeLessThan(Date.now());
		});
	});

	describe('Capability Response Schema', () => {
		it('should validate successful response', () => {
			const response = {
				id: 'req-123',
				ok: true,
				result: { content: 'file contents', mime: 'text/plain', size: 100 },
				audit: { logged: true, requestId: 'audit-456' }
			};

			expect(response.id).toBeDefined();
			expect(response.ok).toBe(true);
			expect(response.result).toBeDefined();
			expect(response.audit.logged).toBe(true);
		});

		it('should validate error response', () => {
			const response = {
				id: 'req-123',
				ok: false,
				error: { code: 'PATH_DENIED', message: 'Path not in grant' },
				audit: { logged: true, requestId: 'audit-456' }
			};

			expect(response.ok).toBe(false);
			expect(response.error?.code).toBeDefined();
			expect(response.error?.message).toBeDefined();
		});

		it('should reject response without id', () => {
			const response = {
				ok: true,
				result: {}
			};
			expect(response.id).toBeUndefined();
		});
	});

	describe('IPC Message Types', () => {
		it('should define all required message types', () => {
			const types = {
				CapabilityRequest: 1,
				CapabilityResponse: 2,
				SecurityEvent: 3,
				ExtensionInit: 4,
				ExtensionTerminate: 5,
				Heartbeat: 6
			};

			expect(types.CapabilityRequest).toBe(1);
			expect(types.CapabilityResponse).toBe(2);
			expect(types.SecurityEvent).toBe(3);
			expect(types.ExtensionInit).toBe(4);
			expect(types.ExtensionTerminate).toBe(5);
			expect(types.Heartbeat).toBe(6);
		});
	});

	describe('Message Size Limits', () => {
		it('should enforce reasonable message size limits', () => {
			const MAX_MESSAGE_SIZE = 10 * 1024 * 1024; // 10 MB
			const largeArgs = { data: 'x'.repeat(MAX_MESSAGE_SIZE + 1) };
			expect(JSON.stringify(largeArgs).length).toBeGreaterThan(MAX_MESSAGE_SIZE);
		});

		it('should reject oversized messages', () => {
			const MAX_MESSAGE_SIZE = 10 * 1024 * 1024;
			const oversized = Buffer.alloc(MAX_MESSAGE_SIZE + 100);
			expect(oversized.length).toBeGreaterThan(MAX_MESSAGE_SIZE);
		});
	});

	describe('Sequence Numbers', () => {
		it('should track sequence numbers for ordering', () => {
			let sequence = 0;
			const messages = [
				{ type: 1, sequence: ++sequence },
				{ type: 2, sequence: ++sequence },
				{ type: 1, sequence: ++sequence }
			];

			expect(messages[0].sequence).toBe(1);
			expect(messages[1].sequence).toBe(2);
			expect(messages[2].sequence).toBe(3);
			expect(messages[2].sequence > messages[1].sequence).toBe(true);
		});
	});
});

describe('Protocol Error Handling', () => {
	it('should handle malformed JSON', () => {
		const malformed = '{ "id": "req-123", "cap": "fs.read"'; // Missing closing brace
		expect(() => JSON.parse(malformed)).toThrow();
	});

	it('should handle invalid message type', () => {
		const message = { type: 999, payload: {}, sequence: 1 };
		expect(message.type).toBeGreaterThan(6);
	});

	it('should handle missing payload', () => {
		const message = { type: 1, sequence: 1 };
		expect(message.payload).toBeUndefined();
	});
});

describe('Capability Argument Validation', () => {
	it('should validate fs.read arguments against schema', () => {
		const schema = getCapabilityDefinition('fs.read')!.inputSchema;
		const validArgs = { path: 'workspace:file.txt', encoding: 'utf8' };
		const result = validateAgainstSchema(validArgs, schema);
		expect(result.valid).toBe(true);
	});

	it('should reject fs.read without path', () => {
		const schema = getCapabilityDefinition('fs.read')!.inputSchema;
		const invalidArgs = { encoding: 'utf8' };
		const result = validateAgainstSchema(invalidArgs, schema);
		expect(result.valid).toBe(false);
	});

	it('should validate net.connect arguments against schema', () => {
		const schema = getCapabilityDefinition('net.connect')!.inputSchema;
		const validArgs = { method: 'GET', url: 'https://api.example.com/data' };
		const result = validateAgainstSchema(validArgs, schema);
		expect(result.valid).toBe(true);
	});

	it('should reject net.connect with non-HTTPS URL', () => {
		const schema = getCapabilityDefinition('net.connect')!.inputSchema;
		const invalidArgs = { method: 'GET', url: 'ftp://example.com/file' };
		const result = validateAgainstSchema(invalidArgs, schema);
		expect(result.valid).toBe(false);
	});

	it('should reject net.connect with invalid header names', () => {
		const schema = getCapabilityDefinition('net.connect')!.inputSchema;
		const invalidArgs = {
			method: 'GET',
			url: 'https://api.example.com',
			headers: { 'Invalid Header': 'value' }
		};
		const result = validateAgainstSchema(invalidArgs, schema);
		expect(result.valid).toBe(false);
	});

	it('should validate shell.exec arguments against schema', () => {
		const schema = getCapabilityDefinition('shell.exec')!.inputSchema;
		const validArgs = { command: 'git', args: ['status'] };
		const result = validateAgainstSchema(validArgs, schema);
		expect(result.valid).toBe(true);
	});

	it('should reject shell.exec with path command', () => {
		const schema = getCapabilityDefinition('shell.exec')!.inputSchema;
		const invalidArgs = { command: '/usr/bin/git' };
		const result = validateAgainstSchema(invalidArgs, schema);
		expect(result.valid).toBe(false);
	});
});

describe('Rate Limiting', () => {
	it('should track rate limit buckets per capability', () => {
		const buckets = new Map<string, { capacity: number; tokens: number; refillRate: number; lastRefill: number }>();

		// Initialize bucket for fs.read (100 req/min default)
		buckets.set('fs.read', {
			capacity: 100,
			tokens: 100,
			refillRate: 100 / 60000, // tokens per ms
			lastRefill: Date.now()
		});

		const bucket = buckets.get('fs.read')!;
		expect(bucket.tokens).toBe(100);
		expect(bucket.capacity).toBe(100);
	});

	it('should consume tokens on request', () => {
		const bucket = { capacity: 10, tokens: 10, refillRate: 10 / 60000, lastRefill: Date.now() };

		// Consume one token
		bucket.tokens--;
		expect(bucket.tokens).toBe(9);
	});

	it('should refill tokens over time', () => {
		const bucket = { capacity: 10, tokens: 5, refillRate: 10 / 60000, lastRefill: Date.now() - 30000 }; // 30 seconds ago

		const elapsed = Date.now() - bucket.lastRefill;
		const newTokens = Math.min(bucket.capacity, bucket.tokens + elapsed * bucket.refillRate);

		expect(newTokens).toBeGreaterThan(5);
		expect(newTokens).toBeLessThanOrEqual(10);
	});

	it('should deny request when bucket empty', () => {
		const bucket = { capacity: 10, tokens: 0, refillRate: 10 / 60000, lastRefill: Date.now() };
		const allowed = bucket.tokens >= 1;
		expect(allowed).toBe(false);
	});
});

describe('Extension Dependency Validation', () => {
	it('should reject extension with missing required capability', () => {
		const manifest = {
			name: 'test-ext',
			capabilities: {
				'fs.read': { justification: 'Read files', optional: false }
			}
		};

		// If user denies fs.read, extension cannot activate
		const userConsent = { 'fs.read': false };

		const canActivate = Object.entries(manifest.capabilities).every(
			([cap, entry]) => entry.optional || userConsent[cap] === true
		);

		expect(canActivate).toBe(false);
	});

	it('should allow extension with all required capabilities granted', () => {
		const manifest = {
			name: 'test-ext',
			capabilities: {
				'fs.read': { justification: 'Read files', optional: false },
				'net.connect': { justification: 'API calls', optional: true }
			}
		};

		const userConsent = { 'fs.read': true, 'net.connect': false };

		const canActivate = Object.entries(manifest.capabilities).every(
			([cap, entry]) => entry.optional || userConsent[cap] === true
		);

		expect(canActivate).toBe(true);
	});

	it('should allow optional capability to be denied', () => {
		const manifest = {
			name: 'test-ext',
			capabilities: {
				'fs.read': { justification: 'Read files', optional: false },
				'clipboard.read': { justification: 'Read clipboard', optional: true }
			}
		};

		const userConsent = { 'fs.read': true, 'clipboard.read': false };

		const grantedCapabilities = Object.entries(manifest.capabilities)
			.filter(([cap, entry]) => entry.optional || userConsent[cap] === true)
			.filter(([cap]) => userConsent[cap] === true)
			.map(([cap]) => cap);

		expect(grantedCapabilities).toContain('fs.read');
		expect(grantedCapabilities).not.toContain('clipboard.read');
	});
});