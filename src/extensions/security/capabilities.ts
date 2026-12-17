/**
 * FLOAT Extension Security — Core Capability Definitions
 *
 * Defines all built-in capabilities that the host provides.
 * Extensions declare required capabilities in their manifest.
 */

import { isAbsolute, relative, resolve, sep } from 'node:path';
import {
	CapabilityDefinition,
	CapabilityRisk,
	CapabilityScope,
	JSONSchema,
	RateLimit,
	NetworkHostAllow,
	ValidationResult,
	ValidationError,
	CapabilityGrant
} from './extensionSecurityTypes.js';

/**
 * All built-in capability definitions.
 * These are host-defined and cannot be extended by extensions.
 */
export const BUILTIN_CAPABILITIES: ReadonlyMap<string, CapabilityDefinition> = new Map([
	[
		'fs.read',
		{
			id: 'fs.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 100, windowMs: 60_000 },
			description: 'Read files from explicitly granted paths',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 },
					encoding: { type: 'string', enum: ['utf8', 'base64', 'binary'] }
				},
				required: ['path'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string' },
					mime: { type: 'string' },
					size: { type: 'number' }
				},
				required: ['content', 'mime', 'size'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'fs.write',
		{
			id: 'fs.write',
			version: 1,
			risk: CapabilityRisk.High,
			requiresUserConsent: true,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Write files to explicitly granted paths',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 },
					content: { type: 'string' },
					encoding: { type: 'string', enum: ['utf8', 'base64', 'binary'] },
					mode: { type: 'number', minimum: 0, maximum: 511 },
					createDirs: { type: 'boolean' }
				},
				required: ['path', 'content'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					written: { type: 'number' },
					path: { type: 'string' }
				},
				required: ['written', 'path'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'fs.list',
		{
			id: 'fs.list',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 200, windowMs: 60_000 },
			description: 'List directory contents (granted paths only)',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 },
					recursive: { type: 'boolean' },
					includeFiles: { type: 'boolean' },
					includeDirs: { type: 'boolean' }
				},
				required: ['path'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					entries: {
						type: 'array',
						items: {
							type: 'object',
							properties: {
								name: { type: 'string' },
								type: { type: 'string', enum: ['file', 'directory', 'symlink'] },
								size: { type: 'number' },
								mtime: { type: 'number' }
							},
							required: ['name', 'type'],
							additionalProperties: false
						}
					}
				},
				required: ['entries'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'fs.stat',
		{
			id: 'fs.stat',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 200, windowMs: 60_000 },
			description: 'Get file metadata (granted paths only)',
			inputSchema: {
				type: 'object',
				properties: {
					path: { type: 'string', minLength: 1 }
				},
				required: ['path'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['file', 'directory', 'symlink', 'unknown'] },
					size: { type: 'number' },
					mtime: { type: 'number' },
					ctime: { type: 'number' },
					mode: { type: 'number' }
				},
				required: ['type', 'size', 'mtime', 'ctime', 'mode'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'net.connect',
		{
			id: 'net.connect',
			version: 1,
			risk: CapabilityRisk.High,
			requiresUserConsent: true,
			defaultRateLimit: { max: 30, windowMs: 60_000 },
			description: 'Make outbound network connections to allowlisted hosts',
			inputSchema: {
				type: 'object',
				properties: {
					method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] },
					url: { type: 'string', format: 'uri', pattern: '^https?://' },
					headers: {
						type: 'object',
						propertyNames: { type: 'string', pattern: "^[!#$%&'*+\\-.^_\`|~0-9A-Za-z]+$" },
						additionalProperties: { type: 'string', pattern: '^[^\\u0000-\\u0008\\u000A-\\u001F\\u007F]*
					body: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 120_000 },
					followRedirects: { type: 'boolean' },
					maxResponseSize: { type: 'number', minimum: 1024, maximum: 50 * 1024 * 1024 }
				},
				required: ['method', 'url'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					status: { type: 'number', minimum: 100, maximum: 599 },
					statusText: { type: 'string' },
					headers: {
						type: 'object',
						additionalProperties: { type: 'string' }
					},
					body: { type: 'string' },
					size: { type: 'number' }
				},
				required: ['status', 'statusText', 'headers', 'body', 'size'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'net.listen',
		{
			id: 'net.listen',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 1, windowMs: 3600_000 },
			description: 'Create inbound network listener (rarely granted)',
			inputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number', minimum: 1024, maximum: 65535 },
					host: { type: 'string', pattern: '^(0\\.0\\.0\\.0|127\\.0\\.0\\.1|::1|::)$' },
					tls: { type: 'boolean' }
				},
				required: ['port'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number' },
					host: { type: 'string' }
				},
				required: ['port', 'host'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'shell.exec',
		{
			id: 'shell.exec',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 5, windowMs: 60_000 },
			description: 'Execute a command via host broker (not in sandbox)',
			inputSchema: {
				type: 'object',
				properties: {
					command: { type: 'string', minLength: 1, pattern: '^[^/\\\\]+
					args: {
						type: 'array',
						items: { type: 'string' },
						maxItems: 20
					},
					env: {
						type: 'object',
						additionalProperties: { type: 'string' },
						maxProperties: 20
					},
					cwd: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 300_000 },
					maxOutputSize: { type: 'number', minimum: 1024, maximum: 10 * 1024 * 1024 }
				},
				required: ['command'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					exitCode: { type: 'number' },
					stdout: { type: 'string' },
					stderr: { type: 'string' },
					timedOut: { type: 'boolean' }
				},
				required: ['exitCode', 'stdout', 'stderr', 'timedOut'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.read',
		{
			id: 'clipboard.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 20, windowMs: 60_000 },
			description: 'Read clipboard contents',
			inputSchema: {
				type: 'object',
				properties: {
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string' },
					format: { type: 'string' }
				},
				required: ['content', 'format'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.write',
		{
			id: 'clipboard.write',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Write to clipboard',
			inputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string', minLength: 1 },
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				required: ['content'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					written: { type: 'boolean' }
				},
				required: ['written'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'window.create',
		{
			id: 'window.create',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 10, windowMs: 60_000 },
			description: 'Create UI windows or webviews',
			inputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['webview', 'panel', 'dialog'] },
					title: { type: 'string', minLength: 1, maxLength: 200 },
					html: { type: 'string' },
					url: { type: 'string', format: 'uri' },
					width: { type: 'number', minimum: 200, maximum: 4000 },
					height: { type: 'number', minimum: 200, maximum: 4000 },
					modal: { type: 'boolean' }
				},
				required: ['type', 'title'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					windowId: { type: 'string' }
				},
				required: ['windowId'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'workspace.read',
		{
			id: 'workspace.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Read workspace metadata (not file contents)',
			inputSchema: {
				type: 'object',
				properties: {
					includes: {
						type: 'array',
						items: { type: 'string', enum: ['folders', 'settings', 'tasks', 'launch', 'extensions'] }
					}
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					folders: { type: 'array' },
					settings: { type: 'object' },
					tasks: { type: 'array' },
					launch: { type: 'array' },
					extensions: { type: 'array' }
				},
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'extension.install',
		{
			id: 'extension.install',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 2, windowMs: 3600_000 },
			description: 'Install other extensions (marketplace)',
			inputSchema: {
				type: 'object',
				properties: {
					extensionId: { type: 'string', pattern: '^[a-z0-9-]+\\.[a-z0-9-]+$' },
					version: { type: 'string' }
				},
				required: ['extensionId'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					installed: { type: 'boolean' },
					extensionId: { type: 'string' },
					version: { type: 'string' }
				},
				required: ['installed', 'extensionId', 'version'],
				additionalProperties: false
			} as JSONSchema
		}
	]
]);

/**
 * Get a capability definition by ID.
 */
export function getCapabilityDefinition(id: string): CapabilityDefinition | undefined {
	return BUILTIN_CAPABILITIES.get(id);
}

/**
 * Check if a capability ID is valid (built-in).
 */
export function isValidCapability(id: string): boolean {
	return BUILTIN_CAPABILITIES.has(id);
}

/**
 * Get all capability IDs.
 */
export function getAllCapabilityIds(): readonly string[] {
	return Array.from(BUILTIN_CAPABILITIES.keys());
}

/**
 * Get capabilities by risk level.
 */
export function getCapabilitiesByRisk(risk: CapabilityRisk): readonly CapabilityDefinition[] {
	return Array.from(BUILTIN_CAPABILITIES.values()).filter(c => c.risk === risk);
}

/**
 * Validate a scope against a capability's requirements.
 * Returns normalized scope or throws if invalid.
 */
export function normalizeScope(capabilityId: string, scope: CapabilityScope): CapabilityScope {
	const capability = getCapabilityDefinition(capabilityId);
	if (!capability) {
		throw new Error(`Unknown capability: ${capabilityId}`);
	}

	switch (capabilityId) {
		case 'fs.read':
		case 'fs.write':
		case 'fs.list':
		case 'fs.stat':
			return normalizeFsScope(scope);
		case 'net.connect':
		case 'net.listen':
			return normalizeNetworkScope(scope);
		case 'shell.exec':
			return normalizeShellScope(scope);
		case 'clipboard.read':
		case 'clipboard.write':
			return normalizeClipboardScope(scope);
		default:
			return scope;
	}
}

/**
 * Normalize filesystem scope — ensure paths are absolute and valid.
 */
function normalizeFsScope(scope: CapabilityScope): CapabilityScope {
	const paths = scope.paths ?? [];
	const normalized = paths.map(p => {
		if (!p.startsWith('/') && !p.startsWith('workspace:') && !p.startsWith('config:') && !p.startsWith('temp:')) {
			throw new Error(`Filesystem scope path must be absolute or workspace/config/temp-relative: ${p}`);
		}
		return p;
	});
	return { ...scope, paths: normalized };
}

/**
 * Normalize network scope — validate host patterns and ports.
 */
function normalizeNetworkScope(scope: CapabilityScope): CapabilityScope {
	const hosts = scope.hosts ?? [];
	const normalized = hosts.map(h => {
		if (!h.host || typeof h.host !== 'string') {
			throw new Error('Network scope host is required');
		}
		if (h.host.includes('*')) {
			const parts = h.host.split('.');
			if (parts[0] !== '*') {
				throw new Error('Wildcard only allowed in leftmost label (e.g., "*.example.com")');
			}
		}
		if (!h.ports || h.ports.length === 0) {
			throw new Error('Network scope requires at least one port');
		}
		for (const port of h.ports) {
			if (port < 1 || port > 65535) {
				throw new Error(`Invalid port: ${port}`);
			}
		}
		return {
			...h,
			tlsRequired: h.tlsRequired ?? true
		};
	});
	return { ...scope, hosts: normalized };
}

/**
 * Normalize shell scope — validate allowed commands.
 */
function normalizeShellScope(scope: CapabilityScope): CapabilityScope {
	const commands = scope.commands ?? [];
	for (const cmd of commands) {
		if (!cmd || typeof cmd !== 'string') {
			throw new Error('Shell scope command must be non-empty string');
		}
		if (cmd.includes('/') || cmd.includes('\\')) {
			throw new Error(`Shell command must be basename only: ${cmd}`);
		}
	}
	return { ...scope, commands };
}

/**
 * Normalize clipboard scope.
 */
function normalizeClipboardScope(scope: CapabilityScope): CapabilityScope {
	const formats = scope.formats ?? ['text'];
	const validFormats = ['text', 'html', 'rtf'];
	for (const fmt of formats) {
		if (!validFormats.includes(fmt)) {
			throw new Error(`Invalid clipboard format: ${fmt}`);
		}
	}
	return { ...scope, formats };
}

/**
 * Check if a path is within granted filesystem scope.
 */
export interface FilesystemGrantRoots {
	workspaceRoot?: string;
	configRoot?: string;
	tempRoot?: string;
}

/**
 * Check whether a normalized target is contained by a granted path.
 * Comparisons use path boundaries rather than raw string prefixes.
 */
export function isPathGranted(
	grant: CapabilityScope,
	requestedPath: string,
	roots: FilesystemGrantRoots = {}
): boolean {
	if (!requestedPath || requestedPath.includes('\0')) return false;
	const requested = resolve(requestedPath);
	const aliases = {
		workspace: resolve(roots.workspaceRoot ?? '/workspace'),
		config: resolve(roots.configRoot ?? '/config'),
		temp: resolve(roots.tempRoot ?? '/tmp')
	};
	const within = (rootPath: string, targetPath: string): boolean => {
		const root = resolve(rootPath);
		const target = resolve(targetPath);
		const rel = relative(root, target);
		return rel === '' || (rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel));
	};

	for (const granted of grant.paths ?? []) {
		if (granted === 'workspace:*' || granted === 'workspace:write') {
			if (within(aliases.workspace, requested)) return true;
			continue;
		}
		if (granted === 'config:*') {
			if (within(aliases.config, requested)) return true;
			continue;
		}
		if (granted === 'temp:*') {
			if (within(aliases.temp, requested)) return true;
			continue;
		}
		if (granted.startsWith('workspace:') || granted.startsWith('config:') || granted.startsWith('temp:')) {
			const separator = granted.indexOf(':');
			const alias = granted.slice(0, separator) as keyof typeof aliases;
			const tail = granted.slice(separator + 1).replace(/^[/\\]+/, '');
			if (within(resolve(aliases[alias], tail), requested)) return true;
			continue;
		}
		if (granted.endsWith('*')) {
			const prefix = resolve(granted.slice(0, -1));
			if (requested.startsWith(prefix) && (requested.length === prefix.length || prefix.endsWith(sep) || requested[prefix.length] === sep || prefix.endsWith('-'))) {
				return true;
			}
			continue;
		}
		if (within(granted, requested)) return true;
	}
	return false;
}

/**
 * Check if a host:port is within granted network scope.
 */
export function isHostGranted(grant: CapabilityScope, host: string, port: number, tls: boolean): boolean {
	const hosts = grant.hosts ?? [];
	for (const allowed of hosts) {
		if (matchHostPattern(allowed.host, host)) {
			if (allowed.ports.includes(port)) {
				if (allowed.tlsRequired && !tls) {
					continue;
				}
				return true;
			}
		}
	}
	return false;
}

/**
 * Match host against pattern (supports *.example.com).
 */
function matchHostPattern(pattern: string, host: string): boolean {
	if (pattern === host) {
		return true;
	}
	if (pattern.startsWith('*.')) {
		const suffix = pattern.slice(1);
		return host.endsWith(suffix) && host !== suffix.slice(1);
	}
	return false;
}

/**
 * Validate a value against a JSON schema (simplified).
 */
export function validateAgainstSchema(value: unknown, schema: JSONSchema): ValidationResult {
	const errors: ValidationError[] = [];

	function check(v: unknown, s: JSONSchema, path: string): void {
		if (s.type === 'object') {
			if (typeof v !== 'object' || v === null || Array.isArray(v)) {
				errors.push({ path, message: 'Expected object', expected: 'object', actual: typeof v });
				return;
			}
			const obj = v as Record<string, unknown>;
			if (s.maxProperties !== undefined && Object.keys(obj).length > s.maxProperties) {
				errors.push({ path, message: \`Too many properties (max \${s.maxProperties})\`, expected: \`<=\${s.maxProperties}\`, actual: String(Object.keys(obj).length) });
			}
			if (s.required) {
				for (const req of s.required) {
					if (!(req in obj)) {
						errors.push({ path: \`\${path}.\${req}\`, message: 'Required property missing', expected: req, actual: 'undefined' });
					}
				}
			}
			if (s.properties) {
				for (const [key, propSchema] of Object.entries(s.properties)) {
					if (key in obj) check(obj[key], propSchema, \`\${path}.\${key}\`);
				}
			}
			const allowedKeys = new Set([...(s.required ?? []), ...Object.keys(s.properties ?? {})]);
			for (const [key, propertyValue] of Object.entries(obj)) {
				if (s.propertyNames) check(key, s.propertyNames, \`\${path}.[key:\${key}]\`);
				if (allowedKeys.has(key)) continue;
				if (s.additionalProperties === false) {
					errors.push({ path: \`\${path}.\${key}\`, message: 'Additional properties not allowed', expected: 'allowed keys only', actual: key });
				} else if (s.additionalProperties && typeof s.additionalProperties === 'object') {
					check(propertyValue, s.additionalProperties, \`\${path}.\${key}\`);
				}
			}
		} else if (s.type === 'array') {
			if (!Array.isArray(v)) {
				errors.push({ path, message: 'Expected array', expected: 'array', actual: typeof v });
				return;
			}
			if (s.maxItems !== undefined && v.length > s.maxItems) {
				errors.push({ path, message: `Too many items (max ${s.maxItems})`, expected: `<=${s.maxItems}`, actual: String(v.length) });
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
} },
						maxProperties: 50
					},
					body: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 120_000 },
					followRedirects: { type: 'boolean' },
					maxResponseSize: { type: 'number', minimum: 1024, maximum: 50 * 1024 * 1024 }
				},
				required: ['method', 'url'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					status: { type: 'number', minimum: 100, maximum: 599 },
					statusText: { type: 'string' },
					headers: {
						type: 'object',
						additionalProperties: { type: 'string' }
					},
					body: { type: 'string' },
					size: { type: 'number' }
				},
				required: ['status', 'statusText', 'headers', 'body', 'size'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'net.listen',
		{
			id: 'net.listen',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 1, windowMs: 3600_000 },
			description: 'Create inbound network listener (rarely granted)',
			inputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number', minimum: 1024, maximum: 65535 },
					host: { type: 'string', pattern: '^(0\\.0\\.0\\.0|127\\.0\\.0\\.1|::1|::)$' },
					tls: { type: 'boolean' }
				},
				required: ['port'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number' },
					host: { type: 'string' }
				},
				required: ['port', 'host'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'shell.exec',
		{
			id: 'shell.exec',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 5, windowMs: 60_000 },
			description: 'Execute a command via host broker (not in sandbox)',
			inputSchema: {
				type: 'object',
				properties: {
					command: { type: 'string', minLength: 1 },
					args: {
						type: 'array',
						items: { type: 'string' },
						maxItems: 20
					},
					env: {
						type: 'object',
						additionalProperties: { type: 'string' },
						maxProperties: 20
					},
					cwd: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 300_000 },
					maxOutputSize: { type: 'number', minimum: 1024, maximum: 10 * 1024 * 1024 }
				},
				required: ['command'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					exitCode: { type: 'number' },
					stdout: { type: 'string' },
					stderr: { type: 'string' },
					timedOut: { type: 'boolean' }
				},
				required: ['exitCode', 'stdout', 'stderr', 'timedOut'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.read',
		{
			id: 'clipboard.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 20, windowMs: 60_000 },
			description: 'Read clipboard contents',
			inputSchema: {
				type: 'object',
				properties: {
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string' },
					format: { type: 'string' }
				},
				required: ['content', 'format'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.write',
		{
			id: 'clipboard.write',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Write to clipboard',
			inputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string', minLength: 1 },
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				required: ['content'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					written: { type: 'boolean' }
				},
				required: ['written'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'window.create',
		{
			id: 'window.create',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 10, windowMs: 60_000 },
			description: 'Create UI windows or webviews',
			inputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['webview', 'panel', 'dialog'] },
					title: { type: 'string', minLength: 1, maxLength: 200 },
					html: { type: 'string' },
					url: { type: 'string', format: 'uri' },
					width: { type: 'number', minimum: 200, maximum: 4000 },
					height: { type: 'number', minimum: 200, maximum: 4000 },
					modal: { type: 'boolean' }
				},
				required: ['type', 'title'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					windowId: { type: 'string' }
				},
				required: ['windowId'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'workspace.read',
		{
			id: 'workspace.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Read workspace metadata (not file contents)',
			inputSchema: {
				type: 'object',
				properties: {
					includes: {
						type: 'array',
						items: { type: 'string', enum: ['folders', 'settings', 'tasks', 'launch', 'extensions'] }
					}
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					folders: { type: 'array' },
					settings: { type: 'object' },
					tasks: { type: 'array' },
					launch: { type: 'array' },
					extensions: { type: 'array' }
				},
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'extension.install',
		{
			id: 'extension.install',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 2, windowMs: 3600_000 },
			description: 'Install other extensions (marketplace)',
			inputSchema: {
				type: 'object',
				properties: {
					extensionId: { type: 'string', pattern: '^[a-z0-9-]+\\.[a-z0-9-]+$' },
					version: { type: 'string' }
				},
				required: ['extensionId'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					installed: { type: 'boolean' },
					extensionId: { type: 'string' },
					version: { type: 'string' }
				},
				required: ['installed', 'extensionId', 'version'],
				additionalProperties: false
			} as JSONSchema
		}
	]
]);

/**
 * Get a capability definition by ID.
 */
export function getCapabilityDefinition(id: string): CapabilityDefinition | undefined {
	return BUILTIN_CAPABILITIES.get(id);
}

/**
 * Check if a capability ID is valid (built-in).
 */
export function isValidCapability(id: string): boolean {
	return BUILTIN_CAPABILITIES.has(id);
}

/**
 * Get all capability IDs.
 */
export function getAllCapabilityIds(): readonly string[] {
	return Array.from(BUILTIN_CAPABILITIES.keys());
}

/**
 * Get capabilities by risk level.
 */
export function getCapabilitiesByRisk(risk: CapabilityRisk): readonly CapabilityDefinition[] {
	return Array.from(BUILTIN_CAPABILITIES.values()).filter(c => c.risk === risk);
}

/**
 * Validate a scope against a capability's requirements.
 * Returns normalized scope or throws if invalid.
 */
export function normalizeScope(capabilityId: string, scope: CapabilityScope): CapabilityScope {
	const capability = getCapabilityDefinition(capabilityId);
	if (!capability) {
		throw new Error(`Unknown capability: ${capabilityId}`);
	}

	switch (capabilityId) {
		case 'fs.read':
		case 'fs.write':
		case 'fs.list':
		case 'fs.stat':
			return normalizeFsScope(scope);
		case 'net.connect':
		case 'net.listen':
			return normalizeNetworkScope(scope);
		case 'shell.exec':
			return normalizeShellScope(scope);
		case 'clipboard.read':
		case 'clipboard.write':
			return normalizeClipboardScope(scope);
		default:
			return scope;
	}
}

/**
 * Normalize filesystem scope — ensure paths are absolute and valid.
 */
function normalizeFsScope(scope: CapabilityScope): CapabilityScope {
	const paths = scope.paths ?? [];
	const normalized = paths.map(p => {
		if (!p.startsWith('/') && !p.startsWith('workspace:') && !p.startsWith('config:') && !p.startsWith('temp:')) {
			throw new Error(`Filesystem scope path must be absolute or workspace/config/temp-relative: ${p}`);
		}
		return p;
	});
	return { ...scope, paths: normalized };
}

/**
 * Normalize network scope — validate host patterns and ports.
 */
function normalizeNetworkScope(scope: CapabilityScope): CapabilityScope {
	const hosts = scope.hosts ?? [];
	const normalized = hosts.map(h => {
		if (!h.host || typeof h.host !== 'string') {
			throw new Error('Network scope host is required');
		}
		if (h.host.includes('*')) {
			const parts = h.host.split('.');
			if (parts[0] !== '*') {
				throw new Error('Wildcard only allowed in leftmost label (e.g., "*.example.com")');
			}
		}
		if (!h.ports || h.ports.length === 0) {
			throw new Error('Network scope requires at least one port');
		}
		for (const port of h.ports) {
			if (port < 1 || port > 65535) {
				throw new Error(`Invalid port: ${port}`);
			}
		}
		return {
			...h,
			tlsRequired: h.tlsRequired ?? true
		};
	});
	return { ...scope, hosts: normalized };
}

/**
 * Normalize shell scope — validate allowed commands.
 */
function normalizeShellScope(scope: CapabilityScope): CapabilityScope {
	const commands = scope.commands ?? [];
	for (const cmd of commands) {
		if (!cmd || typeof cmd !== 'string') {
			throw new Error('Shell scope command must be non-empty string');
		}
		if (cmd.includes('/') || cmd.includes('\\')) {
			throw new Error(`Shell command must be basename only: ${cmd}`);
		}
	}
	return { ...scope, commands };
}

/**
 * Normalize clipboard scope.
 */
function normalizeClipboardScope(scope: CapabilityScope): CapabilityScope {
	const formats = scope.formats ?? ['text'];
	const validFormats = ['text', 'html', 'rtf'];
	for (const fmt of formats) {
		if (!validFormats.includes(fmt)) {
			throw new Error(`Invalid clipboard format: ${fmt}`);
		}
	}
	return { ...scope, formats };
}

/**
 * Check if a path is within granted filesystem scope.
 */
export function isPathGranted(grant: CapabilityScope, requestedPath: string): boolean {
	const paths = grant.paths ?? [];
	for (const granted of paths) {
		if (granted === 'workspace:*' || granted === 'workspace:write' || granted === 'config:*' || granted === 'temp:*') {
			continue;
		}
		if (requestedPath.startsWith(granted)) {
			const afterGrant = requestedPath.slice(granted.length);
			if (afterGrant === '' || afterGrant.startsWith('/') || afterGrant.startsWith('\\')) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Check if a host:port is within granted network scope.
 */
export function isHostGranted(grant: CapabilityScope, host: string, port: number, tls: boolean): boolean {
	const hosts = grant.hosts ?? [];
	for (const allowed of hosts) {
		if (matchHostPattern(allowed.host, host)) {
			if (allowed.ports.includes(port)) {
				if (allowed.tlsRequired && !tls) {
					continue;
				}
				return true;
			}
		}
	}
	return false;
}

/**
 * Match host against pattern (supports *.example.com).
 */
function matchHostPattern(pattern: string, host: string): boolean {
	if (pattern === host) {
		return true;
	}
	if (pattern.startsWith('*.')) {
		const suffix = pattern.slice(1);
		return host.endsWith(suffix) && host !== suffix.slice(1);
	}
	return false;
}

/**
 * Validate a value against a JSON schema (simplified).
 */
export function validateAgainstSchema(value: unknown, schema: JSONSchema): ValidationResult {
	const errors: ValidationError[] = [];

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
} },
					args: {
						type: 'array',
						items: { type: 'string' },
						maxItems: 20
					},
					env: {
						type: 'object',
						additionalProperties: { type: 'string' },
						maxProperties: 20
					},
					cwd: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 300_000 },
					maxOutputSize: { type: 'number', minimum: 1024, maximum: 10 * 1024 * 1024 }
				},
				required: ['command'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					exitCode: { type: 'number' },
					stdout: { type: 'string' },
					stderr: { type: 'string' },
					timedOut: { type: 'boolean' }
				},
				required: ['exitCode', 'stdout', 'stderr', 'timedOut'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.read',
		{
			id: 'clipboard.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 20, windowMs: 60_000 },
			description: 'Read clipboard contents',
			inputSchema: {
				type: 'object',
				properties: {
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string' },
					format: { type: 'string' }
				},
				required: ['content', 'format'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.write',
		{
			id: 'clipboard.write',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Write to clipboard',
			inputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string', minLength: 1 },
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				required: ['content'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					written: { type: 'boolean' }
				},
				required: ['written'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'window.create',
		{
			id: 'window.create',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 10, windowMs: 60_000 },
			description: 'Create UI windows or webviews',
			inputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['webview', 'panel', 'dialog'] },
					title: { type: 'string', minLength: 1, maxLength: 200 },
					html: { type: 'string' },
					url: { type: 'string', format: 'uri' },
					width: { type: 'number', minimum: 200, maximum: 4000 },
					height: { type: 'number', minimum: 200, maximum: 4000 },
					modal: { type: 'boolean' }
				},
				required: ['type', 'title'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					windowId: { type: 'string' }
				},
				required: ['windowId'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'workspace.read',
		{
			id: 'workspace.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Read workspace metadata (not file contents)',
			inputSchema: {
				type: 'object',
				properties: {
					includes: {
						type: 'array',
						items: { type: 'string', enum: ['folders', 'settings', 'tasks', 'launch', 'extensions'] }
					}
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					folders: { type: 'array' },
					settings: { type: 'object' },
					tasks: { type: 'array' },
					launch: { type: 'array' },
					extensions: { type: 'array' }
				},
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'extension.install',
		{
			id: 'extension.install',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 2, windowMs: 3600_000 },
			description: 'Install other extensions (marketplace)',
			inputSchema: {
				type: 'object',
				properties: {
					extensionId: { type: 'string', pattern: '^[a-z0-9-]+\\.[a-z0-9-]+$' },
					version: { type: 'string' }
				},
				required: ['extensionId'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					installed: { type: 'boolean' },
					extensionId: { type: 'string' },
					version: { type: 'string' }
				},
				required: ['installed', 'extensionId', 'version'],
				additionalProperties: false
			} as JSONSchema
		}
	]
]);

/**
 * Get a capability definition by ID.
 */
export function getCapabilityDefinition(id: string): CapabilityDefinition | undefined {
	return BUILTIN_CAPABILITIES.get(id);
}

/**
 * Check if a capability ID is valid (built-in).
 */
export function isValidCapability(id: string): boolean {
	return BUILTIN_CAPABILITIES.has(id);
}

/**
 * Get all capability IDs.
 */
export function getAllCapabilityIds(): readonly string[] {
	return Array.from(BUILTIN_CAPABILITIES.keys());
}

/**
 * Get capabilities by risk level.
 */
export function getCapabilitiesByRisk(risk: CapabilityRisk): readonly CapabilityDefinition[] {
	return Array.from(BUILTIN_CAPABILITIES.values()).filter(c => c.risk === risk);
}

/**
 * Validate a scope against a capability's requirements.
 * Returns normalized scope or throws if invalid.
 */
export function normalizeScope(capabilityId: string, scope: CapabilityScope): CapabilityScope {
	const capability = getCapabilityDefinition(capabilityId);
	if (!capability) {
		throw new Error(`Unknown capability: ${capabilityId}`);
	}

	switch (capabilityId) {
		case 'fs.read':
		case 'fs.write':
		case 'fs.list':
		case 'fs.stat':
			return normalizeFsScope(scope);
		case 'net.connect':
		case 'net.listen':
			return normalizeNetworkScope(scope);
		case 'shell.exec':
			return normalizeShellScope(scope);
		case 'clipboard.read':
		case 'clipboard.write':
			return normalizeClipboardScope(scope);
		default:
			return scope;
	}
}

/**
 * Normalize filesystem scope — ensure paths are absolute and valid.
 */
function normalizeFsScope(scope: CapabilityScope): CapabilityScope {
	const paths = scope.paths ?? [];
	const normalized = paths.map(p => {
		if (!p.startsWith('/') && !p.startsWith('workspace:') && !p.startsWith('config:') && !p.startsWith('temp:')) {
			throw new Error(`Filesystem scope path must be absolute or workspace/config/temp-relative: ${p}`);
		}
		return p;
	});
	return { ...scope, paths: normalized };
}

/**
 * Normalize network scope — validate host patterns and ports.
 */
function normalizeNetworkScope(scope: CapabilityScope): CapabilityScope {
	const hosts = scope.hosts ?? [];
	const normalized = hosts.map(h => {
		if (!h.host || typeof h.host !== 'string') {
			throw new Error('Network scope host is required');
		}
		if (h.host.includes('*')) {
			const parts = h.host.split('.');
			if (parts[0] !== '*') {
				throw new Error('Wildcard only allowed in leftmost label (e.g., "*.example.com")');
			}
		}
		if (!h.ports || h.ports.length === 0) {
			throw new Error('Network scope requires at least one port');
		}
		for (const port of h.ports) {
			if (port < 1 || port > 65535) {
				throw new Error(`Invalid port: ${port}`);
			}
		}
		return {
			...h,
			tlsRequired: h.tlsRequired ?? true
		};
	});
	return { ...scope, hosts: normalized };
}

/**
 * Normalize shell scope — validate allowed commands.
 */
function normalizeShellScope(scope: CapabilityScope): CapabilityScope {
	const commands = scope.commands ?? [];
	for (const cmd of commands) {
		if (!cmd || typeof cmd !== 'string') {
			throw new Error('Shell scope command must be non-empty string');
		}
		if (cmd.includes('/') || cmd.includes('\\')) {
			throw new Error(`Shell command must be basename only: ${cmd}`);
		}
	}
	return { ...scope, commands };
}

/**
 * Normalize clipboard scope.
 */
function normalizeClipboardScope(scope: CapabilityScope): CapabilityScope {
	const formats = scope.formats ?? ['text'];
	const validFormats = ['text', 'html', 'rtf'];
	for (const fmt of formats) {
		if (!validFormats.includes(fmt)) {
			throw new Error(`Invalid clipboard format: ${fmt}`);
		}
	}
	return { ...scope, formats };
}

/**
 * Check if a path is within granted filesystem scope.
 */
export function isPathGranted(grant: CapabilityScope, requestedPath: string): boolean {
	const paths = grant.paths ?? [];
	for (const granted of paths) {
		if (granted === 'workspace:*' || granted === 'workspace:write' || granted === 'config:*' || granted === 'temp:*') {
			continue;
		}
		if (requestedPath.startsWith(granted)) {
			const afterGrant = requestedPath.slice(granted.length);
			if (afterGrant === '' || afterGrant.startsWith('/') || afterGrant.startsWith('\\')) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Check if a host:port is within granted network scope.
 */
export function isHostGranted(grant: CapabilityScope, host: string, port: number, tls: boolean): boolean {
	const hosts = grant.hosts ?? [];
	for (const allowed of hosts) {
		if (matchHostPattern(allowed.host, host)) {
			if (allowed.ports.includes(port)) {
				if (allowed.tlsRequired && !tls) {
					continue;
				}
				return true;
			}
		}
	}
	return false;
}

/**
 * Match host against pattern (supports *.example.com).
 */
function matchHostPattern(pattern: string, host: string): boolean {
	if (pattern === host) {
		return true;
	}
	if (pattern.startsWith('*.')) {
		const suffix = pattern.slice(1);
		return host.endsWith(suffix) && host !== suffix.slice(1);
	}
	return false;
}

/**
 * Validate a value against a JSON schema (simplified).
 */
export function validateAgainstSchema(value: unknown, schema: JSONSchema): ValidationResult {
	const errors: ValidationError[] = [];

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
} },
						maxProperties: 50
					},
					body: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 120_000 },
					followRedirects: { type: 'boolean' },
					maxResponseSize: { type: 'number', minimum: 1024, maximum: 50 * 1024 * 1024 }
				},
				required: ['method', 'url'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					status: { type: 'number', minimum: 100, maximum: 599 },
					statusText: { type: 'string' },
					headers: {
						type: 'object',
						additionalProperties: { type: 'string' }
					},
					body: { type: 'string' },
					size: { type: 'number' }
				},
				required: ['status', 'statusText', 'headers', 'body', 'size'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'net.listen',
		{
			id: 'net.listen',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 1, windowMs: 3600_000 },
			description: 'Create inbound network listener (rarely granted)',
			inputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number', minimum: 1024, maximum: 65535 },
					host: { type: 'string', pattern: '^(0\\.0\\.0\\.0|127\\.0\\.0\\.1|::1|::)$' },
					tls: { type: 'boolean' }
				},
				required: ['port'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					port: { type: 'number' },
					host: { type: 'string' }
				},
				required: ['port', 'host'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'shell.exec',
		{
			id: 'shell.exec',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 5, windowMs: 60_000 },
			description: 'Execute a command via host broker (not in sandbox)',
			inputSchema: {
				type: 'object',
				properties: {
					command: { type: 'string', minLength: 1 },
					args: {
						type: 'array',
						items: { type: 'string' },
						maxItems: 20
					},
					env: {
						type: 'object',
						additionalProperties: { type: 'string' },
						maxProperties: 20
					},
					cwd: { type: 'string' },
					timeoutMs: { type: 'number', minimum: 1000, maximum: 300_000 },
					maxOutputSize: { type: 'number', minimum: 1024, maximum: 10 * 1024 * 1024 }
				},
				required: ['command'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					exitCode: { type: 'number' },
					stdout: { type: 'string' },
					stderr: { type: 'string' },
					timedOut: { type: 'boolean' }
				},
				required: ['exitCode', 'stdout', 'stderr', 'timedOut'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.read',
		{
			id: 'clipboard.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 20, windowMs: 60_000 },
			description: 'Read clipboard contents',
			inputSchema: {
				type: 'object',
				properties: {
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string' },
					format: { type: 'string' }
				},
				required: ['content', 'format'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'clipboard.write',
		{
			id: 'clipboard.write',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Write to clipboard',
			inputSchema: {
				type: 'object',
				properties: {
					content: { type: 'string', minLength: 1 },
					format: { type: 'string', enum: ['text', 'html', 'rtf'] }
				},
				required: ['content'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					written: { type: 'boolean' }
				},
				required: ['written'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'window.create',
		{
			id: 'window.create',
			version: 1,
			risk: CapabilityRisk.Low,
			requiresUserConsent: false,
			defaultRateLimit: { max: 10, windowMs: 60_000 },
			description: 'Create UI windows or webviews',
			inputSchema: {
				type: 'object',
				properties: {
					type: { type: 'string', enum: ['webview', 'panel', 'dialog'] },
					title: { type: 'string', minLength: 1, maxLength: 200 },
					html: { type: 'string' },
					url: { type: 'string', format: 'uri' },
					width: { type: 'number', minimum: 200, maximum: 4000 },
					height: { type: 'number', minimum: 200, maximum: 4000 },
					modal: { type: 'boolean' }
				},
				required: ['type', 'title'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					windowId: { type: 'string' }
				},
				required: ['windowId'],
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'workspace.read',
		{
			id: 'workspace.read',
			version: 1,
			risk: CapabilityRisk.Medium,
			requiresUserConsent: true,
			defaultRateLimit: { max: 50, windowMs: 60_000 },
			description: 'Read workspace metadata (not file contents)',
			inputSchema: {
				type: 'object',
				properties: {
					includes: {
						type: 'array',
						items: { type: 'string', enum: ['folders', 'settings', 'tasks', 'launch', 'extensions'] }
					}
				},
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					folders: { type: 'array' },
					settings: { type: 'object' },
					tasks: { type: 'array' },
					launch: { type: 'array' },
					extensions: { type: 'array' }
				},
				additionalProperties: false
			} as JSONSchema
		}
	],
	[
		'extension.install',
		{
			id: 'extension.install',
			version: 1,
			risk: CapabilityRisk.Critical,
			requiresUserConsent: true,
			defaultRateLimit: { max: 2, windowMs: 3600_000 },
			description: 'Install other extensions (marketplace)',
			inputSchema: {
				type: 'object',
				properties: {
					extensionId: { type: 'string', pattern: '^[a-z0-9-]+\\.[a-z0-9-]+$' },
					version: { type: 'string' }
				},
				required: ['extensionId'],
				additionalProperties: false
			} as JSONSchema,
			outputSchema: {
				type: 'object',
				properties: {
					installed: { type: 'boolean' },
					extensionId: { type: 'string' },
					version: { type: 'string' }
				},
				required: ['installed', 'extensionId', 'version'],
				additionalProperties: false
			} as JSONSchema
		}
	]
]);

/**
 * Get a capability definition by ID.
 */
export function getCapabilityDefinition(id: string): CapabilityDefinition | undefined {
	return BUILTIN_CAPABILITIES.get(id);
}

/**
 * Check if a capability ID is valid (built-in).
 */
export function isValidCapability(id: string): boolean {
	return BUILTIN_CAPABILITIES.has(id);
}

/**
 * Get all capability IDs.
 */
export function getAllCapabilityIds(): readonly string[] {
	return Array.from(BUILTIN_CAPABILITIES.keys());
}

/**
 * Get capabilities by risk level.
 */
export function getCapabilitiesByRisk(risk: CapabilityRisk): readonly CapabilityDefinition[] {
	return Array.from(BUILTIN_CAPABILITIES.values()).filter(c => c.risk === risk);
}

/**
 * Validate a scope against a capability's requirements.
 * Returns normalized scope or throws if invalid.
 */
export function normalizeScope(capabilityId: string, scope: CapabilityScope): CapabilityScope {
	const capability = getCapabilityDefinition(capabilityId);
	if (!capability) {
		throw new Error(`Unknown capability: ${capabilityId}`);
	}

	switch (capabilityId) {
		case 'fs.read':
		case 'fs.write':
		case 'fs.list':
		case 'fs.stat':
			return normalizeFsScope(scope);
		case 'net.connect':
		case 'net.listen':
			return normalizeNetworkScope(scope);
		case 'shell.exec':
			return normalizeShellScope(scope);
		case 'clipboard.read':
		case 'clipboard.write':
			return normalizeClipboardScope(scope);
		default:
			return scope;
	}
}

/**
 * Normalize filesystem scope — ensure paths are absolute and valid.
 */
function normalizeFsScope(scope: CapabilityScope): CapabilityScope {
	const paths = scope.paths ?? [];
	const normalized = paths.map(p => {
		if (!p.startsWith('/') && !p.startsWith('workspace:') && !p.startsWith('config:') && !p.startsWith('temp:')) {
			throw new Error(`Filesystem scope path must be absolute or workspace/config/temp-relative: ${p}`);
		}
		return p;
	});
	return { ...scope, paths: normalized };
}

/**
 * Normalize network scope — validate host patterns and ports.
 */
function normalizeNetworkScope(scope: CapabilityScope): CapabilityScope {
	const hosts = scope.hosts ?? [];
	const normalized = hosts.map(h => {
		if (!h.host || typeof h.host !== 'string') {
			throw new Error('Network scope host is required');
		}
		if (h.host.includes('*')) {
			const parts = h.host.split('.');
			if (parts[0] !== '*') {
				throw new Error('Wildcard only allowed in leftmost label (e.g., "*.example.com")');
			}
		}
		if (!h.ports || h.ports.length === 0) {
			throw new Error('Network scope requires at least one port');
		}
		for (const port of h.ports) {
			if (port < 1 || port > 65535) {
				throw new Error(`Invalid port: ${port}`);
			}
		}
		return {
			...h,
			tlsRequired: h.tlsRequired ?? true
		};
	});
	return { ...scope, hosts: normalized };
}

/**
 * Normalize shell scope — validate allowed commands.
 */
function normalizeShellScope(scope: CapabilityScope): CapabilityScope {
	const commands = scope.commands ?? [];
	for (const cmd of commands) {
		if (!cmd || typeof cmd !== 'string') {
			throw new Error('Shell scope command must be non-empty string');
		}
		if (cmd.includes('/') || cmd.includes('\\')) {
			throw new Error(`Shell command must be basename only: ${cmd}`);
		}
	}
	return { ...scope, commands };
}

/**
 * Normalize clipboard scope.
 */
function normalizeClipboardScope(scope: CapabilityScope): CapabilityScope {
	const formats = scope.formats ?? ['text'];
	const validFormats = ['text', 'html', 'rtf'];
	for (const fmt of formats) {
		if (!validFormats.includes(fmt)) {
			throw new Error(`Invalid clipboard format: ${fmt}`);
		}
	}
	return { ...scope, formats };
}

/**
 * Check if a path is within granted filesystem scope.
 */
export function isPathGranted(grant: CapabilityScope, requestedPath: string): boolean {
	const paths = grant.paths ?? [];
	for (const granted of paths) {
		if (granted === 'workspace:*' || granted === 'workspace:write' || granted === 'config:*' || granted === 'temp:*') {
			continue;
		}
		if (requestedPath.startsWith(granted)) {
			const afterGrant = requestedPath.slice(granted.length);
			if (afterGrant === '' || afterGrant.startsWith('/') || afterGrant.startsWith('\\')) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Check if a host:port is within granted network scope.
 */
export function isHostGranted(grant: CapabilityScope, host: string, port: number, tls: boolean): boolean {
	const hosts = grant.hosts ?? [];
	for (const allowed of hosts) {
		if (matchHostPattern(allowed.host, host)) {
			if (allowed.ports.includes(port)) {
				if (allowed.tlsRequired && !tls) {
					continue;
				}
				return true;
			}
		}
	}
	return false;
}

/**
 * Match host against pattern (supports *.example.com).
 */
function matchHostPattern(pattern: string, host: string): boolean {
	if (pattern === host) {
		return true;
	}
	if (pattern.startsWith('*.')) {
		const suffix = pattern.slice(1);
		return host.endsWith(suffix) && host !== suffix.slice(1);
	}
	return false;
}

/**
 * Validate a value against a JSON schema (simplified).
 */
export function validateAgainstSchema(value: unknown, schema: JSONSchema): ValidationResult {
	const errors: ValidationError[] = [];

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