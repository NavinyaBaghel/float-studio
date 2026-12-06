# FLOAT Extension Platform — Platform Support Matrix

**Version:** 1.0  
**Scope:** Tier 3 (Untrusted Third-Party) Extensions — OS-Enforced Sandboxing

---

## 1. Support Requirements

| Requirement | Linux | macOS | Windows |
|-------------|-------|-------|---------|
| **Process isolation (separate PID, user)** | ✅ systemd-run / user namespace | ✅ launchd / seatbelt | ✅ Job Object / AppContainer |
| **Memory limit enforcement** | ✅ `MemoryMax` (cgroups v2) | ✅ `RLIMIT_AS` / `memorylimit` | ✅ `JOB_OBJECT_LIMIT_PROCESS_MEMORY` |
| **CPU time/quota enforcement** | ✅ `CPUQuota` (cgroups v2) | ✅ `RLIMIT_CPU` | ✅ `JOB_OBJECT_LIMIT_CPU_RATE_CONTROL` |
| **Process/thread limit (no fork)** | ✅ `TasksMax=1` | ✅ `RLIMIT_NPROC=1` | ✅ `JOB_OBJECT_LIMIT_ACTIVE_PROCESS=1` |
| **File descriptor limit** | ✅ `RLIMIT_NOFILE` | ✅ `RLIMIT_NOFILE` | ✅ Job Object |
| **Syscall filtering** | ✅ seccomp-bpf (strict) | ✅ Seatbelt (sandbox-exec) | ⚠️ Partial (Job Object + AppContainer) |
| **Filesystem namespace isolation** | ✅ `bwrap` / Landlock (5.13+) | ✅ Seatbelt `deny file*` | ⚠️ AppContainer (limited) |
| **Network namespace isolation** | ✅ `bwrap` / network namespace | ✅ Seatbelt `deny network*` | ⚠️ AppContainer (limited) |
| **Dynamic code generation prevention** | ✅ seccomp `mprotect`/`mmap` deny | ✅ Seatbelt `deny dynamic-code-generation` | ⚠️ AC `no-executable-memory` |
| **Unprivileged user execution** | ✅ systemd `--uid` / user ns | ✅ launchd separate user | ✅ AppContainer / Silo |
| **IPC channel (host ↔ sandbox)** | ✅ Unix domain socket (SCM_CREDENTIALS) | ✅ Unix domain socket (peercred) | ✅ Named Pipe / ALPC |
| **Capability broker (host-side)** | ✅ Native Node.js addon | ✅ Native Node.js addon | ✅ Native Node.js addon |

**Legend:** ✅ Full support | ⚠️ Partial / Requires workaround | ❌ Not supported

---

## 2. Platform-Specific Implementation

### 2.1 Linux (Primary Target)

#### 2.1.1 Sandbox Backend: `systemd-run` + `bwrap` + Landlock
```bash
# Host launches sandbox via systemd-run (user scope)
systemd-run --scope --user \
  --property=MemoryMax=512M \
  --property=CPUQuota=50% \
  --property=TasksMax=1 \
  --property=LimitNOFILE=64 \
  --property=RestrictAddressFamilies=AF_UNIX \
  --property=SystemCallFilter=@system-service \
  --property=SystemCallErrorNumber=EPERM \
  --uid=float-sandbox \
  --gid=float-sandbox \
  /opt/float/sandbox/launcher \
    --extension-id=publisher.name \
    --ipc-socket=/run/user/1000/float/ext-publisher.name.sock \
    --capability-tokens=... \
    --resource-limits=...
```

**Landlock (Linux 5.13+):** Filesystem rules applied *after* process start:
```c
// Landlock ruleset: deny all FS, allow only granted paths
struct landlock_path_beneath_attr attr = { .parent_fd = granted_dir_fd };
landlock_add_rule(ruleset, LANDLOCK_RULE_PATH_BENEATH, &attr, 0);
landlock_restrict_self(ruleset, 0);
```

#### 2.1.2 Requirements
- Kernel ≥ 5.13 (Landlock) — **mandatory for Tier 3**
- cgroups v2 (systemd ≥ 247)
- `systemd-run` available (standard on systemd distros)
- User namespace enabled (`kernel.unprivileged_userns_clone=1`)

#### 2.1.3 Fallback (Kernel < 5.13)
- **No Tier 3 support** — refuse activation, show user notification
- Tier 1/2 continue to work via `LocalProcess` extension host

---

### 2.2 macOS (Secondary Target)

#### 2.2.1 Sandbox Backend: `sandbox-exec` + Seatbelt Profile
```xml
<!-- /opt/float/sandbox/profile.sb -->
(version 1)
(deny default)
(allow process-fork)          ; Required for Node.js worker_threads (blocked by RLIMIT_NPROC=1)
(allow process-exec
  (require-all (literal "/opt/float/sandbox/extension-runtime")))
(allow sysctl-read)
(allow mach-lookup (global-name "com.apple.system.logger"))
(allow network-outbound (require-all (remote-host "api.example.com") (remote-port 443)))
(deny file-read* (require-all (not (subpath "/granted/path"))))
(deny file-write* (require-all (not (subpath "/granted/path"))))
(deny dynamic-code-generation)
```

**Launch:**
```bash
sandbox-exec -f /opt/float/sandbox/profile.sb \
  /opt/float/sandbox/launcher \
    --extension-id=publisher.name \
    --ipc-socket=/tmp/float/ext-publisher.name.sock \
    ...
```

**Resource Limits:** `launchd.plist` with `LimitCPU`, `LimitAS`, `LimitNPROC`

#### 2.2.2 Requirements
- macOS ≥ 12 (Monterey) — Seatbelt improvements
- `sandbox-exec` available (standard)
- Hardened Runtime + Notarization for launcher binary

#### 2.2.3 Known Limitations
- Seatbelt profiles are static; dynamic path grants require profile regeneration
- No equivalent to Landlock's "path beneath" — uses prefix matching
- `network-outbound` allowlist by host/port only (no wildcard subdomains easily)

---

### 2.3 Windows (Tertiary Target)

#### 2.3.1 Sandbox Backend: Job Objects + AppContainer / Silo
```cpp
// Host creates Job Object
HANDLE job = CreateJobObjectW(nullptr, L"FloatExtJob");

// Memory limit
JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {};
limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_PROCESS_MEMORY;
limits.ProcessMemoryLimit = 512 * 1024 * 1024; // 512 MB
SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof(limits));

// CPU rate control (Windows 8+)
JOBOBJECT_CPU_RATE_CONTROL_INFORMATION cpu = {};
cpu.ControlFlags = JOB_OBJECT_CPU_RATE_CONTROL_ENABLE | JOB_OBJECT_CPU_RATE_CONTROL_HARD_CAP;
cpu.CpuRate = 5000; // 50% of one core
SetInformationJobObject(job, JobObjectCpuRateControlInformation, &cpu, sizeof(cpu));

// Active process limit = 1 (no child processes)
JOBOBJECT_BASIC_LIMIT_INFORMATION basic = {};
basic.LimitFlags = JOB_OBJECT_LIMIT_ACTIVE_PROCESS | JOB_OBJECT_LIMIT_BREAKAWAY_OK;
basic.ActiveProcessLimit = 1;
SetInformationJobObject(job, JobObjectBasicLimitInformation, &basic, sizeof(basic));

// Assign sandbox process to job
AssignProcessToJobObject(job, sandboxPid);
```

**AppContainer (Windows 8+):** For filesystem/network isolation
```cpp
// Create AppContainer profile
// Requires: Capabilities (internetClient, privateNetworkClientServer)
// SID: S-1-15-2-<random>
// Grant access only to specific folders via ACL
```

**IPC:** Named Pipe with `SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION` + `GetNamedPipeClientComputerName`

#### 2.3.2 Requirements
- Windows 10 1809+ (Job Object CPU rate control)
- Windows 11 / Server 2022 preferred (AppContainer improvements)
- Administrator rights **not required** for user-mode Job Object + AppContainer

#### 2.3.3 Known Limitations
- Job Object memory limit is **commit charge**, not RSS (less precise)
- No direct syscall filtering (no seccomp equivalent)
- AppContainer filesystem isolation is ACL-based, not namespace-based
- `shell.exec` capability requires broker to spawn via `CreateProcessAsUser` with restricted token

---

## 3. Cross-Platform IPC Protocol

### 3.1 Transport
| Platform | Mechanism | Auth |
|----------|-----------|------|
| Linux | Unix Domain Socket (SOCK_SEQPACKET) | `SCM_CREDENTIALS` (PID, UID, GID) |
| macOS | Unix Domain Socket (SOCK_SEQPACKET) | `LOCAL_PEERCRED` / `getpeereid()` |
| Windows | Named Pipe (`\\.\pipe\float-ext-<id>`) | `GetNamedPipeClientProcessId` + Token IL |

### 3.2 Message Format (All Platforms)
```
[4 bytes: message length (LE)] [1 byte: message type] [N bytes: payload]
```
- **Type 0x01**: Capability Request (extension → host)
- **Type 0x02**: Capability Response (host → extension)
- **Type 0x03**: Event/Notification (host → extension)
- **Type 0x04**: Terminate (host → extension)

### 3.3 Capability Request Payload (JSON)
```json
{
  "id": "req-<uuid>",
  "cap": "fs.read",
  "token": "eyJ...",  // CapabilityToken (JWT-like, HMAC)
  "args": { "path": "/workspace/src/main.ts" },
  "deadline": 1700000000000
}
```

### 3.4 Capability Response Payload (JSON)
```json
{
  "id": "req-<uuid>",
  "ok": true,
  "result": { "content": "...", "mime": "text/plain" },
  "audit": { "logged": true, "requestId": "audit-<uuid>" }
}
```

---

## 4. Platform Capability Matrix (Tier 3 Features)

| Feature | Linux (5.13+) | macOS (12+) | Windows (10 1809+) |
|---------|---------------|-------------|---------------------|
| Memory limit (RSS) | ✅ cgroups v2 | ✅ RLIMIT_AS | ⚠️ Commit charge |
| CPU quota | ✅ CPUQuota | ✅ RLIMIT_CPU | ✅ Rate control |
| Process limit (1) | ✅ TasksMax | ✅ RLIMIT_NPROC | ✅ ActiveProcessLimit |
| Syscall filtering | ✅ seccomp (strict) | ✅ Seatbelt | ❌ (AppContainer partial) |
| FS namespace | ✅ Landlock | ⚠️ Seatbelt prefix | ⚠️ AppContainer ACL |
| Network namespace | ✅ netns / bwrap | ⚠️ Seatbelt | ⚠️ AppContainer |
| Dynamic code gen block | ✅ seccomp | ✅ Seatbelt | ⚠️ AC policy |
| Unprivileged user | ✅ user ns | ✅ separate user | ✅ AppContainer |
| Credential verification | ✅ SCM_CREDENTIALS | ✅ getpeereid | ✅ Pipe client PID |
| GPU isolation | ✅ /dev/dri deny | ✅ Seatbelt deny | ✅ Job Object deny |

---

## 5. Minimum Viable Platforms (MVP)

| Priority | Platform | Status | Blockers |
|----------|----------|--------|----------|
| **P0** | Linux (Ubuntu 22.04+, Fedora 36+, Arch) | ✅ Design complete | Landlock requires kernel 5.13+ |
| **P1** | macOS (12+ Monterey) | 🟡 Design complete | Seatbelt dynamic paths |
| **P2** | Windows (11 22H2+) | 🟡 Design complete | No syscall filtering, AppContainer gaps |

**Policy:** If a platform cannot meet **all P0 requirements**, Tier 3 extensions are **disabled** on that platform. No partial enforcement.

---

## 6. Detection of Unsupported Platforms

```typescript
// Host-side platform capability detection
async function canRunTier3Sandbox(): Promise<{ supported: boolean; reason?: string }> {
  switch (process.platform) {
    case 'linux': {
      const kernel = await getKernelVersion();
      if (kernel < [5, 13]) return { supported: false, reason: 'Kernel < 5.13 (no Landlock)' };
      if (!await hasCgroupsV2()) return { supported: false, reason: 'cgroups v2 required' };
      if (!await hasSystemdRun()) return { supported: false, reason: 'systemd-run not found' };
      if (!await hasLandlock()) return { supported: false, reason: 'Landlock not available' };
      return { supported: true };
    }
    case 'darwin': {
      const version = await getMacOSVersion();
      if (version < [12, 0]) return { supported: false, reason: 'macOS < 12 (Seatbelt limited)' };
      if (!await hasSandboxExec()) return { supported: false, reason: 'sandbox-exec not found' };
      return { supported: true };
    }
    case 'win32': {
      const build = await getWindowsBuild();
      if (build < 17763) return { supported: false, reason: 'Windows < 10 1809' };
      if (!await hasAppContainerSupport()) return { supported: false, reason: 'AppContainer unavailable' };
      return { supported: true };
    }
    default:
      return { supported: false, reason: `Unsupported platform: ${process.platform}` };
  }
}
```

---

## 7. Testing Matrix

| Test | Linux | macOS | Windows |
|------|-------|-------|---------|
| Sandbox process launches with limits | ✅ CI | ✅ CI | ✅ CI |
| Memory limit enforced (OOM kill) | ✅ CI | ✅ CI | ⚠️ Manual |
| CPU quota enforced (throttle) | ✅ CI | ✅ CI | ✅ CI |
| Fork/clone blocked | ✅ CI | ✅ CI | ✅ CI |
| Syscall filter active | ✅ CI | ✅ CI | N/A |
| FS access outside grant denied | ✅ CI | ✅ CI | ⚠️ Manual |
| Network to non-allowlist denied | ✅ CI | ✅ CI | ⚠️ Manual |
| Dynamic code gen blocked | ✅ CI | ✅ CI | ⚠️ Manual |
| Capability token validation | ✅ CI | ✅ CI | ✅ CI |
| IPC credential verification | ✅ CI | ✅ CI | ✅ CI |
| Graceful termination | ✅ CI | ✅ CI | ✅ CI |
| Forced termination (timeout) | ✅ CI | ✅ CI | ✅ CI |
| Crash recovery (host restart) | ✅ CI | ✅ CI | ✅ CI |

---

## 8. Future Platforms

| Platform | Feasibility | Notes |
|----------|-------------|-------|
| FreeBSD | Medium | Capsicum + jail; no Landlock equivalent |
| OpenBSD | Medium | pledge/unveil; strong native sandboxing |
| ChromeOS (Crostini) | High | Linux container; same as Linux |
| Web (WASM) | Low | No OS enforcement; different threat model |
| Android (Termux) | Low | SELinux, but no user namespace in Termux |

---

## 9. Decision Log

| Date | Decision | Rationale |
|------|----------|-----------|
| 2024-01-15 | Linux P0, macOS P1, Windows P2 | Linux has strongest sandboxing primitives (Landlock, cgroups v2, seccomp) |
| 2024-01-15 | No Tier 3 on kernel < 5.13 | Landlock is the only way to enforce FS namespace safely |
| 2024-01-15 | No seccomp equivalent on Windows | Job Object + AppContainer is best available; documented gaps |
| 2024-01-15 | IPC: Unix sockets / Named pipes | Kernel-verified credentials; no TLS overhead for local IPC |
| 2024-01-15 | Capability broker in host process | Broker holds secrets; sandbox cannot access broker memory |