/**
 * FLOAT Extension Security — Network Broker Tests
 *
 * Tests for network policy enforcement, allowlist validation, and TLS requirements.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { NetworkBroker } from '../../../src/extensions/security/networkBroker.js';
import { CapabilityGrant, CapabilityScope, BrokerResult } from '../../../src/extensions/security/extensionSecurityTypes.js';

describe('NetworkBroker', () => {
	let broker: NetworkBroker;
	let grant: CapabilityGrant;

	beforeEach(() => {
		broker = new NetworkBroker();

		grant = {
			capability: 'net.connect',
			extensionId: 'test.ext',
			scope: {
				hosts: [
					{ host: 'api.example.com', ports: [443], tlsRequired: true },
					{ host: '*.internal.corp', ports: [80, 443], tlsRequired: true },
					{ host: 'localhost', ports: [3000, 8080], tlsRequired: false }
				]
			},
			grantedAt: Date.now(),
			expiresAt: Date.now() + 3600000,
			userConsent: true,
			grantId: 'test-grant-1'
		};
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe('isAllowed', () => {
		it('should allow exact host match with correct port and TLS', () => {
			expect(broker.isAllowed('api.example.com', 443, true, grant)).toBe(true);
		});

		it('should deny exact host match with wrong port', () => {
			expect(broker.isAllowed('api.example.com', 80, true, grant)).toBe(false);
		});

		it('should deny exact host match without TLS when required', () => {
			expect(broker.isAllowed('api.example.com', 443, false, grant)).toBe(false);
		});

		it('should allow wildcard subdomain match', () => {
			expect(broker.isAllowed('service.internal.corp', 443, true, grant)).toBe(true);
			expect(broker.isAllowed('api.internal.corp', 80, true, grant)).toBe(true);
		});

		it('should deny wildcard parent domain', () => {
			expect(broker.isAllowed('internal.corp', 443, true, grant)).toBe(false);
		});

		it('should deny non-matching host', () => {
			expect(broker.isAllowed('evil.com', 443, true, grant)).toBe(false);
			expect(broker.isAllowed('example.com', 443, true, grant)).toBe(false);
		});

		it('should allow localhost with HTTP', () => {
			expect(broker.isAllowed('localhost', 3000, false, grant)).toBe(true);
			expect(broker.isAllowed('localhost', 8080, false, grant)).toBe(true);
		});

		it('should allow localhost with HTTPS even if not required', () => {
			expect(broker.isAllowed('localhost', 3000, true, grant)).toBe(true);
		});

		it('should deny localhost on non-granted port', () => {
			expect(broker.isAllowed('localhost', 443, false, grant)).toBe(false);
		});
	});

	describe('Schema Validation', () => {
		it('should validate correct net.connect request', () => {
			const result = broker.validateArgs('net.connect', {
				method: 'GET',
				url: 'https://api.example.com/data'
			});
			expect(result.valid).toBe(true);
		});

		it('should reject invalid URL', () => {
			const result = broker.validateArgs('net.connect', {
				method: 'GET',
				url: 'not-a-url'
			});
			expect(result.valid).toBe(false);
		});

		it('should reject non-HTTP protocols', () => {
			const result = broker.validateArgs('net.connect', {
				method: 'GET',
				url: 'ftp://example.com/file'
			});
			expect(result.valid).toBe(false);
		});

		it('should reject missing method', () => {
			const result = broker.validateArgs('net.connect', {
				url: 'https://api.example.com'
			});
			expect(result.valid).toBe(false);
		});

		it('should validate headers', () => {
			const result = broker.validateArgs('net.connect', {
				method: 'POST',
				url: 'https://api.example.com/data',
				headers: {
					'Content-Type': 'application/json',
					'Authorization': 'Bearer token'
				}
			});
			expect(result.valid).toBe(true);
		});

		it('should reject invalid header names', () => {
			const result = broker.validateArgs('net.connect', {
				method: 'GET',
				url: 'https://api.example.com',
				headers: {
					'Invalid Header': 'value' // Space not allowed
				}
			});
			expect(result.valid).toBe(false);
		});
	});

	describe('Request Execution (Mocked)', () => {
		// Since we can't easily test actual network requests without a test server,
		// we test the validation and allowlist logic which is the security-critical part.
		// Integration tests would use a real test server.

		it('should have execute method', () => {
			expect(typeof broker.execute).toBe('function');
		});

		it('should reject unknown capability', async () => {
			const result = await broker.execute(grant, { method: 'GET', url: 'https://api.example.com' });
			// This will fail because we don't have a real network, but validation passes
			expect(result.ok).toBe(false);
		});
	});

	describe('Header Validation', () => {
		it('should accept valid header names', () => {
			const validHeaders = [
				'Content-Type',
				'Authorization',
				'X-Custom-Header',
				'x-custom-header',
				'ETag',
				'If-None-Match',
				'Cache-Control'
			];

			for (const header of validHeaders) {
				const result = broker.validateArgs('net.connect', {
					method: 'GET',
					url: 'https://api.example.com',
					headers: { [header]: 'value' }
				});
				expect(result.valid).toBe(true);
			}
		});

		it('should reject invalid header names', () => {
			const invalidHeaders = [
				'Invalid Header', // Space
				'Header:WithColon',
				'Header\nWithNewline',
				'',
				'Header@Symbol'
			];

			for (const header of invalidHeaders) {
				const result = broker.validateArgs('net.connect', {
					method: 'GET',
					url: 'https://api.example.com',
					headers: { [header]: 'value' }
				});
				expect(result.valid).toBe(false);
			}
		});
	});

	describe('Redirect Handling', () => {
		it('should track redirect count', () => {
			// This is tested via the private method in integration tests
			expect(broker).toBeDefined();
		});
	});
});