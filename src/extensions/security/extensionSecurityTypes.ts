/**
 * FLOAT Extension Security Model — Core Types
 *
 * Defines the trust classification, capability system, and security primitives
 * for the FLOAT-native extension platform.
 */

// Local type definitions to avoid external dependencies
export interface URI {
	toString(): string;
}

export interface ExtensionIdentifier {
	value: string;
}

/**
 * Extension trust tiers — determines isolation level and capability access.
 */
export const enum ExtensionTrustTier {
	/**
	 * Tier 1: Trusted first-party extensions.
	 * Bundled with application, signed, full API access.
	 * Runs in standard extension host (LocalProcess/LocalWebWorker).
	 */
	TrustedFirstParty = 1,

	/**
	 * Tier 2: Locally installed developer extensions.
	 * Developer's own workspace, unsigned, full API access in dev mode.
	 * Runs in standard extension host (LocalProcess/LocalWebWorker).
	 */
	LocalDeveloper = 2,

	/**
	 * Tier 3: Untrusted third-party extensions.
	 * Marketplace, arbitrary publishers, OS-enforced sandbox.
	 * Runs in SandboxedProcess with capability-based IPC only.
	 */
	UntrustedThirdParty = 3
}

/**
 * Extension host kind for sandboxed processes.
 */
export const enum SandboxedExtensionHostKind {
	/** Linux: systemd-run + bwrap + Landlock + seccomp */
	LinuxSystemdBwrap = 10,
	/** Linux: systemd-run + Landlock (no bwrap) */
	LinuxSystemdLandlock = 11,
	/** macOS: sandbox-exec + Seatbelt */
	MacOSSandboxExec = 20,
	/** Windows: Job Object + AppContainer */
	WindowsJobObjectAppContainer = 30,
	/** Windows: Job Object only (no AppContainer) */
	WindowsJobObject = 31
}

/**
 * Capability risk levels — determines consent requirements and audit verbosity.
 */
export const enum CapabilityRisk {
	Low = 1,
	Medium = 2,
	High = 3,
	Critical = 4
}

/**
 * JSON Schema for capability validation.
 */
export interface JSONSchema {
	type: 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null';
	properties?: Record<string, JSONSchema>;
	required?: string[];
	items?: JSONSchema;
	enum?: readonly unknown[];
	const?: unknown;
	pattern?: string;
	format?: string;
	minimum?: number;
	maximum?: number;
	minLength?: number;
	maxLength?: number;
	additionalProperties?: boolean | JSONSchema;
	propertyNames?: JSONSchema;
	maxProperties?: number;
	maxItems?: number;
}

/**
 * Rate limiting configuration.
 */
export interface RateLimit {
	max: number;
	windowMs: number;
	burst?: number;
}

/**
 * Capability definition — declares what an extension can request.
 */
export interface CapabilityDefinition {
	id: string;
	version: number;
	inputSchema: JSONSchema;
	outputSchema?: JSONSchema;
	risk: CapabilityRisk;
	requiresUserConsent: boolean;
	defaultRateLimit?: RateLimit;
	description: string;
}

/**
 * Capability grant — what the user/host has authorized for an extension.
 */
export interface CapabilityGrant {
	capability: string;
	extensionId: string;
	scope: CapabilityScope;
	grantedAt: number;
	expiresAt: number;
	userConsent: boolean;
	rateLimit?: RateLimit;
	grantId: string;
}

/**
 * Scope of a capability grant — varies by capability type.
 */
export interface CapabilityScope {
	paths?: readonly string[];
	hosts?: readonly NetworkHostAllow[];
	commands?: readonly string[];
	formats?: readonly string[];
	[key: string]: unknown;
}

/**
 * Network host allowlist entry.
 */
export interface NetworkHostAllow {
	host: string;
	ports: readonly number[];
	tlsRequired: boolean;
	pinSha256?: string;
}

/**
 * Capability token — short-lived proof of grant for IPC.
 */
export interface CapabilityToken {
	cap: string;
	ext: string;
	grant: string;
	iat: number;
	exp: number;
	nonce: string;
	scopeHash: string;
	sig: string;
}

/**
 * Resource limits for sandboxed extension processes.
 */
export interface ResourceLimits {
	memoryMaxBytes: number;
	cpuQuota: number;
	activationTimeoutMs: number;
	maxProcesses: number;
	maxFileDescriptors: number;
	gpuMemoryMaxBytes: number;
}

/**
 * Default resource limits for Tier 3 extensions.
 */
export const DEFAULT_TIER3_RESOURCE_LIMITS: ResourceLimits = {
	memoryMaxBytes: 512 * 1024 * 1024,
	cpuQuota: 0.5,
	activationTimeoutMs: 10_000,
	maxProcesses: 1,
	maxFileDescriptors: 64,
	gpuMemoryMaxBytes: 0
};

/**
 * Sandbox configuration for a Tier 3 extension.
 */
export interface SandboxConfig {
	extensionId: string;
	trustTier: ExtensionTrustTier.UntrustedThirdParty;
	sandboxKind: SandboxedExtensionHostKind;
	resourceLimits: ResourceLimits;
	capabilities: readonly CapabilityGrant[];
	ipcSocketPath: string;
	entryPoint: string;
	workingDirectory: string;
	globalStoragePath: string;
	tempDirectory: string;
	environment: ReadonlyMap<string, string>;
	enableInspect: boolean;
	scope: CapabilityScope;
}

/**
 * Extension manifest security fields.
 */
export interface ExtensionSecurityManifest {
	capabilities?: Record<string, CapabilityManifestEntry>;
	trustTier?: ExtensionTrustTier;
	requiredPlatform?: {
		linux?: { kernelMin?: string; landlock?: boolean };
		macos?: { versionMin?: string };
		windows?: { buildMin?: number };
	};
	csp?: string;
}

/**
 * Capability entry in extension manifest.
 */
export interface CapabilityManifestEntry {
	justification: string;
	optional?: boolean;
	suggestedScope?: CapabilityScope;
}

/**
 * Security event types for audit logging.
 */
export const enum SecurityEventType {
	ExtensionInstall = 'extension.install',
	ExtensionActivate = 'extension.activate',
	ExtensionTerminate = 'extension.terminate',
	ExtensionCrash = 'extension.crash',
	CapabilityInvoke = 'capability.invoke',
	CapabilityDeny = 'capability.deny',
	FilesystemAccess = 'fs.access',
	NetworkConnect = 'net.connect',
	ResourceExhaust = 'resource.exhaust',
	TokenValidationFail = 'token.validation.fail',
	SandboxEscapeAttempt = 'sandbox.escape.attempt'
}

/**
 * Base security event.
 */
export interface SecurityEvent {
	type: SecurityEventType;
	timestamp: number;
	extensionId: string;
	sandboxKind?: SandboxedExtensionHostKind;
	pid?: number;
}

/**
 * Capability invocation event.
 */
export interface CapabilityInvokeEvent extends SecurityEvent {
	type: SecurityEventType.CapabilityInvoke;
	capability: string;
	grantId: string;
	argsHash: string;
	resultHash: string;
	durationMs: number;
	tokenValid: boolean;
	rateLimited: boolean;
}

/**
 * Capability denial event.
 */
export interface CapabilityDenyEvent extends SecurityEvent {
	type: SecurityEventType.CapabilityDeny;
	capability: string;
	reason: 'expired' | 'insufficient_scope' | 'unauthorized' | 'rate_limited' | 'invalid_token' | 'schema_violation';
	grantId?: string;
}

/**
 * Filesystem access event.
 */
export interface FilesystemAccessEvent extends SecurityEvent {
	type: SecurityEventType.FilesystemAccess;
	path: string;
	operation: 'read' | 'write' | 'list' | 'stat';
	granted: boolean;
	grantId?: string;
	resolvedPath: string;
}

/**
 * Network connection event.
 */
export interface NetworkConnectEvent extends SecurityEvent {
	type: SecurityEventType.NetworkConnect;
	host: string;
	port: number;
	tls: boolean;
	allowed: boolean;
	grantId?: string;
}

/**
 * Resource exhaustion event.
 */
export interface ResourceExhaustEvent extends SecurityEvent {
	type: SecurityEventType.ResourceExhaust;
	resource: 'memory' | 'cpu' | 'processes' | 'fds' | 'wall_time';
	limit: number;
	current: number;
	actionTaken: 'throttle' | 'kill' | 'warn';
}

/**
 * Extension crash event.
 */
export interface ExtensionCrashEvent extends SecurityEvent {
	type: SecurityEventType.ExtensionCrash;
	exitCode: number | null;
	signal: string | null;
	stackTraceHash?: string;
	minidumpRef?: string;
}

/**
 * Union of all security events.
 */
export type AnySecurityEvent =
	| SecurityEvent
	| CapabilityInvokeEvent
	| CapabilityDenyEvent
	| FilesystemAccessEvent
	| NetworkConnectEvent
	| ResourceExhaustEvent
	| ExtensionCrashEvent;

/**
 * Capability RPC request message.
 */
export interface CapabilityRequest {
	id: string;
	cap: string;
	token: string;
	args: unknown;
	deadline: number;
}

/**
 * Capability RPC response message.
 */
export interface CapabilityResponse {
	id: string;
	ok: boolean;
	result?: unknown;
	error?: {
		code: string;
		message: string;
		details?: unknown;
	};
	audit: {
		logged: boolean;
		requestId: string;
	};
}

/**
 * IPC message envelope.
 */
export interface IpcMessage {
	type: IpcMessageType;
	payload: CapabilityRequest | CapabilityResponse | SecurityEvent | ExtensionInitData;
	sequence: number;
}

/**
 * IPC message types.
 */
export const enum IpcMessageType {
	CapabilityRequest = 1,
	CapabilityResponse = 2,
	SecurityEvent = 3,
	ExtensionInit = 4,
	ExtensionTerminate = 5,
	Heartbeat = 6
}

/**
 * Initial data sent to sandboxed extension on startup.
 */
export interface ExtensionInitData {
	extensionId: string;
	capabilities: readonly CapabilityGrant[];
	workspaceRoot?: string;
	globalStoragePath: string;
	tempDirectory: string;
	resourceLimits: ResourceLimits;
	nonce: string;
}

/**
 * Result of sandbox launch.
 */
export interface SandboxLaunchResult {
	success: boolean;
	pid?: number;
	ipcSocketPath?: string;
	error?: string;
}

/**
 * Interface for platform-specific sandbox launcher.
 */
export interface ISandboxLauncher {
	launch(config: SandboxConfig): Promise<SandboxLaunchResult>;
	terminate(pid: number, gracePeriodMs: number): Promise<void>;
	forceKill(pid: number): Promise<void>;
	checkSupport(): Promise<{ supported: boolean; reason?: string }>;
	getResourceUsage(pid: number): Promise<ResourceUsage | null>;
}

/**
 * Resource usage snapshot.
 */
export interface ResourceUsage {
	memoryRssBytes: number;
	cpuTimeMs: number;
	processCount: number;
	fdCount: number;
	uptimeMs: number;
}

/**
 * Capability broker interface (host-side).
 */
export interface ICapabilityBroker {
	execute(grant: CapabilityGrant, args: unknown, token: string): Promise<BrokerResult>;
	validateArgs(capability: string, args: unknown): ValidationResult;
	getCapability(capability: string): CapabilityDefinition | undefined;
}

/**
 * Broker execution result.
 */
export interface BrokerResult {
	ok: boolean;
	result?: unknown;
	error?: {
		code: string;
		message: string;
	};
}

/**
 * Schema validation result.
 */
export interface ValidationResult {
	valid: boolean;
	errors?: readonly ValidationError[];
}

/**
 * Validation error detail.
 */
export interface ValidationError {
	path: string;
	message: string;
	expected?: string;
	actual?: string;
}

/**
 * Filesystem broker — handles all FS operations for sandboxed extensions.
 */
export interface IFilesystemBroker extends ICapabilityBroker {
	readFile(grant: CapabilityGrant, args: { path: string; encoding?: 'utf8' | 'base64' | 'binary' }): Promise<BrokerResult>;
	writeFile(grant: CapabilityGrant, args: { path: string; content: string | Uint8Array; encoding?: 'utf8' | 'base64' | 'binary'; mode?: number; createDirs?: boolean }): Promise<BrokerResult>;
	listDirectory(grant: CapabilityGrant, args: { path: string; recursive?: boolean; includeFiles?: boolean; includeDirs?: boolean }): Promise<BrokerResult>;
	stat(grant: CapabilityGrant, args: { path: string }): Promise<BrokerResult>;
	resolvePath(grant: CapabilityGrant, requestedPath: string): Promise<{ ok: boolean; resolvedPath?: string; error?: string }>;
}

/**
 * Network broker — handles all network operations for sandboxed extensions.
 */
export interface INetworkBroker extends ICapabilityBroker {
	request(grant: CapabilityGrant, options: NetworkRequestOptions): Promise<BrokerResult>;
	isAllowed(host: string, port: number, tls: boolean, grant: CapabilityGrant): boolean;
}

/**
 * Network request options for broker.
 */
export interface NetworkRequestOptions {
	method: string;
	url: string;
	headers?: Record<string, string>;
	body?: Uint8Array | string;
	timeoutMs?: number;
	followRedirects?: boolean;
	maxResponseSize?: number;
}

/**
 * Token validator — verifies capability tokens.
 */
export interface ITokenValidator {
	validate(token: string, expectedCapability: string, expectedExtensionId: string): Promise<TokenValidationResult>;
	createToken(grant: CapabilityGrant, nonce: string): string;
	revokeGrant(grantId: string): void;
	rotateKey(): Promise<void>;
}

/**
 * Token validation result.
 */
export interface TokenValidationResult {
	valid: boolean;
	grant?: CapabilityGrant;
	error?: 'expired' | 'invalid_signature' | 'wrong_capability' | 'wrong_extension' | 'revoked' | 'malformed';
}

/**
 * Security audit logger — append-only, signed logs.
 */
export interface ISecurityAuditLogger {
	log(event: AnySecurityEvent): Promise<void>;
	query(filter: AuditQueryFilter): Promise<AnySecurityEvent[]>;
	rotate(): Promise<void>;
	verify(): Promise<{ valid: boolean; errors: string[] }>;
}

/**
 * Audit query filter.
 */
export interface AuditQueryFilter {
	extensionId?: string;
	type?: SecurityEventType;
	from?: number;
	to?: number;
	limit?: number;
}