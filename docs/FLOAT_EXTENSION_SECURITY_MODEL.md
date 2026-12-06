# FLOAT Extension Security Model

**Version:** 1.0  
**Status:** Design Phase  
**Classification:** Internal — Security Architecture

---

## 1. Executive Summary

This document defines the security model for the FLOAT-native extension platform. The model classifies extensions into three trust tiers and enforces **operating-system-enforced execution boundaries** for untrusted third-party extensions. **Node.js `vm` and `worker_threads` are explicitly rejected as security boundaries.**

---

## 2. Extension Trust Classification

### 2.1 Tier 1: Trusted First-Party Extensions
- **Source:** FLOAT core team, vetted partners
- **Distribution:** Bundled with application, signed releases
- **Isolation:** Worker-based lifecycle isolation (existing `ExtensionHostKind.LocalProcess` / `LocalWebWorker`)
- **Capabilities:** Full host API surface (subject to capability gating)
- **Persistence:** SQLite extension store with full trust

### 2.2 Tier 2: Locally Installed Developer Extensions
- **Source:** Developer's own workspace, `extensionDevelopmentPath`
- **Distribution:** Local filesystem, unsigned
- **Isolation:** Worker-based lifecycle isolation (same as Tier 1)
- **Capabilities:** Full host API surface (developer mode)
- **Persistence:** SQLite extension store, developer-scoped

### 2.3 Tier 3: Untrusted Third-Party Extensions
- **Source:** Extension marketplace, unsigned third parties
- **Distribution:** Marketplace, arbitrary publishers
- **Isolation:** **OS-enforced process/container boundary** (new `ExtensionHostKind.SandboxedProcess`)
- **Capabilities:** Explicit capability-based IPC only — **no ambient authority**
- **Persistence:** Isolated SQLite database per extension, no cross-extension access
- **Network:** Default deny; explicit allowlist per extension
- **Filesystem:** Default deny; explicit grant per capability
- **Resources:** CPU, memory, pids, wall-time limits enforced by OS

---

## 3. Security Boundaries

### 3.1 Rejected Boundaries
| Mechanism | Reason for Rejection |
|-----------|---------------------|
| `node:vm` (VM contexts) | Same process — no memory protection, `globalThis` leakage, prototype pollution, `process` access |
| `node:worker_threads` | Shared memory (`SharedArrayBuffer`), same process credentials, `process` access, no syscall filtering |
| `iframe`/`webview` (renderer) | Same renderer process, site isolation not guaranteed for `file:`/`vscode-remote:` schemes |
| Electron `contextIsolation` | Bypassable via prototype pollution, `preload` scripts have Node access |

### 3.2 Enforced Boundaries

#### 3.2.1 Sandboxed Process (`ExtensionHostKind.SandboxedProcess`)
- **Linux:** `systemd-run --scope --user --property=MemoryMax=... --property=CPUQuota=... --property=TasksMax=...` + `bwrap`/`landlock`/`seccomp`
- **macOS:** `sandbox-exec` with Seatbelt profile + `launchd` resource limits
- **Windows:** Job Objects (`CreateJobObject` + `JOB_OBJECT_LIMIT_*`) + AppContainer / Silo
- **Fallback:** If no safe backend exists on platform → **refuse to activate Tier 3 extensions**

#### 3.2.2 Capability-Based IPC
```
┌─────────────────────────────────────────────────────────────┐
│                    Host Process (Main)                      │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────┐  │
│  │ Capability      │  │ Filesystem      │  │ Network     │  │
│  │ Registry        │  │ Broker          │  │ Broker      │  │
│  └────────┬────────┘  └────────┬────────┘  └──────┬──────┘  │
│           │                    │                    │         │
│           ▼                    ▼                    ▼         │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │              Validated Capability RPC Protocol          │  │
│  │  • Schema validation (JSON Schema / Protocol Buffers)   │  │
│  │  • Capability token verification (HMAC + expiration)    │  │
│  │  • Rate limiting per capability                         │  │
│  │  • Audit logging (all calls, arguments, results)        │  │
│  └─────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼ (Unix domain socket / named pipe / Windows ALPC)
┌─────────────────────────────────────────────────────────────┐
│              Sandboxed Extension Process                    │
│  • No ambient `process` / `globalThis` / `require`          │
│  • No `child_process`, `fs`, `net`, `crypto` (host secrets) │
│  • Only `postMessage` / `MessageChannel` to host            │
│  • V8 isolate with `--no-wasm` / `--no-external-code`       │
│  • Seccomp / Seatbelt / Job Object syscall filtering        │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. Capability System

### 4.1 Capability Definition
```typescript
interface Capability {
  readonly id: string;                    // e.g., "fs.read", "net.connect", "shell.exec"
  readonly version: number;               // Schema version
  readonly schema: JSONSchema;            // Input validation schema
  readonly outputSchema?: JSONSchema;     // Output validation schema
  readonly risk: 'low' | 'medium' | 'high' | 'critical';
  readonly requiresUserConsent: boolean;  // Per-invocation or per-session
  readonly rateLimit?: { max: number; windowMs: number };
}
```

### 4.2 Core Capabilities (Host-Defined)
| Capability | Risk | Description |
|------------|------|-------------|
| `fs.read` | medium | Read file(s) from explicitly granted paths |
| `fs.write` | high | Write file(s) to explicitly granted paths |
| `fs.list` | low | List directory contents (granted paths only) |
| `net.connect` | high | Outbound TCP/TLS to allowlisted hosts:ports |
| `net.listen` | critical | Inbound listener (rarely granted) |
| `shell.exec` | critical | Spawn subprocess (blocked by default) |
| `clipboard.read` | medium | Read clipboard |
| `clipboard.write` | low | Write clipboard |
| `window.create` | low | Create UI windows/webviews |
| `secret.get` | critical | **Never granted to Tier 3** — host credentials |
| `extension.install` | critical | Install other extensions |
| `workspace.read` | medium | Read workspace metadata (not file contents) |

### 4.3 Capability Grant Flow
1. Extension declares `capabilities` in `package.json` (manifest)
2. On install: Host validates manifest, checks marketplace signatures
3. On first activation: Host presents consent dialog (per capability, per risk)
4. User grants/denies → Host issues **short-lived capability tokens** (JWT/HMAC)
5. Extension includes token in each RPC call
6. Host verifies token, validates arguments against schema, enforces rate limit
7. Host executes capability via **privileged broker process** (not in extension process)
8. Result returned via validated RPC response

### 4.4 Capability Token Format
```typescript
interface CapabilityToken {
  cap: string;           // Capability ID
  ext: string;           // Extension ID (publisher.name)
  iat: number;           // Issued at (Unix ms)
  exp: number;           // Expires at (Unix ms) — max 24h
  nonce: string;         // Per-session nonce
  scope: string[];       // Granted paths / hosts / params
  sig: string;           // HMAC-SHA256(hostSecret, payload)
}
```

---

## 5. Filesystem Access Control

### 5.1 Default: No Access
- Extension process has **no filesystem syscalls** (seccomp/Seatbelt/Job Object)
- All file operations routed through **Filesystem Broker** in host

### 5.2 Explicit Grants
| Grant Type | Scope | Persistence |
|------------|-------|-------------|
| `workspace:*` | Current workspace root (read-only by default) | Session |
| `workspace:write` | Current workspace root (read-write) | Requires consent |
| `config:*` | Extension's config directory (`globalStoragePath`) | Permanent |
| `temp:*` | Per-extension temp directory (auto-cleaned) | Session |
| `user:path` | User-selected path (file picker) | Per-grant, revocable |

### 5.3 Path Validation
- Broker resolves symlinks **before** permission check
- Blocks traversal outside granted roots (`..`, symlinks, mount points)
- Case-sensitive on Linux/macOS, case-insensitive on Windows (per OS semantics)

---

## 6. Network Policy

### 6.1 Default: Deny All
- Extension process: **no `socket()`, `connect()`, `bind()` syscalls**
- No ambient `fetch`, `XMLHttpRequest`, `WebSocket` (patched to throw)

### 6.2 Explicit Allowlist (per extension)
```json
{
  "capabilities": {
    "net.connect": {
      "allow": [
        { "host": "api.example.com", "ports": [443], "tls": true },
        { "host": "*.internal.corp", "ports": [80, 443], "tls": true }
      ]
    }
  }
}
```
- Wildcards only in leftmost label (`*.example.com` not `*.*.com`)
- Host verifies TLS certificate (pinning optional)
- All connections via **Network Broker** (host process) — extension sees only request/response

---

## 7. Resource Limits (OS-Enforced)

| Resource | Limit (Default) | Mechanism |
|----------|-----------------|-----------|
| Memory (RSS) | 512 MiB | `MemoryMax` (systemd), `RLIMIT_AS` (macOS), Job Object (Windows) |
| CPU Time | 30 s / 60 s wall | `CPUQuota` (systemd), `RLIMIT_CPU` (macOS), Job Object (Windows) |
| Processes/Threads | 1 (no `fork`/`clone`) | `TasksMax=1`, `RLIMIT_NPROC=1`, `JOB_OBJECT_LIMIT_ACTIVE_PROCESS=1` |
| File Descriptors | 64 | `RLIMIT_NOFILE`, Job Object |
| Wall Time (activation) | 10 s | Host-enforced timeout + SIGKILL/TerminateProcess |
| GPU | Disabled | No device access |

---

## 8. Credential & Secret Isolation

### 8.1 Threat
Extensions must **never** access:
- Host API keys (LLM providers, telemetry, marketplace)
- User tokens (OAuth, Git credentials, SSH keys)
- Encryption keys (storage, sync, crash reporting)
- Internal service URLs / admin endpoints

### 8.2 Enforcement
| Layer | Mechanism |
|-------|-----------|
| Process | Extension process runs as **different user** (Linux: `systemd-run --user --uid=...`, macOS: separate `launchd` user, Windows: AppContainer) |
| Filesystem | Secrets stored in host-only locations (`~/.config/float/secrets/`, `%APPDATA%\Float\secrets\`) — **not** in extension `globalStoragePath` |
| IPC | No capability exposes secrets; `secret.get` capability **does not exist** for Tier 3 |
| Memory | Extension process has no access to host process memory (separate PID) |

---

## 9. Native Module & Process Spawning Block

### 9.1 Native Modules (`.node` addons)
- **Blocked:** Extension process cannot `dlopen` / `LoadLibrary` arbitrary `.node` files
- **Mechanism:** Seccomp `mprotect`/`mmap` filters, Seatbelt `deny dynamic-code-generation`, Job Object `JOB_OBJECT_LIMIT_BREAKAWAY_OK` disabled
- **Allowlist:** Only host-bundled native modules (pre-loaded in host broker)

### 9.2 Process Spawning
- **Blocked:** `child_process.spawn`, `exec`, `fork`, `worker_threads`
- **Mechanism:** Seccomp `clone`/`fork`/`vfork`/`execve` deny; Seatbelt `deny process-exec`; Job Object `JOB_OBJECT_LIMIT_ACTIVE_PROCESS=1`
- **Exception:** Host broker may spawn **on behalf of extension** via `shell.exec` capability (critical risk, requires explicit consent, audited)

---

## 10. Extension Lifecycle & Termination

### 10.1 Activation
1. Host validates extension manifest + signature
2. Host checks platform support for `SandboxedProcess`
3. Host creates sandboxed process with resource limits
4. Host establishes capability RPC channel (Unix socket / named pipe / ALPC)
5. Host sends `initData` (capabilities granted, workspace info, no secrets)
6. Extension acknowledges → **ready**

### 10.2 Graceful Termination
- Host sends `Terminate` capability RPC → Extension cleans up → exits(0)
- Host waits `gracePeriod` (default 3s) → **force kill** (SIGKILL / TerminateProcess)
- Host cleans up: revokes capability tokens, closes IPC, removes temp files

### 10.3 Crash / OOM / Timeout Handling
- Host monitors process via `waitpid` / `WaitForSingleObject` / `kqueue` / `IOCP`
- On abnormal exit: Host logs event, preserves extension state for recovery
- **No automatic restart** — requires user action or explicit policy

---

## 11. Security Event Logging (Audit Trail)

### 11.1 Logged Events
| Event | Fields |
|-------|--------|
| `extension.install` | extId, version, source, capabilitiesRequested, userConsent |
| `extension.activate` | extId, hostKind, capabilitiesGranted, resourceLimits |
| `capability.invoke` | extId, capability, argsHash, resultHash, durationMs, tokenValid |
| `capability.deny` | extId, capability, reason (expired/insufficient/unauthorized) |
| `fs.access` | extId, path, operation, granted/denied, brokerDecision |
| `net.connect` | extId, host, port, tls, allowed/denied |
| `resource.exhaust` | extId, resource (memory/cpu/pids), limit, actionTaken |
| `extension.terminate` | extId, reason (graceful/forced/crash/oom/timeout), exitCode |
| `extension.crash` | extId, signal, stackTrace (sanitized), minidumpRef |

### 11.2 Log Integrity
- Append-only, signed (HMAC) log files
- Rotated daily, retained 90 days
- Forwarded to SIEM if configured

---

## 12. Recovery After Application Restart

### 12.1 Persistent State
- Extension metadata (manifest, granted capabilities, consent) → SQLite (host-owned DB)
- Extension `globalStoragePath` → Per-extension isolated SQLite DB (host-managed)
- No extension code persisted in host process memory

### 12.2 Restart Flow
1. Host reads extension registry from SQLite
2. For each Tier 3 extension: re-verify manifest hash + signature
3. Re-create sandboxed process with same resource limits
4. Re-issue capability tokens (short-lived, new nonce)
5. Extension restores its state from its isolated DB

---

## 13. Platform Support Matrix

See: [FLOAT_EXTENSION_PLATFORM_MATRIX.md](./FLOAT_EXTENSION_PLATFORM_MATRIX.md)

---

## 14. Threat Model

See: [FLOAT_EXTENSION_THREAT_MODEL.md](./FLOAT_EXTENSION_THREAT_MODEL.md)

---

## 15. Compliance & Review

- **No Tier 3 extensions enabled in public beta** until:
  - Independent security review (external firm) completes
  - All tests in [Test Plan](#16) pass
  - Platform matrix shows ≥2 supported platforms with full enforcement
- **Annual re-review** required
- **Incident response plan** for escape vulnerabilities

---

## 16. Test Plan (Non-Exhaustive)

| Test ID | Description | Expected Result |
|---------|-------------|-----------------|
| SEC-001 | Unauthorized capability call (no token) | RPC rejected, audit logged |
| SEC-002 | Expired capability token | RPC rejected, token refresh required |
| SEC-003 | Capability argument schema violation | RPC rejected, validation error |
| SEC-004 | Filesystem read outside granted path | Broker denies, audit logged |
| SEC-005 | Filesystem write to granted path (no write grant) | Broker denies, audit logged |
| SEC-006 | Network connect to non-allowlisted host | Broker denies, audit logged |
| SEC-007 | Network connect to allowlisted host (TLS) | Broker allows, connection proxied |
| SEC-008 | Credential access via `process.env` | Extension process has no secrets |
| SEC-009 | Memory limit exceeded | OS kills process, host logs OOM |
| SEC-010 | CPU time limit exceeded | OS throttles/kills, host logs |
| SEC-011 | Process spawn attempt (`child_process`) | Syscall blocked, process terminates |
| SEC-012 | Native module load attempt | `dlopen`/`LoadLibrary` blocked |
| SEC-013 | Invalid RPC message (malformed) | Protocol rejects, connection closed |
| SEC-014 | Extension dependency resolution failure | Activation fails, no partial state |
| SEC-015 | Extension recovery after host restart | State restored, capabilities re-verified |
| SEC-016 | Capability rate limit exceeded | Subsequent calls rejected, audit logged |
| SEC-017 | Symlink traversal outside grant | Broker resolves, denies |
| SEC-018 | Cross-extension data access | Isolated DBs prevent access |

**Passing tests ≠ Security.** Tests verify implementation matches spec. Security requires review, red-teaming, and ongoing monitoring.