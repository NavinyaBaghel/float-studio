/**
 * FLOAT Extension Security — Sandboxed Extension Runtime
 *
 * This runs INSIDE the sandboxed extension process.
 * It provides a minimal API surface and communicates with the host
 * via capability-based IPC over a Unix domain socket / named pipe.
 *
 * NO ambient authority: no fs, net, child_process, crypto (secrets), etc.
 */

import { createConnection, Socket } from 'node:net';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import {
	CapabilityRequest,
	CapabilityResponse,
	IpcMessage,
	IpcMessageType,
	ExtensionInitData,
	CapabilityGrant,
	ResourceLimits,
	SecurityEvent,
	SecurityEventType
} from '../extensionSecurityTypes.js';

// Global state (minimal)
let ipcSocket: Socket | null = null;
let initData: ExtensionInitData | null = null;
let messageId = 0;
const pendingRequests = new Map<string, { resolve: (v: CapabilityResponse) => void; reject: (e: Error) => void; timeout: NodeJS.Timeout }>();
let isReady = false;
let isTerminating = false;

/**
 * Initialize the sandboxed extension runtime.
 * Called automatically when the sandbox process starts.
 */
export async function initializeExtensionRuntime(): Promise<void> {
	// Read configuration from environment
	const extensionId = process.env.FLOAT_EXTENSION_ID;
	const ipcSocketPath = process.env.FLOAT_IPC_SOCKET;
	const globalStoragePath = process.env.FLOAT_GLOBAL_STORAGE || '/tmp/float-global-storage';
	const tempDirectory = process.env.FLOAT_TEMP_DIR || '/tmp/float-temp';
	const resourceLimitsStr = process.env.FLOAT_RESOURCE_LIMITS;
	const landlockRulesStr = process.env.FLOAT_LANDLOCK_RULES;

	if (!extensionId || !ipcSocketPath) {
		console.error('[Sandbox] Missing required environment variables');
		process.exit(1);
	}

	// Parse resource limits
	let resourceLimits: ResourceLimits;
	try {
		resourceLimits = JSON.parse(resourceLimitsStr || '{}');
	} catch {
		resourceLimits = {} as ResourceLimits;
	}

	// Apply Landlock rules if provided (Linux)
	if (landlockRulesStr && process.platform === 'linux') {
		await applyLandlockRules(landlockRulesStr);
	}

	// Initialize initData
	initData = {
		extensionId,
		capabilities: [], // Will be received from host
		workspaceRoot: process.cwd(),
		globalStoragePath,
		tempDirectory,
		resourceLimits,
		nonce: randomUUID()
	};

	// Connect to host IPC
	await connectToHost(ipcSocketPath);

	// Signal ready to host
	sendMessage({
		type: IpcMessageType.ExtensionInit,
		payload: initData,
		sequence: 0
	});

	isReady = true;

	// Handle process signals
	process.on('SIGTERM', () => terminate('SIGTERM'));
	process.on('SIGINT', () => terminate('SIGINT'));

	// Prevent exit
	process.stdin.resume();
}

/**
 * Connect to host via IPC socket.
 */
function connectToHost(socketPath: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const socket = createConnection(socketPath);
		ipcSocket = socket;

		let buffer = Buffer.alloc(0);

		socket.on('data', (chunk) => {
			buffer = Buffer.concat([buffer, chunk]);
			processBuffer();
		});

		socket.on('connect', () => {
			console.log('[Sandbox] Connected to host IPC');
			resolve();
		});

		socket.on('error', (err) => {
			console.error('[Sandbox] IPC connection error:', err);
			reject(err);
		});

		socket.on('close', () => {
			console.log('[Sandbox] IPC connection closed');
			if (!isTerminating) {
				process.exit(1);
			}
		});

		function processBuffer(): void {
			while (buffer.length >= 5) { // 4 bytes length + 1 byte type
				const msgLength = buffer.readUInt32LE(0);
				if (buffer.length < 5 + msgLength) {
					break; // Wait for more data
				}

				const msgType = buffer.readUInt8(4);
				const payload = buffer.slice(5, 5 + msgLength);
				buffer = buffer.slice(5 + msgLength);

				try {
					const message: IpcMessage = JSON.parse(payload.toString('utf8'));
					handleMessage(message);
				} catch (err) {
					console.error('[Sandbox] Failed to parse message:', err);
				}
			}
		}
	});
}

/**
 * Send a message to the host.
 */
function sendMessage(message: IpcMessage): void {
	if (!ipcSocket || ipcSocket.destroyed) {
		return;
	}

	const payload = Buffer.from(JSON.stringify(message), 'utf8');
	const length = Buffer.alloc(4);
	length.writeUInt32LE(payload.length, 0);
	const typeByte = Buffer.alloc(1);
	typeByte.writeUInt8(message.type, 0);

	ipcSocket.write(Buffer.concat([length, typeByte, payload]));
}

/**
 * Handle incoming message from host.
 */
function handleMessage(message: IpcMessage): void {
	switch (message.type) {
		case IpcMessageType.CapabilityResponse:
			handleCapabilityResponse(message.payload as CapabilityResponse);
			break;
		case IpcMessageType.ExtensionTerminate:
			terminate('host_request');
			break;
		case IpcMessageType.Heartbeat:
			// Respond to heartbeat
			sendMessage({
				type: IpcMessageType.Heartbeat,
				payload: { pong: true } as unknown as CapabilityResponse,
				sequence: message.sequence
			});
			break;
		case IpcMessageType.SecurityEvent:
			// Host sending security event to extension (for logging)
			break;
		default:
			console.warn('[Sandbox] Unknown message type:', message.type);
	}
}

/**
 * Handle capability response from host.
 */
function handleCapabilityResponse(response: CapabilityResponse): void {
	const pending = pendingRequests.get(response.id);
	if (!pending) {
		console.warn('[Sandbox] Received response for unknown request:', response.id);
		return;
	}

	clearTimeout(pending.timeout);
	pendingRequests.delete(response.id);

	if (response.ok) {
		pending.resolve(response);
	} else {
		pending.reject(new Error(response.error?.message ?? 'Capability request failed'));
	}
}

/**
 * Invoke a capability on the host.
 */
export async function invokeCapability<T = unknown>(
	capability: string,
	args: unknown,
	token: string,
	deadlineMs = 30_000
): Promise<T> {
	if (!isReady) {
		throw new Error('Sandbox not initialized');
	}

	const requestId = randomUUID();
	const request: CapabilityRequest = {
		id: requestId,
		cap: capability,
		token,
		args,
		deadline: Date.now() + deadlineMs
	};

	return new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			pendingRequests.delete(requestId);
			reject(new Error('Capability request timeout'));
		}, deadlineMs);

		pendingRequests.set(requestId, { resolve: resolve as any, reject, timeout });

		sendMessage({
			type: IpcMessageType.CapabilityRequest,
			payload: request,
			sequence: ++messageId
		});
	});
}

/**
 * Get the capability grants from host (sent during init).
 */
export function getCapabilityGrants(): ReadonlyMap<string, CapabilityGrant> {
	const grants = new Map<string, CapabilityGrant>();
	if (initData?.capabilities) {
		for (const grant of initData.capabilities) {
			grants.set(grant.capability, grant);
		}
	}
	return grants;
}

/**
 * Get the nonce for token derivation.
 */
export function getNonce(): string {
	return initData?.nonce ?? '';
}

/**
 * Get resource limits.
 */
export function getResourceLimits(): ResourceLimits {
	return initData?.resourceLimits ?? {} as ResourceLimits;
}

/**
 * Terminate the sandbox process.
 */
function terminate(reason: string): void {
	isTerminating = true;
	console.log('[Sandbox] Terminating:', reason);

	// Reject all pending requests
	for (const [, pending] of pendingRequests) {
		clearTimeout(pending.timeout);
		pending.reject(new Error(`Sandbox terminating: ${reason}`));
	}
	pendingRequests.clear();

	// Close IPC
	if (ipcSocket) {
		ipcSocket.destroy();
		ipcSocket = null;
	}

	// Exit
	process.exit(0);
}

/**
 * Apply Landlock rules (Linux only).
 */
async function applyLandlockRules(rulesJson: string): Promise<void> {
	// This would use a native Node.js addon to apply Landlock rules
	// For now, we log and continue
	console.log('[Sandbox] Landlock rules:', rulesJson);

	// In production:
	// const landlock = require('node-landlock');
	// const ruleset = landlock.createRuleset();
	// for (const rule of JSON.parse(rulesJson)) {
	//   ruleset.addRule(rule.type, rule.path);
	// }
	// ruleset.enforce();
}

/**
 * Extension API — what extensions can import and use.
 * This is the ONLY API surface available to sandboxed extensions.
 */
export const extensionAPI = {
	/**
	 * Invoke a host capability.
	 */
	invokeCapability,

	/**
	 * Get granted capabilities.
	 */
	getCapabilityGrants,

	/**
	 * Get resource limits.
	 */
	getResourceLimits,

	/**
	 * Log a security event (sent to host for audit).
	 */
	logSecurityEvent(event: Omit<SecurityEvent, 'timestamp' | 'extensionId'>): void {
		if (!initData) return;
		sendMessage({
			type: IpcMessageType.SecurityEvent,
			payload: {
				...event,
				timestamp: Date.now(),
				extensionId: initData.extensionId
			},
			sequence: ++messageId
		});
	},

	/**
	 * Get extension ID.
	 */
	getExtensionId(): string {
		return initData?.extensionId ?? '';
	},

	/**
	 * Get global storage path (extension's isolated SQLite).
	 */
	getGlobalStoragePath(): string {
		return initData?.globalStoragePath ?? '';
	},

	/**
	 * Get temp directory.
	 */
	getTempDirectory(): string {
		return initData?.tempDirectory ?? '';
	},

	/**
	 * Get workspace root.
	 */
	getWorkspaceRoot(): string {
		return initData?.workspaceRoot ?? '';
	}
};

/**
 * Block all dangerous globals.
 * This runs before any extension code loads.
 */
function blockDangerousGlobals(): void {
	// Block Node.js built-ins that provide ambient authority
	const blockedModules = [
		'fs', 'fs/promises', 'net', 'tls', 'http', 'https', 'http2',
		'child_process', 'worker_threads', 'cluster',
		'crypto', 'dns', 'os', 'path', 'process',
		'module', 'vm', 'v8', 'perf_hooks', 'inspector',
		'readline', 'repl', 'stream', 'string_decoder',
		'sys', 'timers', 'tty', 'url', 'util', 'zlib'
	];

	for (const mod of blockedModules) {
		try {
			require.cache[require.resolve(mod)] = {
				exports: createBlockedModule(mod),
				id: mod,
				filename: mod,
				loaded: true,
				parent: null,
				children: [],
				paths: [],
				require: require
			} as unknown as NodeModule;
		} catch {
			// Module not loaded yet
		}
	}

	// Block global properties
	const blockedGlobals = [
		'process', 'global', 'globalThis', 'Buffer',
		'require', 'module', 'exports', '__dirname', '__filename',
		'setTimeout', 'setInterval', 'setImmediate',
		'clearTimeout', 'clearInterval', 'clearImmediate',
		'queueMicrotask', 'fetch', 'WebSocket', 'EventSource',
		'XMLHttpRequest', 'FormData', 'Blob', 'File',
		'crypto', 'performance', 'console'
	];

	for (const prop of blockedGlobals) {
		try {
			Object.defineProperty(globalThis, prop, {
				value: undefined,
				writable: false,
				configurable: false
			});
		} catch {
			// Already defined or not configurable
		}
	}

	// Provide safe console (only log/warn/error)
	const safeConsole = {
		log: (...args: any[]) => sendLog('log', args),
		warn: (...args: any[]) => sendLog('warn', args),
		error: (...args: any[]) => sendLog('error', args),
		info: (...args: any[]) => sendLog('info', args),
		debug: (...args: any[]) => sendLog('debug', args),
		trace: (...args: any[]) => sendLog('trace', args)
	};

	Object.defineProperty(globalThis, 'console', {
		value: safeConsole,
		writable: false,
		configurable: false
	});
}

function createBlockedModule(name: string): any {
	const proxy = new Proxy({}, {
		get() {
			throw new Error(`Module '${name}' is not available in sandboxed extensions. Use capability-based APIs instead.`);
		}
	});
	return proxy;
}

function sendLog(level: string, args: any[]): void {
	sendMessage({
		type: IpcMessageType.SecurityEvent,
		payload: {
			type: SecurityEventType.CapabilityInvoke,
			timestamp: Date.now(),
			extensionId: initData?.extensionId ?? '',
			capability: `console.${level}`,
			grantId: '',
			argsHash: createHash('sha256').update(JSON.stringify(args)).digest('hex').slice(0, 16),
			resultHash: '',
			durationMs: 0,
			tokenValid: true,
			rateLimited: false
		} as SecurityEvent & { capability: string },
		sequence: ++messageId
	});
}

// Import crypto for hash
import { createHash } from 'node:crypto';

// Initialize blocking immediately
blockDangerousGlobals();

// Export for extension use
export default extensionAPI;