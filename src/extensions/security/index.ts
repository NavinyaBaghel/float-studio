/**
 * FLOAT Extension Security Platform — Public API
 *
 * Main entry point for the secure extension platform.
 */

// Core types
export * from './extensionSecurityTypes.js';

// Capabilities
export * from './capabilities.js';

// Token validation
export * from './tokenValidator.js';

// Brokers
export { FilesystemBroker } from './filesystemBroker.js';
export { NetworkBroker } from './networkBroker.js';

// Sandbox launchers
export {
	BaseSandboxLauncher,
	LinuxSystemdBwrapLauncher,
	LinuxSystemdLandlockLauncher,
	MacOSSandboxExecLauncher,
	WindowsJobObjectAppContainerLauncher,
	WindowsJobObjectLauncher,
	getPlatformLauncher,
	checkPlatformSupport
} from './sandboxLauncher.js';

// Main platform
export { FloatExtensionSecurityPlatform, FileAuditLogger } from './floatExtensionPlatform.js';

// Runtime (for sandboxed process)
export { extensionAPI, initializeExtensionRuntime } from './runtime/extensionRuntime.js';