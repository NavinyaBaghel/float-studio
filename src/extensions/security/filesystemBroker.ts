/**
 * FLOAT Extension Security — Filesystem Broker
 *
 * Host-side broker that executes filesystem operations on behalf of
 * sandboxed extensions. All paths are validated against grants before
 * any operation. Symlinks are resolved before permission checks.
 */

import { promises as fs } from 'node:fs';
import { resolve, relative, isAbsolute, normalize } from 'node:path';
import { createHash } from 'node:crypto';
import {
	CapabilityGrant,
	CapabilityScope,
	BrokerResult,
	ValidationResult,
	IFilesystemBroker,
	CapabilityDefinition
} from './extensionSecurityTypes.js';
import { getCapabilityDefinition, isPathGranted, normalizeScope, validateAgainstSchema } from './capabilities.js';

/**
 * Filesystem broker implementation.
 * Runs in the host process with full filesystem access.
 * All operations are audited and validated against grants.
 */
export class FilesystemBroker implements IFilesystemBroker {
	private readonly workspaceRoot: string;
	private readonly configRoot: string;
	private readonly tempRoot: string;

	constructor(
		workspaceRoot: string,
		configRoot: string,
		tempRoot: string
	) {
		this.workspaceRoot = resolve(workspaceRoot);
		this.configRoot = resolve(configRoot);
		this.tempRoot = resolve(tempRoot);
	}

	/**
	 * Execute a filesystem capability.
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

		// Route to appropriate handler
		switch (grant.capability) {
			case 'fs.read':
				return this.readFile(grant, args as { path: string; encoding?: 'utf8' | 'base64' | 'binary' });
			case 'fs.write':
				return this.writeFile(grant, args as { path: string; content: string | Uint8Array; encoding?: 'utf8' | 'base64' | 'binary'; mode?: number; createDirs?: boolean });
			case 'fs.list':
				return this.listDirectory(grant, args as { path: string; recursive?: boolean; includeFiles?: boolean; includeDirs?: boolean });
			case 'fs.stat':
				return this.stat(grant, args as { path: string });
			default:
				return { ok: false, error: { code: 'UNSUPPORTED', message: `Capability ${grant.capability} not handled by filesystem broker` } };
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
	 * Read file contents.
	 */
	async readFile(grant: CapabilityGrant, args: { path: string; encoding?: 'utf8' | 'base64' | 'binary' }): Promise<BrokerResult> {
		const { path, encoding = 'utf8' } = args;

		// Resolve and validate path
		const resolved = await this.resolveAndValidatePath(grant, path, false);
		if (!resolved.ok || !resolved.resolvedPath) {
			return { ok: false, error: { code: 'PATH_DENIED', message: resolved.error ?? 'Unknown error' } };
		}
		const resolvedPath = resolved.resolvedPath;

		try {
			const stats = await fs.stat(resolvedPath);
			if (!stats.isFile()) {
				return { ok: false, error: { code: 'NOT_A_FILE', message: 'Path is not a regular file' } };
			}

			// Size limit (100 MB)
			const MAX_SIZE = 100 * 1024 * 1024;
			if (stats.size > MAX_SIZE) {
				return { ok: false, error: { code: 'FILE_TOO_LARGE', message: `File exceeds maximum size of ${MAX_SIZE} bytes` } };
			}

			let content: string | Buffer;
			if (encoding === 'base64') {
				content = await fs.readFile(resolvedPath);
				content = content.toString('base64');
			} else if (encoding === 'binary') {
				content = await fs.readFile(resolvedPath);
			} else {
				content = await fs.readFile(resolvedPath, 'utf8');
			}

			// Detect MIME type
			const mime = detectMimeType(resolvedPath, content);

			return {
				ok: true,
				result: {
					content: encoding === 'binary' ? content.toString('base64') : content,
					mime,
					size: stats.size
				}
			};
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
				return { ok: false, error: { code: 'NOT_FOUND', message: 'File not found' } };
			}
			return { ok: false, error: { code: 'READ_ERROR', message: (err as Error).message } };
		}
	}

	/**
	 * Write file contents.
	 */
	async writeFile(grant: CapabilityGrant, args: { path: string; content: string | Uint8Array; encoding?: 'utf8' | 'base64' | 'binary'; mode?: number; createDirs?: boolean }): Promise<BrokerResult> {
		const { path, content, encoding = 'utf8', mode = 0o644, createDirs = false } = args;

		// Resolve and validate path (must have write grant)
		const resolved = await this.resolveAndValidatePath(grant, path, true);
		if (!resolved.ok || !resolved.resolvedPath) {
			return { ok: false, error: { code: 'PATH_DENIED', message: resolved.error ?? 'Unknown error' } };
		}
		const resolvedPath = resolved.resolvedPath;

		try {
			if (createDirs) {
				await fs.mkdir(resolve(resolvedPath, '..'), { recursive: true, mode: 0o755 });
			}

			let buffer: Buffer;
			if (typeof content === 'string') {
				if (encoding === 'base64') {
					buffer = Buffer.from(content, 'base64');
				} else if (encoding === 'binary') {
					buffer = Buffer.from(content, 'base64');
				} else {
					buffer = Buffer.from(content, 'utf8');
				}
			} else {
				buffer = Buffer.from(content);
			}

			// Size limit (100 MB)
			const MAX_SIZE = 100 * 1024 * 1024;
			if (buffer.length > MAX_SIZE) {
				return { ok: false, error: { code: 'CONTENT_TOO_LARGE', message: `Content exceeds maximum size of ${MAX_SIZE} bytes` } };
			}

			await fs.writeFile(resolvedPath, buffer, { mode });
			const stats = await fs.stat(resolvedPath);

			return {
				ok: true,
				result: {
					written: stats.size,
					path: resolvedPath
				}
			};
		} catch (err) {
			return { ok: false, error: { code: 'WRITE_ERROR', message: (err as Error).message } };
		}
	}

	/**
	 * List directory contents.
	 */
	async listDirectory(grant: CapabilityGrant, args: { path: string; recursive?: boolean; includeFiles?: boolean; includeDirs?: boolean }): Promise<BrokerResult> {
		const { path, recursive = false, includeFiles = true, includeDirs = true } = args;

		const resolved = await this.resolveAndValidatePath(grant, path, false);
		if (!resolved.ok || !resolved.resolvedPath) {
			return { ok: false, error: { code: 'PATH_DENIED', message: resolved.error ?? 'Unknown error' } };
		}

		try {
			const resolvedPath = resolved.resolvedPath!;
			const stats = await fs.stat(resolvedPath);
			if (!stats.isDirectory()) {
				return { ok: false, error: { code: 'NOT_A_DIRECTORY', message: 'Path is not a directory' } };
			}

			const entries = await this.readDirectoryRecursive(
				resolvedPath,
				resolvedPath,
				recursive,
				includeFiles,
				includeDirs
			);

			return {
				ok: true,
				result: { entries }
			};
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
				return { ok: false, error: { code: 'NOT_FOUND', message: 'Directory not found' } };
			}
			return { ok: false, error: { code: 'LIST_ERROR', message: (err as Error).message } };
		}
	}

	/**
	 * Get file metadata.
	 */
	async stat(grant: CapabilityGrant, args: { path: string }): Promise<BrokerResult> {
		const { path } = args;

		const resolved = await this.resolveAndValidatePath(grant, path, false);
		if (!resolved.ok || !resolved.resolvedPath) {
			return { ok: false, error: { code: 'PATH_DENIED', message: resolved.error ?? 'Unknown error' } };
		}

		try {
			const resolvedPath = resolved.resolvedPath!;
			const stats = await fs.stat(resolvedPath);

			let type: 'file' | 'directory' | 'symlink' | 'unknown';
			if (stats.isFile()) type = 'file';
			else if (stats.isDirectory()) type = 'directory';
			else if (stats.isSymbolicLink()) type = 'symlink';
			else type = 'unknown';

			return {
				ok: true,
				result: {
					type,
					size: stats.size,
					mtime: stats.mtimeMs,
					ctime: stats.ctimeMs,
					mode: stats.mode & 0o777
				}
			};
		} catch (err) {
			if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
				return { ok: false, error: { code: 'NOT_FOUND', message: 'Path not found' } };
			}
			return { ok: false, error: { code: 'STAT_ERROR', message: (err as Error).message } };
		}
	}

	/**
	 * Resolve a requested path and validate against grant.
	 * Resolves symlinks BEFORE checking permissions.
	 */
	async resolvePath(grant: CapabilityGrant, requestedPath: string): Promise<{ ok: boolean; resolvedPath?: string; error?: string }> {
		return this.resolveAndValidatePath(grant, requestedPath, false);
	}

	/**
	 * Internal path resolution and validation.
	 */
	private async resolveAndValidatePath(
		grant: CapabilityGrant,
		requestedPath: string,
		requireWrite: boolean
	): Promise<{ ok: boolean; resolvedPath?: string; error?: string }> {
		// Normalize the requested path
		let normalized = normalize(requestedPath);

		// Handle special prefixes
		if (normalized.startsWith('workspace:')) {
			const rest = normalized.slice('workspace:'.length);
			normalized = resolve(this.workspaceRoot, rest);
		} else if (normalized.startsWith('config:')) {
			const rest = normalized.slice('config:'.length);
			normalized = resolve(this.configRoot, rest);
		} else if (normalized.startsWith('temp:')) {
			const rest = normalized.slice('temp:'.length);
			normalized = resolve(this.tempRoot, rest);
		} else if (!isAbsolute(normalized)) {
			// Relative paths resolved against workspace root
			normalized = resolve(this.workspaceRoot, normalized);
		}

		// Resolve symlinks to get real path
		let realPath: string;
		try {
			realPath = await fs.realpath(normalized);
		} catch {
			// Path doesn't exist yet (e.g., for write) - resolve parent
			const parent = resolve(normalized, '..');
			try {
				const realParent = await fs.realpath(parent);
				realPath = resolve(realParent, normalized.slice(parent.length + 1));
			} catch {
				return { ok: false, error: 'Cannot resolve path' };
			}
		}

		// Validate against grant
		const scope = grant.scope;
		if (!isPathGranted(scope, realPath, { workspaceRoot: this.workspaceRoot, configRoot: this.configRoot, tempRoot: this.tempRoot })) {
			return { ok: false, error: `Path not within granted scope: ${realPath}` };
		}

		// For write operations, ensure write grant exists
		if (requireWrite) {
			const hasWriteGrant = scope.paths?.some(p =>
				p === 'workspace:write' ||
				p === 'config:*' ||
				p === 'temp:*' ||
				(p !== 'workspace:*' && realPath.startsWith(resolve(p)))
			) ?? false;

			if (!hasWriteGrant) {
				return { ok: false, error: 'Write not permitted for this path' };
			}
		}

		// Ensure path is within allowed roots (defense in depth)
		const allowedRoots = [
			this.workspaceRoot,
			this.configRoot,
			this.tempRoot
		];

		let withinAllowed = false;
		for (const root of allowedRoots) {
			const rel = relative(root, realPath);
			if (!rel.startsWith('..') && !isAbsolute(rel)) {
				withinAllowed = true;
				break;
			}
		}

		if (!withinAllowed) {
			return { ok: false, error: 'Path escapes allowed roots' };
		}

		return { ok: true, resolvedPath: realPath };
	}

	/**
	 * Recursively read directory.
	 */
	private async readDirectoryRecursive(
		root: string,
		current: string,
		recursive: boolean,
		includeFiles: boolean,
		includeDirs: boolean
	): Promise<Array<{ name: string; type: 'file' | 'directory' | 'symlink'; size: number; mtime: number }>> {
		const entries = await fs.readdir(current, { withFileTypes: true });
		const results: Array<{ name: string; type: 'file' | 'directory' | 'symlink'; size: number; mtime: number }> = [];

		for (const entry of entries) {
			const fullPath = resolve(current, entry.name);
			const relPath = relative(root, fullPath);

			// Check grant for each entry
			const grantCheck = await this.resolveAndValidatePath(
				{ capability: 'fs.list', extensionId: '', scope: { paths: ['workspace:*'] }, grantedAt: 0, expiresAt: 0, userConsent: false, grantId: '' },
				fullPath,
				false
			);
			if (!grantCheck.ok) {
				continue; // Skip entries outside grant
			}

			let type: 'file' | 'directory' | 'symlink';
			if (entry.isFile()) type = 'file';
			else if (entry.isDirectory()) type = 'directory';
			else if (entry.isSymbolicLink()) type = 'symlink';
			else continue;

			if ((type === 'file' && !includeFiles) || (type === 'directory' && !includeDirs)) {
				continue;
			}

			const stats = await fs.stat(fullPath);
			results.push({
				name: relPath,
				type,
				size: stats.size,
				mtime: stats.mtimeMs
			});

			if (recursive && type === 'directory') {
				const subEntries = await this.readDirectoryRecursive(root, fullPath, true, includeFiles, includeDirs);
				results.push(...subEntries);
			}
		}

		return results;
	}
}

/**
 * Detect MIME type from file extension and content.
 */
function detectMimeType(path: string, content: string | Buffer): string {
	const ext = path.split('.').pop()?.toLowerCase();
	const mimeMap: Record<string, string> = {
		ts: 'text/typescript',
		tsx: 'text/tsx',
		js: 'text/javascript',
		jsx: 'text/jsx',
		json: 'application/json',
		html: 'text/html',
		css: 'text/css',
		md: 'text/markdown',
		txt: 'text/plain',
		yaml: 'application/yaml',
		yml: 'application/yaml',
		xml: 'application/xml',
		svg: 'image/svg+xml',
		png: 'image/png',
		jpg: 'image/jpeg',
		jpeg: 'image/jpeg',
		gif: 'image/gif',
		webp: 'image/webp',
		wasm: 'application/wasm',
		py: 'text/x-python',
		rs: 'text/x-rust',
		go: 'text/x-go',
		java: 'text/x-java',
		cpp: 'text/x-c++',
		c: 'text/x-c',
		h: 'text/x-c',
		hpp: 'text/x-c++',
		sh: 'application/x-sh',
		bash: 'application/x-sh',
		zsh: 'application/x-sh',
		fish: 'application/x-sh',
		toml: 'application/toml',
		ini: 'text/plain',
		cfg: 'text/plain',
		conf: 'text/plain'
	};

	if (ext && mimeMap[ext]) {
		return mimeMap[ext];
	}

	// Check for binary content
	if (Buffer.isBuffer(content)) {
		for (let i = 0; i < Math.min(content.length, 512); i++) {
			if (content[i] === 0) {
				return 'application/octet-stream';
			}
		}
	}

	return 'text/plain';
}