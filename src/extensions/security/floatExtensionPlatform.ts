/**
 * FLOAT Extension Security Platform — Main Entry Point
 *
 * Orchestrates the secure extension platform:
 * - Trust tier classification
 * - Sandbox lifecycle management
 * - Capability-based IPC
 * - Broker coordination
 * - Audit logging
 */

import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import {
	ExtensionTrustTier,
	SandboxedExtensionHostKind,
	CapabilityGrant,
	CapabilityScope,
	SandboxConfig,
	ResourceLimits,
	DEFAULT_TIER3_RESOURCE_LIMITS,
	CapabilityRequest,
	CapabilityResponse,
	IpcMessage,
	IpcMessageType,
	ExtensionInitData,
	SecurityEventType,
	AnySecurityEvent,
	CapabilityToken,
	ExtensionSecurityManifest,
	ISandboxLauncher,
	IFilesystemBroker,
	INetworkBroker,
	ITokenValidator,
	ISecurityAuditLogger,
	ValidationResult,
	BrokerResult,
	TokenValidationResult
} from './extensionSecurityTypes.js';
import { getCapabilityDefinition, isValidCapability, normalizeScope } from './capabilities.js';
import { validateCapabilityToken, createCapabilityToken, revokeGrant, TokenValidator } from './tokenValidator.js';
import { FilesystemBroker } from './filesystemBroker.js';
import { NetworkBroker } from './networkBroker.js';
import { getPlatformLauncher, checkPlatformSupport, BaseSandboxLauncher } from './sandboxLauncher.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Active sandboxed extension session.
 */
interface SandboxSession {
	config: SandboxConfig;
	launcher: BaseSandboxLauncher;
	pid: number;
	ipcSocketPath: string;
	startedAt: number;
	nonce: string;
	capabilityGrants: Map<string, CapabilityGrant>;
	rateLimitBuckets: Map<string, RateLimitBucket>;
	pendingRequests: Map<string, CapabilityRequest>;
}

/**
 * Rate limit bucket for token bucket algorithm.
 */
interface RateLimitBucket {
	capacity: number;
	refillRate: number; // tokens per ms
	tokens: number;
	lastRefill: number;
}

/**
 * Main extension security platform.
 */
export class FloatExtensionSecurityPlatform extends EventEmitter {
	private readonly workspaceRoot: string;
	private readonly configRoot: string;
	private readonly tempRoot: string;
	private readonly auditLogger: ISecurityAuditLogger;
	private readonly tokenValidator: ITokenValidator;
	private readonly filesystemBroker: IFilesystemBroker;
	private readonly networkBroker: INetworkBroker;
	private readonly sessions = new Map<string, SandboxSession>();
	private platformLauncher: BaseSandboxLauncher | null = null;
	private platformSupported = false;
	private platformSupportReason?: string;

	constructor(options: {
		workspaceRoot: string;
		configRoot: string;
		tempRoot: string;
		auditLogger: ISecurityAuditLogger;
	}) {
		super();
		this.workspaceRoot = resolve(options.workspaceRoot);
		this.configRoot = resolve(options.configRoot);
		this.tempRoot = resolve(options.tempRoot);
		this.auditLogger = options.auditLogger;

		this.tokenValidator = new TokenValidator();
		this.filesystemBroker = new FilesystemBroker(this.workspaceRoot, this.configRoot, this.tempRoot);
		this.networkBroker = new NetworkBroker();

		// Check platform support (async, but we store result)
		checkPlatformSupport().then(result => {
			this.platformSupported = result.supported;
			this.platformSupportReason = result.reason;
			if (result.launcher) {
				this.platformLauncher = result.launcher;
			}
		});
	}

	/**
	 * Classify an extension into a trust tier.
	 */
	classifyExtension(manifest: ExtensionSecurityManifest, source: 'builtin' | 'local' | 'marketplace'): ExtensionTrustTier {
		// Builtin/first-party extensions
		if (source === 'builtin') {
			return ExtensionTrustTier.TrustedFirstParty;
		}

		// Local developer extensions
		if (source === 'local') {
			return ExtensionTrustTier.LocalDeveloper;
		}

		// Marketplace extensions - check manifest for explicit tier request
		if (manifest.trustTier) {
			return manifest.trustTier;
		}

		// Default to untrusted for marketplace
		return ExtensionTrustTier.UntrustedThirdParty;
	}

	/**
	 * Check if platform supports Tier 3 extensions.
	 */
	async canRunTier3(): Promise<{ supported: boolean; reason?: string }> {
		const result = await checkPlatformSupport();
		return { supported: result.supported, reason: result.reason };
	}

	/**
	 * Activate a Tier 3 (untrusted) extension.
	 */
	async activateTier3Extension(extensionId: string, manifest: ExtensionSecurityManifest, entryPoint: string): Promise<{ success: boolean; error?: string }> {
		// Check platform support
		const platformCheck = await this.canRunTier3();
		if (!platformCheck.supported) {
			const error = `Tier 3 extensions not supported on this platform: ${platformCheck.reason}`;
			await this.logEvent({
				type: SecurityEventType.ExtensionActivate,
				timestamp: Date.now(),
				extensionId,
				pid: 0
			});
			return { success: false, error };
		}

		// Validate manifest capabilities
		const capabilityValidation = this.validateManifestCapabilities(manifest);
		if (!capabilityValidation.valid) {
			return { success: false, error: `Invalid capabilities: ${capabilityValidation.errors?.map(e => e.message).join(', ')}` };
		}

		// Check if already active
		if (this.sessions.has(extensionId)) {
			return { success: false, error: 'Extension already active' };
		}

		// Build capability grants from manifest
		const grants = await this.buildCapabilityGrants(extensionId, manifest);
		if (grants.length === 0) {
			return { success: false, error: 'No capabilities granted' };
		}

		// Create sandbox config
		const config = await this.createSandboxConfig(extensionId, manifest, entryPoint, grants);

		// Launch sandbox
		const launcher = getPlatformLauncher();
		const result = await launcher.launch(config);

		if (!result.success) {
			await this.logEvent({
				type: SecurityEventType.ExtensionActivate,
				timestamp: Date.now(),
				extensionId,
				pid: 0
			});
			return { success: false, error: result.error };
		}

		// Create session
		const session: SandboxSession = {
			config,
			launcher,
			pid: result.pid!,
			ipcSocketPath: result.ipcSocketPath!,
			startedAt: Date.now(),
			nonce: randomUUID(),
			capabilityGrants: new Map(grants.map(g => [g.capability, g])),
			rateLimitBuckets: new Map(),
			pendingRequests: new Map()
		};

		// Initialize rate limit buckets
		for (const grant of grants) {
			const def = getCapabilityDefinition(grant.capability);
			if (def?.defaultRateLimit || grant.rateLimit) {
				const limit = grant.rateLimit || def!.defaultRateLimit!;
				session.rateLimitBuckets.set(grant.capability, {
					capacity: limit.max + (limit.burst ?? 0),
					refillRate: limit.max / limit.windowMs,
					tokens: limit.max + (limit.burst ?? 0),
					lastRefill: Date.now()
				});
			}
		}

		this.sessions.set(extensionId, session);

		// Start IPC listener
		this.startIpcListener(session);

		// Log activation
		await this.logEvent({
			type: SecurityEventType.ExtensionActivate,
			timestamp: Date.now(),
			extensionId,
			sandboxKind: config.sandboxKind,
			pid: result.pid
		});

		this.emit('extensionActivated', extensionId, config);

		return { success: true };
	}

	/**
	 * Validate capabilities declared in manifest.
	 */
	private validateManifestCapabilities(manifest: ExtensionSecurityManifest): ValidationResult {
		const errors: Array<{ path: string; message: string }> = [];

		if (!manifest.capabilities) {
			return { valid: true };
		}

		for (const [capId, capEntry] of Object.entries(manifest.capabilities)) {
			if (!isValidCapability(capId)) {
				errors.push({ path: `capabilities.${capId}`, message: `Unknown capability: ${capId}` });
			}

			if (capEntry.suggestedScope) {
				try {
					normalizeScope(capId, capEntry.suggestedScope);
				} catch (err) {
					errors.push({ path: `capabilities.${capId}.suggestedScope`, message: (err as Error).message });
				}
			}
		}

		return { valid: errors.length === 0, errors: errors.length > 0 ? errors : undefined };
	}

	/**
	 * Build capability grants from manifest and user consent.
	 * In production, this would prompt user for consent for required capabilities.
	 */
	private async buildCapabilityGrants(extensionId: string, manifest: ExtensionSecurityManifest): Promise<CapabilityGrant[]> {
		const grants: CapabilityGrant[] = [];
		const now = Date.now();
		const expiresAt = now + 24 * 60 * 60 * 1000; // 24 hours

		if (!manifest.capabilities) {
			return grants;
		}

		for (const [capId, capEntry] of Object.entries(manifest.capabilities)) {
			const def = getCapabilityDefinition(capId);
			if (!def) continue;

			// Determine scope
			const scope = capEntry.suggestedScope || this.getDefaultScope(capId, extensionId);

			// Determine if user consent is required
			const userConsent = def.requiresUserConsent && !capEntry.optional;
			// In production: await promptUserForConsent(extensionId, capId, capEntry.justification)

			const grant: CapabilityGrant = {
				capability: capId,
				extensionId,
				scope: normalizeScope(capId, scope),
				grantedAt: now,
				expiresAt,
				userConsent,
				rateLimit: capEntry.suggestedScope ? undefined : def.defaultRateLimit,
				grantId: createHash('sha256').update(`${extensionId}:${capId}:${now}`).digest('hex').slice(0, 16)
			};

			grants.push(grant);
		}

		return grants;
	}

	/**
	 * Get default scope for a capability.
	 */
	private getDefaultScope(capId: string, extensionId: string): CapabilityScope {
		switch (capId) {
			case 'fs.read':
			case 'fs.list':
			case 'fs.stat':
				return { paths: ['workspace:*'] };
			case 'fs.write':
				return { paths: ['config:*', 'temp:*'] };
			case 'net.connect':
				return { hosts: [] }; // Empty - must be explicitly granted
			case 'clipboard.read':
			case 'clipboard.write':
				return { formats: ['text'] };
			case 'window.create':
				return {};
			case 'workspace.read':
				return { paths: ['workspace:*'] };
			default:
				return {};
		}
	}

	/**
	 * Create sandbox configuration.
	 */
	private async createSandboxConfig(
		extensionId: string,
		manifest: ExtensionSecurityManifest,
		entryPoint: string,
		grants: CapabilityGrant[]
	): Promise<SandboxConfig> {
		const platformLauncher = getPlatformLauncher();
		const workingDirectory = resolve(this.tempRoot, 'extensions', extensionId, 'workspace');
		const globalStoragePath = resolve(this.configRoot, 'extensions', extensionId, 'storage.sqlite');
		const tempDirectory = resolve(this.tempRoot, 'extensions', extensionId, 'tmp');

		return {
			extensionId,
			trustTier: ExtensionTrustTier.UntrustedThirdParty,
			sandboxKind: platformLauncher.kind,
			resourceLimits: DEFAULT_TIER3_RESOURCE_LIMITS,
			capabilities: grants,
			ipcSocketPath: '', // Will be filled by launcher
			entryPoint,
			workingDirectory,
			globalStoragePath,
			tempDirectory,
			environment: new Map([
				['FLOAT_EXTENSION_ID', extensionId],
				['NODE_ENV', 'production']
			]),
			enableInspect: false,
			scope: { paths: ['workspace:*', 'config:*', 'temp:*'] }
		};
	}

	/**
	 * Start listening for IPC messages from a sandboxed extension.
	 */
	private startIpcListener(session: SandboxSession): void {
		// In production, this would connect to the Unix domain socket / named pipe
		// For now, we simulate with a message handler that would be called by the runtime
		const env = new Map(session.config.environment);
		env.set('FLOAT_IPC_SOCKET', session.ipcSocketPath);
		session.config = { ...session.config, environment: env };

		// The actual IPC connection is established by the sandbox runtime
		// This platform listens for messages from the runtime
	}

	/**
	 * Handle a capability request from a sandboxed extension.
	 * This is called by the IPC runtime when a message is received.
	 */
	async handleCapabilityRequest(extensionId: string, request: CapabilityRequest): Promise<CapabilityResponse> {
		const session = this.sessions.get(extensionId);
		if (!session) {
			return this.createErrorResponse(request.id, 'EXTENSION_NOT_ACTIVE', 'Extension not active');
		}

		// Validate token
		const tokenValidation = validateCapabilityToken(request.token, request.cap, extensionId);
		if (!tokenValidation.valid) {
			const denyReason = this.mapTokenErrorToDenyReason(tokenValidation.error!);
			await this.logCapabilityDeny(extensionId, request.cap, denyReason, tokenValidation.grant?.grantId);
			return this.createErrorResponse(request.id, 'INVALID_TOKEN', `Token validation failed: ${tokenValidation.error}`);
		}

		// Check rate limit
		const rateLimitOk = this.checkRateLimit(session, request.cap);
		if (!rateLimitOk) {
			await this.logCapabilityDeny(extensionId, request.cap, 'rate_limited', tokenValidation.grant?.grantId);
			return this.createErrorResponse(request.id, 'RATE_LIMITED', 'Rate limit exceeded');
		}

		// Get grant
		const grant = session.capabilityGrants.get(request.cap);
		if (!grant) {
			await this.logCapabilityDeny(extensionId, request.cap, 'unauthorized', undefined);
			return this.createErrorResponse(request.id, 'UNAUTHORIZED', 'Capability not granted');
		}

		// Validate arguments against schema
		const validation = this.getBrokerForCapability(request.cap)?.validateArgs(request.cap, request.args);
		if (validation && !validation.valid) {
			const errorMsg = validation.errors?.[0]?.message ?? 'Invalid arguments';
			await this.logCapabilityInvoke(extensionId, request.cap, request.args, { ok: false, error: { code: 'INVALID_ARGS', message: errorMsg } }, tokenValidation.grant?.grantId, false);
			return this.createErrorResponse(request.id, 'INVALID_ARGS', errorMsg);
		}

		// Execute capability
		const startTime = Date.now();
		let result: BrokerResult;
		try {
			const broker = this.getBrokerForCapability(request.cap);
			if (!broker) {
				result = { ok: false, error: { code: 'NO_BROKER', message: `No broker for capability: ${request.cap}` } };
			} else {
				result = await broker.execute(grant, request.args, request.token);
			}
		} catch (err) {
			result = { ok: false, error: { code: 'EXECUTION_ERROR', message: (err as Error).message } };
		}
		const durationMs = Date.now() - startTime;

		// Log invocation
		await this.logCapabilityInvoke(extensionId, request.cap, request.args, result, tokenValidation.grant?.grantId, result.ok);

		// Return response
		return {
			id: request.id,
			ok: result.ok,
			result: result.result,
			error: result.error,
			audit: {
				logged: true,
				requestId: createHash('sha256').update(`${extensionId}:${request.id}:${Date.now()}`).digest('hex').slice(0, 16)
			}
		};
	}

	/**
	 * Check rate limit for a capability.
	 */
	private checkRateLimit(session: SandboxSession, capability: string): boolean {
		const bucket = session.rateLimitBuckets.get(capability);
		if (!bucket) return true; // No rate limit

		const now = Date.now();
		const elapsed = now - bucket.lastRefill;

		// Refill tokens
		const newTokens = Math.min(bucket.capacity, bucket.tokens + elapsed * bucket.refillRate);

		if (newTokens >= 1) {
			bucket.tokens = newTokens - 1;
			bucket.lastRefill = now;
			return true;
		}

		return false;
	}

	/**
	 * Get the appropriate broker for a capability.
	 */
	private getBrokerForCapability(capability: string): IFilesystemBroker | INetworkBroker | null {
		if (capability.startsWith('fs.')) {
			return this.filesystemBroker;
		}
		if (capability.startsWith('net.')) {
			return this.networkBroker;
		}
		// Other capabilities would have their own brokers
		return null;
	}

	/**
	 * Map token validation error to deny reason.
	 */
	private mapTokenErrorToDenyReason(error: TokenValidationResult['error']): 'expired' | 'insufficient_scope' | 'unauthorized' | 'rate_limited' | 'invalid_token' | 'schema_violation' {
		switch (error) {
			case 'expired': return 'expired';
			case 'invalid_signature': return 'invalid_token';
			case 'wrong_capability': return 'insufficient_scope';
			case 'wrong_extension': return 'unauthorized';
			case 'revoked': return 'invalid_token';
			case 'malformed': return 'invalid_token';
			default: return 'invalid_token';
		}
	}

	/**
	 * Create an error response.
	 */
	private createErrorResponse(id: string, code: string, message: string): CapabilityResponse {
		return {
			id,
			ok: false,
			error: { code, message },
			audit: { logged: false, requestId: '' }
		};
	}

	/**
	 * Log a capability invocation.
	 */
	private async logCapabilityInvoke(
		extensionId: string,
		capability: string,
		args: unknown,
		result: BrokerResult,
		grantId?: string,
		tokenValid = true
	): Promise<void> {
		const argsHash = createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16);
		const resultHash = createHash('sha256').update(JSON.stringify(result)).digest('hex').slice(0, 16);

		await this.logEvent({
			type: SecurityEventType.CapabilityInvoke,
			timestamp: Date.now(),
			extensionId,
			capability,
			grantId: grantId ?? '',
			argsHash,
			resultHash,
			durationMs: 0,
			tokenValid,
			rateLimited: false
		});
	}

	/**
	 * Log a capability denial.
	 */
	private async logCapabilityDeny(
		extensionId: string,
		capability: string,
		reason: 'expired' | 'insufficient_scope' | 'unauthorized' | 'rate_limited' | 'invalid_token' | 'schema_violation',
		grantId?: string
	): Promise<void> {
		await this.logEvent({
			type: SecurityEventType.CapabilityDeny,
			timestamp: Date.now(),
			extensionId,
			capability,
			reason,
			grantId
		});
	}

	/**
	 * Log a security event.
	 */
	async logEvent(event: AnySecurityEvent): Promise<void> {
		await this.auditLogger.log(event);
		this.emit('securityEvent', event);
	}

	/**
	 * Terminate a Tier 3 extension.
	 */
	async terminateExtension(extensionId: string, reason: string): Promise<void> {
		const session = this.sessions.get(extensionId);
		if (!session) {
			return;
		}

		// Revoke all grants
		for (const grant of session.capabilityGrants.values()) {
			revokeGrant(grant.grantId);
		}

		// Graceful termination
		await session.launcher.terminate(session.pid, 3000);

		// Force kill if still alive
		await session.launcher.forceKill(session.pid);

		// Clean up session
		this.sessions.delete(extensionId);

		// Log termination
		await this.logEvent({
			type: SecurityEventType.ExtensionTerminate,
			timestamp: Date.now(),
			extensionId,
			sandboxKind: session.config.sandboxKind,
			pid: session.pid
		});

		this.emit('extensionTerminated', extensionId, reason);
	}

	/**
	 * Get active extension sessions.
	 */
	getActiveExtensions(): readonly string[] {
		return Array.from(this.sessions.keys());
	}

	/**
	 * Get session info for an extension.
	 */
	getSession(extensionId: string): SandboxSession | undefined {
		return this.sessions.get(extensionId);
	}

	/**
   * Shutdown all extensions and clean up.
   */
	async shutdown(): Promise<void> {
		for (const extensionId of this.sessions.keys()) {
			await this.terminateExtension(extensionId, 'platform_shutdown');
		}
		this.emit('shutdown');
	}
}

/**
 * Default audit logger implementation (file-based, append-only).
 */
export class FileAuditLogger implements ISecurityAuditLogger {
	private readonly logPath: string;
	private readonly hmackey: Buffer;

	constructor(logDirectory: string) {
		this.logPath = resolve(logDirectory, 'security-audit.log');
		this.hmackey = createHash('sha256').update('float-audit-log-key').digest();
	}

	async log(event: AnySecurityEvent): Promise<void> {
		const line = JSON.stringify(event) + '\n';
		const hmac = createHash('sha256').update(this.hmackey).update(line).digest('hex');
		const signedLine = `${hmac} ${line}`;
		await fs.appendFile(this.logPath, signedLine);
	}

	async query(filter: { extensionId?: string; type?: SecurityEventType; from?: number; to?: number; limit?: number }): Promise<AnySecurityEvent[]> {
		const content = await fs.readFile(this.logPath, 'utf8');
		const lines = content.trim().split('\n').filter(Boolean);
		const events: AnySecurityEvent[] = [];

		for (const line of lines) {
			const spaceIndex = line.indexOf(' ');
			if (spaceIndex === -1) continue;

			const hmac = line.slice(0, spaceIndex);
			const json = line.slice(spaceIndex + 1);

			// Verify HMAC
			const expectedHmac = createHash('sha256').update(this.hmackey).update(json + '\n').digest('hex');
			if (hmac !== expectedHmac) {
				continue; // Tampered line
			}

			try {
				const event = JSON.parse(json) as AnySecurityEvent;
				if (filter.extensionId && event.extensionId !== filter.extensionId) continue;
				if (filter.type && event.type !== filter.type) continue;
				if (filter.from && event.timestamp < filter.from) continue;
				if (filter.to && event.timestamp > filter.to) continue;
				events.push(event);
				if (filter.limit && events.length >= filter.limit) break;
			} catch {
				// Skip malformed
			}
		}

		return events.reverse(); // Newest first
	}

	async rotate(): Promise<void> {
		const rotatedPath = this.logPath + '.' + Date.now();
		await fs.rename(this.logPath, rotatedPath);
	}

	async verify(): Promise<{ valid: boolean; errors: string[] }> {
		const content = await fs.readFile(this.logPath, 'utf8');
		const lines = content.trim().split('\n').filter(Boolean);
		const errors: string[] = [];

		for (let i = 0; i < lines.length; i++) {
			const line = lines[i];
			const spaceIndex = line.indexOf(' ');
			if (spaceIndex === -1) {
				errors.push(`Line ${i + 1}: No HMAC separator`);
				continue;
			}

			const hmac = line.slice(0, spaceIndex);
			const json = line.slice(spaceIndex + 1);
			const expectedHmac = createHash('sha256').update(this.hmackey).update(json + '\n').digest('hex');

			if (hmac !== expectedHmac) {
				errors.push(`Line ${i + 1}: HMAC mismatch (tampered)`);
			}
		}

		return { valid: errors.length === 0, errors };
	}
}