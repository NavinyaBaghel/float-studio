/**
 * FLOAT Extension Security — Sandbox Launchers
 *
 * Platform-specific implementations for launching sandboxed extension processes.
 * Each launcher uses OS-native security primitives to enforce isolation.
 */

import { spawn, SpawnOptions } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
	SandboxConfig,
	SandboxLaunchResult,
	ISandboxLauncher,
	ResourceUsage,
	SandboxedExtensionHostKind,
	ResourceLimits
} from './extensionSecurityTypes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Build a minimal environment for the OS sandbox launcher.
 * Host credentials and arbitrary user environment variables are never inherited.
 */
export function createSandboxLauncherEnvironment(explicitEnv: Record<string, string>): Record<string, string> {
	const base: Record<string, string> = {};
	if (process.platform === 'win32') {
		const systemRoot = process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows';
		const system32 = resolve(systemRoot, 'System32');
		base.SYSTEMROOT = systemRoot;
		base.WINDIR = systemRoot;
		base.PATH = system32;
		base.COMSPEC = resolve(system32, 'cmd.exe');
		const temp = explicitEnv.FLOAT_TEMP_DIR;
		if (temp) {
			base.TEMP = temp;
			base.TMP = temp;
		}
	} else {
		base.PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
		const temp = explicitEnv.FLOAT_TEMP_DIR;
		if (temp) base.TMPDIR = temp;
	}
	return { ...base, ...explicitEnv };
}


/**
 * Base launcher class with common functionality.
 */
export abstract class BaseSandboxLauncher implements ISandboxLauncher {
	abstract readonly kind: SandboxedExtensionHostKind;

	async launch(config: SandboxConfig): Promise<SandboxLaunchResult> {
		// Validate config
		if (config.trustTier !== 3) {
			return { success: false, error: 'Sandbox launcher only for Tier 3 extensions' };
		}

		// Ensure directories exist
		await this.ensureDirectories(config);

		// Generate IPC socket path if not provided
		const ipcSocketPath = config.ipcSocketPath || this.generateSocketPath(config.extensionId);

		// Build launch command
		const { command, args, env, options } = await this.buildLaunchCommand(config, ipcSocketPath);

		// Launch process
		try {
			const child = spawn(command, args, {
				...options,
				env: createSandboxLauncherEnvironment(env),
				stdio: ['ignore', 'pipe', 'pipe', 'ipc']
			});

			// Wait for ready signal or timeout
			const pid = child.pid!;
			const ready = await this.waitForReady(child, config.resourceLimits.activationTimeoutMs);

			if (!ready) {
				child.kill('SIGKILL');
				return { success: false, error: 'Sandbox process failed to become ready in time' };
			}

			return {
				success: true,
				pid,
				ipcSocketPath
			};
		} catch (err) {
			return { success: false, error: (err as Error).message };
		}
	}

	async terminate(pid: number, gracePeriodMs: number): Promise<void> {
		try {
			process.kill(pid, 'SIGTERM');
			await this.waitForExit(pid, gracePeriodMs);
		} catch {
			// Process may already be dead
		}
	}

	async forceKill(pid: number): Promise<void> {
		try {
			process.kill(pid, 'SIGKILL');
		} catch {
			// Ignore
		}
	}

	abstract checkSupport(): Promise<{ supported: boolean; reason?: string }>;

	async getResourceUsage(pid: number): Promise<ResourceUsage | null> {
		// Platform-specific implementation in subclasses
		return null;
	}

	/**
	 * Ensure all required directories exist.
	 */
	protected async ensureDirectories(config: SandboxConfig): Promise<void> {
		await fs.mkdir(dirname(config.workingDirectory), { recursive: true });
		await fs.mkdir(dirname(config.globalStoragePath), { recursive: true });
		await fs.mkdir(config.tempDirectory, { recursive: true });
	}

	/**
	 * Generate a unique IPC socket path.
	 */
	protected generateSocketPath(extensionId: string): string {
		const runtimeDir = process.env.XDG_RUNTIME_DIR || `/tmp/float-ext-${process.getuid?.() ?? 'unknown'}`;
		return `${runtimeDir}/float-ext-${extensionId.replace(/[^a-zA-Z0-9]/g, '-')}.sock`;
	}

	/**
	 * Build the platform-specific launch command.
	 */
	protected abstract buildLaunchCommand(
		config: SandboxConfig,
		ipcSocketPath: string
	): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}>;

	/**
	 * Wait for the sandbox process to signal readiness via IPC.
	 */
	protected async waitForReady(child: ReturnType<typeof spawn>, timeoutMs: number): Promise<boolean> {
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				resolve(false);
			}, timeoutMs);

			child.on('message', (msg) => {
				if (msg && typeof msg === 'object' && 'type' in msg && msg.type === 'SANDBOX_READY') {
					clearTimeout(timer);
					resolve(true);
				}
			});

			child.on('exit', () => {
				clearTimeout(timer);
				resolve(false);
			});

			child.on('error', () => {
				clearTimeout(timer);
				resolve(false);
			});
		});
	}

	/**
	 * Wait for process to exit.
	 */
	protected async waitForExit(pid: number, timeoutMs: number): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(() => resolve(), timeoutMs);
			const check = setInterval(() => {
				try {
					process.kill(pid, 0);
				} catch {
					clearTimeout(timer);
					clearInterval(check);
					resolve();
				}
			}, 100);
		});
	}
}

/**
 * Linux launcher using systemd-run + bwrap + Landlock.
 */
export class LinuxSystemdBwrapLauncher extends BaseSandboxLauncher {
	readonly kind = SandboxedExtensionHostKind.LinuxSystemdBwrap;

	async checkSupport(): Promise<{ supported: boolean; reason?: string }> {
		// Check kernel version for Landlock
		try {
			const { stdout } = await runCommand('uname', ['-r']);
			const version = parseKernelVersion(stdout.trim());
			if (!version || version[0] < 5 || (version[0] === 5 && version[1] < 13)) {
				return { supported: false, reason: `Kernel ${stdout.trim()} < 5.13 (Landlock required)` };
			}
		} catch {
			return { supported: false, reason: 'Cannot determine kernel version' };
		}

		// Check cgroups v2
		try {
			await fs.stat('/sys/fs/cgroup/cgroup.controllers');
		} catch {
			return { supported: false, reason: 'cgroups v2 not available' };
		}

		// Check systemd-run
		try {
			await runCommand('systemd-run', ['--version']);
		} catch {
			return { supported: false, reason: 'systemd-run not found' };
		}

		// Check bwrap
		try {
			await runCommand('bwrap', ['--version']);
		} catch {
			return { supported: false, reason: 'bwrap (bubblewrap) not found' };
		}

		// Check user namespaces
		try {
			const content = await fs.readFile('/proc/sys/kernel/unprivileged_userns_clone', 'utf8');
			if (content.trim() !== '1') {
				return { supported: false, reason: 'User namespaces disabled (kernel.unprivileged_userns_clone=0)' };
			}
		} catch {
			return { supported: false, reason: 'Cannot check user namespaces' };
		}

		return { supported: true };
	}

	protected async buildLaunchCommand(
		config: SandboxConfig,
		ipcSocketPath: string
	): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}> {
		const limits = config.resourceLimits;
		const extensionRuntime = resolve(__dirname, '..', 'runtime', 'extensionRuntime.js');

		// Build bwrap arguments
		const bwrapArgs = [
			'--unshare-all',
			
			'--die-with-parent',
			'--new-session',
			'--clearenv',
			'--proc', '/proc',
			'--dev', '/dev',
			'--ro-bind', '/usr', '/usr',
			'--ro-bind', '/lib', '/lib',
			'--ro-bind', '/lib64', '/lib64',
			'--ro-bind', '/etc', '/etc',
			// Bind extension code (read-only)
			'--ro-bind', config.workingDirectory, config.workingDirectory,
			// Bind config (read-write for extension's own config)
			'--bind', config.globalStoragePath, config.globalStoragePath,
			// Bind temp
			'--bind', config.tempDirectory, config.tempDirectory,
			// Bind IPC socket directory
			'--bind', dirname(ipcSocketPath), dirname(ipcSocketPath),
			// Set working directory
			'--chdir', config.workingDirectory,
			// Environment
			'--setenv', 'FLOAT_EXTENSION_ID', config.extensionId,
			'--setenv', 'FLOAT_IPC_SOCKET', ipcSocketPath,
			'--setenv', 'FLOAT_GLOBAL_STORAGE', config.globalStoragePath,
			'--setenv', 'FLOAT_TEMP_DIR', config.tempDirectory,
			'--setenv', 'FLOAT_RESOURCE_LIMITS', JSON.stringify(limits),
			'--setenv', 'NODE_ENV', 'production',
			// Drop capabilities
			'--cap-drop', 'ALL',
			// No new privileges
			'--prctl-no-new-privs',
			// Entry point
			'--',
			process.execPath,
			'--no-wasm',
			'--no-external-code',
			'--experimental-vm-modules',
			extensionRuntime
		];

		// Build systemd-run arguments
		const systemdArgs = [
			'--scope',
			'--user',
			`--property=MemoryMax=${Math.round(limits.memoryMaxBytes / 1024 / 1024)}M`,
			`--property=CPUQuota=${Math.round(limits.cpuQuota * 100)}%`,
			`--property=TasksMax=${limits.maxProcesses}`,
			`--property=LimitNOFILE=${limits.maxFileDescriptors}`,
			'--property=RestrictAddressFamilies=AF_UNIX',
			'--property=SystemCallFilter=@system-service',
			'--property=SystemCallErrorNumber=EPERM',
			'--property=NoNewPrivileges=yes',
			'--property=PrivateTmp=yes',
			'--property=ProtectSystem=strict',
			'--property=ProtectHome=read-only',
			'--property=ProtectKernelTunables=yes',
			'--property=ProtectKernelModules=yes',
			'--property=ProtectControlGroups=yes',
			'--property=RestrictNamespaces=yes',
			'--property=LockPersonality=yes',
			'--property=MemoryDenyWriteExecute=yes',
			'--property=RestrictRealtime=yes',
			'--property=RestrictSUIDSGID=yes',
			'--',
			'bwrap',
			...bwrapArgs
		];

		return {
			command: 'systemd-run',
			args: systemdArgs,
			env: {},
			options: {}
		};
	}
}

/**
 * Linux launcher using systemd-run + Landlock (no bwrap).
 */
export class LinuxSystemdLandlockLauncher extends BaseSandboxLauncher {
	readonly kind = SandboxedExtensionHostKind.LinuxSystemdLandlock;

	async checkSupport(): Promise<{ supported: boolean; reason?: string }> {
		const bwrapCheck = await new LinuxSystemdBwrapLauncher().checkSupport();
		if (!bwrapCheck.supported) {
			return bwrapCheck;
		}
		// Landlock is available on kernel 5.13+
		return { supported: true };
	}

	protected async buildLaunchCommand(
		config: SandboxConfig,
		ipcSocketPath: string
	): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}> {
		// Similar to bwrap but without bwrap - Landlock rules applied by runtime
		const limits = config.resourceLimits;
		const extensionRuntime = resolve(__dirname, '..', 'runtime', 'extensionRuntime.js');

		const systemdArgs = [
			'--scope',
			'--user',
			`--property=MemoryMax=${Math.round(limits.memoryMaxBytes / 1024 / 1024)}M`,
			`--property=CPUQuota=${Math.round(limits.cpuQuota * 100)}%`,
			`--property=TasksMax=${limits.maxProcesses}`,
			`--property=LimitNOFILE=${limits.maxFileDescriptors}`,
			'--property=RestrictAddressFamilies=AF_UNIX',
			'--property=SystemCallFilter=@system-service',
			'--property=SystemCallErrorNumber=EPERM',
			'--property=NoNewPrivileges=yes',
			'--property=PrivateTmp=yes',
			'--property=ProtectSystem=strict',
			'--property=ProtectHome=read-only',
			'--property=ProtectKernelTunables=yes',
			'--property=ProtectKernelModules=yes',
			'--property=ProtectControlGroups=yes',
			'--property=RestrictNamespaces=yes',
			'--property=LockPersonality=yes',
			'--property=MemoryDenyWriteExecute=yes',
			'--property=RestrictRealtime=yes',
			'--property=RestrictSUIDSGID=yes',
			'--',
			process.execPath,
			'--no-wasm',
			'--no-external-code',
			'--experimental-vm-modules',
			extensionRuntime
		];

		const env = {
			FLOAT_EXTENSION_ID: config.extensionId,
			FLOAT_IPC_SOCKET: ipcSocketPath,
			FLOAT_GLOBAL_STORAGE: config.globalStoragePath,
			FLOAT_TEMP_DIR: config.tempDirectory,
			FLOAT_RESOURCE_LIMITS: JSON.stringify(limits),
			FLOAT_LANDLOCK_RULES: JSON.stringify(buildLandlockRules(config)),
			NODE_ENV: 'production'
		};

		return {
			command: 'systemd-run',
			args: systemdArgs,
			env,
			options: {}
		};
	}
}

/**
 * macOS launcher using sandbox-exec + Seatbelt.
 */
export class MacOSSandboxExecLauncher extends BaseSandboxLauncher {
	readonly kind = SandboxedExtensionHostKind.MacOSSandboxExec;

	async checkSupport(): Promise<{ supported: boolean; reason?: string }> {
		// Check macOS version
		try {
			const { stdout } = await runCommand('sw_vers', ['-productVersion']);
			const version = parseMacOSVersion(stdout.trim());
			if (!version || version[0] < 12) {
				return { supported: false, reason: `macOS ${stdout.trim()} < 12 (Monterey required)` };
			}
		} catch {
			return { supported: false, reason: 'Cannot determine macOS version' };
		}

		// Check sandbox-exec
		try {
			await runCommand('sandbox-exec', ['-h']);
		} catch {
			return { supported: false, reason: 'sandbox-exec not found' };
		}

		return { supported: true };
	}

	protected async buildLaunchCommand(
		config: SandboxConfig,
		ipcSocketPath: string
	): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}> {
		const profilePath = await this.generateSeatbeltProfile(config, ipcSocketPath);
		const extensionRuntime = resolve(__dirname, '..', 'runtime', 'extensionRuntime.js');

		return {
			command: 'sandbox-exec',
			args: ['-f', profilePath, process.execPath, '--no-wasm', '--no-external-code', extensionRuntime],
			env: {
				FLOAT_EXTENSION_ID: config.extensionId,
				FLOAT_IPC_SOCKET: ipcSocketPath,
				FLOAT_GLOBAL_STORAGE: config.globalStoragePath,
				FLOAT_TEMP_DIR: config.tempDirectory,
				FLOAT_RESOURCE_LIMITS: JSON.stringify(config.resourceLimits),
				NODE_ENV: 'production'
			},
			options: {}
		};
	}

	private async generateSeatbeltProfile(config: SandboxConfig, ipcSocketPath: string): Promise<string> {
		const profile = `(version 1)
(deny default)
(allow process-fork)
(allow process-exec (require-all (literal "${process.execPath}")))
(allow sysctl-read)
(allow mach-lookup (global-name "com.apple.system.logger"))
(allow network-outbound)
${config.scope.paths?.map(p => `(allow file-read* (subpath "${p}"))`).join('\n') ?? ''}
${config.scope.paths?.filter(p => p !== 'workspace:*').map(p => `(allow file-write* (subpath "${p}"))`).join('\n') ?? ''}
(allow file-read* (subpath "${config.globalStoragePath}"))
(allow file-write* (subpath "${config.globalStoragePath}"))
(allow file-read* (subpath "${config.tempDirectory}"))
(allow file-write* (subpath "${config.tempDirectory}"))
(allow file-read* (subpath "${dirname(ipcSocketPath)}"))
(allow file-write* (subpath "${dirname(ipcSocketPath)}"))
(deny dynamic-code-generation)
`;

		const profilePath = resolve(config.tempDirectory, `seatbelt-${config.extensionId}.sb`);
		await fs.writeFile(profilePath, profile);
		return profilePath;
	}
}

/**
 * Windows launcher using Job Objects + AppContainer.
 */
export class WindowsJobObjectAppContainerLauncher extends BaseSandboxLauncher {
	readonly kind: SandboxedExtensionHostKind = SandboxedExtensionHostKind.WindowsJobObjectAppContainer;

	async checkSupport(): Promise<{ supported: boolean; reason?: string }> {
		// Check Windows version
		try {
			const { stdout } = await runCommand('cmd', ['/c', 'ver']);
			const match = stdout.match(/Version (\d+)\.(\d+)\.(\d+)/);
			if (match) {
				const build = parseInt(match[3], 10);
				if (build < 17763) { // Windows 10 1809
					return { supported: false, reason: `Windows build ${build} < 17763` };
				}
			}
		} catch {
			return { supported: false, reason: 'Cannot determine Windows version' };
		}

		// Tier 3 must fail closed unless the native AppContainer launcher is installed.
		const launcherPath = resolve(__dirname, '..', 'native', 'win32-launcher.exe');
		try {
			const stat = await fs.stat(launcherPath);
			if (!stat.isFile() || stat.size < 1024) {
				return { supported: false, reason: 'Native AppContainer launcher is missing or invalid' };
			}
		} catch {
			return { supported: false, reason: 'Native AppContainer launcher is not installed; Windows Tier 3 is unavailable' };
		}
		return { supported: true };
	}

	protected async buildLaunchCommand(
		config: SandboxConfig,
		ipcSocketPath: string
	): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}> {
		// This requires a native Node.js addon to create Job Object + AppContainer
		// For now, return a placeholder that uses the native launcher
		const launcherPath = resolve(__dirname, '..', 'native', 'win32-launcher.exe');
		const extensionRuntime = resolve(__dirname, '..', 'runtime', 'extensionRuntime.js');

		return {
			command: launcherPath,
			args: [
				'--extension-id', config.extensionId,
				'--ipc-socket', ipcSocketPath,
				'--global-storage', config.globalStoragePath,
				'--temp-dir', config.tempDirectory,
				'--memory-mb', String(Math.round(config.resourceLimits.memoryMaxBytes / 1024 / 1024)),
				'--cpu-percent', String(Math.round(config.resourceLimits.cpuQuota * 100)),
				'--max-processes', String(config.resourceLimits.maxProcesses),
				'--max-fds', String(config.resourceLimits.maxFileDescriptors),
				'--',
				process.execPath,
				'--no-wasm',
				'--no-external-code',
				extensionRuntime
			],
			env: {},
			options: { windowsHide: true }
		};
	}
}

/**
 * Windows launcher using Job Object only (no AppContainer).
 */
export class WindowsJobObjectLauncher extends BaseSandboxLauncher {
	readonly kind: SandboxedExtensionHostKind = SandboxedExtensionHostKind.WindowsJobObject;

	async checkSupport(): Promise<{ supported: boolean; reason?: string }> {
		return {
			supported: false,
			reason: 'Job Object-only execution is not accepted for untrusted Tier 3 extensions; AppContainer isolation is required'
		};
	}

	protected async buildLaunchCommand(): Promise<{
		command: string;
		args: string[];
		env: Record<string, string>;
		options: SpawnOptions;
	}> {
		throw new Error('Job Object-only Tier 3 extension execution is disabled because it does not provide AppContainer isolation.');
	}
}

/**
 * Factory to get the appropriate launcher for the current platform.
 */
export function getPlatformLauncher(): BaseSandboxLauncher {
	switch (process.platform) {
		case 'linux':
			// Prefer bwrap if available, fallback to Landlock-only
			return new LinuxSystemdBwrapLauncher();
		case 'darwin':
			return new MacOSSandboxExecLauncher();
		case 'win32':
			return new WindowsJobObjectAppContainerLauncher();
		default:
			throw new Error(`Unsupported platform: ${process.platform}`);
	}
}

/**
 * Check if the current platform supports Tier 3 sandboxing.
 */
export async function checkPlatformSupport(): Promise<{ supported: boolean; reason?: string; launcher?: BaseSandboxLauncher }> {
	try {
		const launcher = getPlatformLauncher();
		const result = await launcher.checkSupport();
		return { ...result, launcher };
	} catch (err) {
		return { supported: false, reason: (err as Error).message };
	}
}

/**
 * Build Landlock rules from config.
 */
function buildLandlockRules(config: SandboxConfig): Array<{ type: string; path: string }> {
	const rules: Array<{ type: string; path: string }> = [];

	// Allow read access to extension code
	rules.push({ type: 'read', path: config.workingDirectory });

	// Allow read/write to config
	rules.push({ type: 'read', path: config.globalStoragePath });
	rules.push({ type: 'write', path: config.globalStoragePath });

	// Allow read/write to temp
	rules.push({ type: 'read', path: config.tempDirectory });
	rules.push({ type: 'write', path: config.tempDirectory });

	// Allow IPC socket
	rules.push({ type: 'read', path: dirname(config.ipcSocketPath) });
	rules.push({ type: 'write', path: dirname(config.ipcSocketPath) });

	return rules;
}

/**
 * Run a command and return stdout.
 */
async function runCommand(command: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		child.stdout?.on('data', (d) => stdout += d.toString());
		child.stderr?.on('data', (d) => stderr += d.toString());
		child.on('close', (code) => {
			if (code === 0) {
				resolve({ stdout, stderr });
			} else {
				reject(new Error(`Command failed with code ${code}: ${stderr}`));
			}
		});
		child.on('error', reject);
	});
}

/**
 * Parse kernel version string (e.g., "5.15.0-103-generic").
 */
function parseKernelVersion(version: string): number[] | null {
	const match = version.match(/^(\d+)\.(\d+)\.(\d+)/);
	if (!match) return null;
	return [parseInt(match[1], 10), parseInt(match[2], 10), parseInt(match[3], 10)];
}

/**
 * Parse macOS version string (e.g., "13.2.1").
 */
function parseMacOSVersion(version: string): number[] | null {
	const parts = version.split('.').map(p => parseInt(p, 10));
	if (parts.length < 2) return null;
	return parts;
}