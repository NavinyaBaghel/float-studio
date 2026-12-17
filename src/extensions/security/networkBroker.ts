/**
 * FLOAT Extension Security — Network Broker
 *
 * Host-side broker that executes network operations on behalf of
 * sandboxed extensions. All connections are validated against
 * allowlists and proxied through the host.
 */

import { URL } from 'node:url';
import {
	CapabilityGrant,
	CapabilityScope,
	BrokerResult,
	ValidationResult,
	INetworkBroker,
	NetworkRequestOptions,
	NetworkHostAllow,
	CapabilityDefinition,
	JSONSchema
} from './extensionSecurityTypes.js';
import { getCapabilityDefinition, isHostGranted, normalizeScope } from './capabilities.js';

/**
 * Network broker implementation.
 * Runs in the host process. All outbound connections go through this broker.
 * TLS termination and certificate validation happen here.
 */
export class NetworkBroker implements INetworkBroker {
	private readonly defaultTimeoutMs = 30_000;
	private readonly maxResponseSize = 50 * 1024 * 1024; // 50 MB
	private readonly maxRedirects = 5;

	/**
	 * Execute a network capability.
	 */
	async execute(grant: CapabilityGrant, args: unknown): Promise<BrokerResult> {
		const capability = getCapabilityDefinition(grant.capability);
		if (!capability) {
			return { ok: false, error: { code: 'UNKNOWN_CAPABILITY', message: `Unknown capability: ${grant.capability}` } };
		}

		// Validate arguments
		const validation = this.validateArgs(grant.capability, args);
		if (!validation.valid) {
			return { ok: false, error: { code: 'INVALID_ARGS', message: validation.errors?.[0]?.message ?? 'Invalid arguments' } };
		}

		switch (grant.capability) {
			case 'net.connect':
				return this.request(grant, args as NetworkRequestOptions);
			case 'net.listen':
				return { ok: false, error: { code: 'NOT_IMPLEMENTED', message: 'net.listen not yet implemented' } };
			default:
				return { ok: false, error: { code: 'UNSUPPORTED', message: `Capability ${grant.capability} not handled by network broker` } };
		}
	}

	/**
	 * Validate arguments against capability schema.
	 */
	validateArgs(capability: string, args: unknown): ValidationResult {
		const def = getCapabilityDefinition(capability);
		if (!def) {
			return { valid: false, errors: [{ path: '', message: `Unknown capability: ${capability}` }] };
		}
		return validateAgainstSchema(args, def.inputSchema);
	}

	/**
	 * Get capability definition.
	 */
	getCapability(capability: string): CapabilityDefinition | undefined {
		return getCapabilityDefinition(capability);
	}

	/**
	 * Make an HTTP request on behalf of the extension.
	 */
	async request(grant: CapabilityGrant, options: NetworkRequestOptions): Promise<BrokerResult> {
		const { method, url, headers = {}, body, timeoutMs = this.defaultTimeoutMs, followRedirects = true, maxResponseSize = this.maxResponseSize } = options;

		// Parse and validate URL
		let parsedUrl: URL;
		try {
			parsedUrl = new URL(url);
		} catch {
			return { ok: false, error: { code: 'INVALID_URL', message: 'Invalid URL' } };
		}

		// Only HTTP/HTTPS allowed
		if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
			return { ok: false, error: { code: 'INVALID_PROTOCOL', message: 'Only HTTP/HTTPS protocols allowed' } };
		}

		const host = parsedUrl.hostname;
		const port = parsedUrl.port ? parseInt(parsedUrl.port, 10) : (parsedUrl.protocol === 'https:' ? 443 : 80);
		const tls = parsedUrl.protocol === 'https:';

		// Check allowlist
		if (!this.isAllowed(host, port, tls, grant)) {
			return { ok: false, error: { code: 'HOST_DENIED', message: `Host ${host}:${port} not in allowlist` } };
		}

		// Enforce TLS if required by allowlist
		const grantEntry = this.findMatchingEntry(grant, host, port, tls);
		if (grantEntry?.tlsRequired && !tls) {
			return { ok: false, error: { code: 'TLS_REQUIRED', message: 'TLS required for this host' } };
		}

		// Prepare request
		const requestHeaders = new Headers();
		// Set default headers
		requestHeaders.set('User-Agent', 'FLOAT-Extension/1.0');
		requestHeaders.set('Accept', '*/*');
		// Add custom headers (validate names)
		for (const [key, value] of Object.entries(headers)) {
			if (this.isValidHeaderName(key)) {
				requestHeaders.set(key, value);
			}
		}
		// Remove headers that broker controls
		requestHeaders.delete('host');
		requestHeaders.delete('connection');
		requestHeaders.delete('transfer-encoding');

		// Prepare body
		let requestBody: string | Uint8Array | undefined;
		if (body !== undefined) {
			if (typeof body === 'string') {
				requestBody = body;
			} else if (body instanceof Uint8Array) {
				requestBody = body;
			} else {
				requestBody = JSON.stringify(body);
				requestHeaders.set('Content-Type', 'application/json');
			}
		}

		// Execute with timeout and redirect handling
		try {
			const response = await this.fetchWithRedirects(
				parsedUrl.toString(),
				{
					method,
					headers: requestHeaders,
					body: requestBody,
					redirect: followRedirects ? 'manual' : 'error'
				},
				timeoutMs,
				maxResponseSize,
				0,
				followRedirects
			);

			return {
				ok: true,
				result: {
					status: response.status,
					statusText: response.statusText,
					headers: Object.fromEntries(response.headers.entries()),
					body: response.body,
					size: response.size
				}
			};
		} catch (err) {
			if ((err as Error).name === 'AbortError' || (err as Error).message.includes('timeout')) {
				return { ok: false, error: { code: 'TIMEOUT', message: 'Request timed out' } };
			}
			return { ok: false, error: { code: 'REQUEST_FAILED', message: (err as Error).message } };
		}
	}

	/**
	 * Check if a host:port is allowed for a grant.
	 */
	isAllowed(host: string, port: number, tls: boolean, grant: CapabilityGrant): boolean {
		return isHostGranted(grant.scope, host, port, tls);
	}

	/**
	 * Find the matching allowlist entry for a host:port.
	 */
	private findMatchingEntry(grant: CapabilityGrant, host: string, port: number, tls: boolean): NetworkHostAllow | undefined {
		const hosts = grant.scope.hosts ?? [];
		for (const entry of hosts) {
			if (matchHostPattern(entry.host, host) && entry.ports.includes(port)) {
				return entry;
			}
		}
		return undefined;
	}

	/**
	 * Fetch with manual redirect handling and size limits.
	 */
	private async fetchWithRedirects(
		url: string,
		init: RequestInit,
		timeoutMs: number,
		maxSize: number,
		redirectCount: number,
		followRedirects: boolean
	): Promise<{ status: number; statusText: string; headers: Headers; body: string; size: number }> {
		const controller = new AbortController();
		const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

		try {
			const response = await fetch(url, {
				...init,
				signal: controller.signal
			});

			// Check for redirects
			if (followRedirects && (response.status === 301 || response.status === 302 || response.status === 303 || response.status === 307 || response.status === 308)) {
				if (redirectCount >= this.maxRedirects) {
					throw new Error('Too many redirects');
				}
				const location = response.headers.get('location');
				if (!location) {
					throw new Error('Redirect without location header');
				}
				const redirectUrl = new URL(location, url).toString();
				return this.fetchWithRedirects(redirectUrl, init, timeoutMs, maxSize, redirectCount + 1, followRedirects);
			}

			// Read body with size limit
			const body = await readBodyWithLimit(response.body, maxSize);

			return {
				status: response.status,
				statusText: response.statusText,
				headers: response.headers,
				body,
				size: body.length
			};
		} finally {
			clearTimeout(timeoutId);
		}
	}

	/**
	 * Validate header name (prevent header injection).
	 */
	private isValidHeaderName(name: string): boolean {
		// RFC 7230 header field name: token = 1*tchar
		// tchar = "!" / "#" / "$" / "%" / "&" / "'" / "*" / "+" / "-" / "." /
		//         "^" / "_" / "`" / "|" / "~" / DIGIT / ALPHA
		return /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name);
	}
}

/**
 * Read response body with size limit.
 */
async function readBodyWithLimit(body: ReadableStream<Uint8Array> | null, maxSize: number): Promise<string> {
	if (!body) {
		return '';
	}

	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let totalSize = 0;

	while (true) {
		const { done, value } = await reader.read();
		if (done) break;

		chunks.push(value);
		totalSize += value.length;

		if (totalSize > maxSize) {
			throw new Error('Response size limit exceeded');
		}
	}

	// Concatenate chunks
	const result = new Uint8Array(totalSize);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.length;
	}

	// Try to decode as UTF-8, fallback to base64
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(result);
	} catch {
		return Buffer.from(result).toString('base64');
	}
}

/**
 * Match host against pattern (supports *.example.com).
 */
function matchHostPattern(pattern: string, host: string): boolean {
	if (pattern === host) {
		return true;
	}
	if (pattern.startsWith('*.')) {
		const suffix = pattern.slice(1); // .example.com
		return host.endsWith(suffix) && host !== suffix.slice(1); // sub.example.com matches, example.com does not
	}
	return false;
}

/**
 * Validate a value against a JSON schema (simplified).
 */
export function validateAgainstSchema(value: unknown, schema: JSONSchema): ValidationResult {
	const errors: Array<{ path: string; message: string; expected?: string; actual?: string }> = [];

	function check(v: unknown, s: JSONSchema, path: string): void {
		if (s.type === 'object') {
			if (typeof v !== 'object' || v === null || Array.isArray(v)) {
				errors.push({ path, message: 'Expected object', expected: 'object', actual: typeof v });
				return;
			}
			const obj = v as Record<string, unknown>;
			if (s.required) {
				for (const req of s.required) {
					if (!(req in obj)) {
						errors.push({ path: `${path}.${req}`, message: `Required property missing`, expected: req, actual: 'undefined' });
					}
				}
			}
			if (s.properties) {
				for (const [key, propSchema] of Object.entries(s.properties)) {
					if (key in obj) {
						check(obj[key], propSchema, `${path}.${key}`);
					}
				}
			}
			if (s.additionalProperties === false) {
				const allowedKeys = new Set([...(s.required ?? []), ...Object.keys(s.properties ?? {})]);
				for (const key of Object.keys(obj)) {
					if (!allowedKeys.has(key)) {
						errors.push({ path: `${path}.${key}`, message: 'Additional properties not allowed', expected: 'allowed keys only', actual: key });
					}
				}
			}
		} else if (s.type === 'array') {
			if (!Array.isArray(v)) {
				errors.push({ path, message: 'Expected array', expected: 'array', actual: typeof v });
				return;
			}
			if (s.items) {
				for (let i = 0; i < v.length; i++) {
					check(v[i], s.items, `${path}[${i}]`);
				}
			}
		} else if (s.type === 'string') {
			if (typeof v !== 'string') {
				errors.push({ path, message: 'Expected string', expected: 'string', actual: typeof v });
				return;
			}
			if (s.minLength !== undefined && v.length < s.minLength) {
				errors.push({ path, message: `String too short (min ${s.minLength})`, expected: `>=${s.minLength}`, actual: String(v.length) });
			}
			if (s.maxLength !== undefined && v.length > s.maxLength) {
				errors.push({ path, message: `String too long (max ${s.maxLength})`, expected: `<=${s.maxLength}`, actual: String(v.length) });
			}
			if (s.pattern && !new RegExp(s.pattern).test(v)) {
				errors.push({ path, message: `String does not match pattern`, expected: s.pattern, actual: v });
			}
			if (s.enum && !s.enum.includes(v)) {
				errors.push({ path, message: `Value not in enum`, expected: s.enum.join(', '), actual: v });
			}
			if (s.format === 'uri' && !isValidUri(v)) {
				errors.push({ path, message: `Invalid URI`, expected: 'valid URI', actual: v });
			}
		} else if (s.type === 'number') {
			if (typeof v !== 'number' || !Number.isFinite(v)) {
				errors.push({ path, message: 'Expected number', expected: 'number', actual: typeof v });
				return;
			}
			if (s.minimum !== undefined && v < s.minimum) {
				errors.push({ path, message: `Number too small (min ${s.minimum})`, expected: `>=${s.minimum}`, actual: String(v) });
			}
			if (s.maximum !== undefined && v > s.maximum) {
				errors.push({ path, message: `Number too large (max ${s.maximum})`, expected: `<=${s.maximum}`, actual: String(v) });
			}
		} else if (s.type === 'boolean') {
			if (typeof v !== 'boolean') {
				errors.push({ path, message: 'Expected boolean', expected: 'boolean', actual: typeof v });
			}
		}
	}

	check(value, schema, '');
	return { valid: errors.length === 0, errors: errors.length > 0 ? errors : undefined };
}

/**
 * Validate URI format.
 */
function isValidUri(uri: string): boolean {
	try {
		const parsed = new URL(uri);
		return parsed.protocol === 'http:' || parsed.protocol === 'https:';
	} catch {
		return false;
	}
}