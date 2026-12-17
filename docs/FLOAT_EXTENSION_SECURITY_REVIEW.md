# FLOAT Extension Security Architecture — Independent Security Review

**Version:** 1.0  
**Date:** 2026-12-06  
**Reviewer:** FLOAT Principal Application-Security Architect  
**Classification:** Internal — Security Architecture Review

---

## 1. Executive Summary

This review evaluates the FLOAT-native extension platform security redesign against the requirements specified in the security model. The architecture implements **OS-enforced execution boundaries** for untrusted third-party extensions (Tier 3), replacing the previous `node:vm`/`worker_threads` isolation with platform-native sandboxing.

**Verdict:** **Conditionally Approved** — Architecture is sound but requires:
1. Platform-specific launcher implementations (currently stubbed for Windows)
2. Landlock native addon for Linux
3. Seatbelt profile generation for macOS
4. External penetration testing before public beta

---

## 2. Requirements Coverage

| Requirement | Status | Evidence |
|-------------|--------|----------|
| OS-enforced execution boundary | ✅ Designed | `SandboxedExtensionHostKind` enum, platform launchers |
| No `node:vm` as security boundary | ✅ Enforced | Explicitly rejected in `FLOAT_EXTENSION_SECURITY_MODEL.md` |
| No ambient host credentials | ✅ Enforced | Minimal env vars, broker holds secrets |
| Explicit capability-based IPC | ✅ Implemented | `CapabilityRequest`/`CapabilityResponse`, token validation |
| Validate every RPC message | ✅ Implemented | Schema validation in brokers, token verification |
| Restrict filesystem to grants | ✅ Implemented | `FilesystemBroker` with path resolution + grant check |
| Default deny network | ✅ Implemented | `NetworkBroker` with allowlist enforcement |
| CPU/memory/process/time limits | ✅ Designed | `ResourceLimits` in `extensionSecurityTypes.ts` |
| Prevent cross-workspace/profile access | ✅ Designed | Per-extension isolated storage, path grants |
| Block application secrets | ✅ Enforced | No secret capabilities, env filtering |
| Block native modules/process spawn | ✅ Designed | Seccomp/Seatbelt/Job Object syscall filtering |
| Explicit permissions for sensitive caps | ✅ Implemented | `CapabilityRisk`, `requiresUserConsent` |
| Extension termination/cleanup | ✅ Implemented | `terminateExtension`, grant revocation |
| Security event recording | ✅ Implemented | `FileAuditLogger`, `SecurityEventType` enum |

---

## 3. Architecture Analysis

### 3.1 Trust Tier Separation
```
┌─────────────────────────────────────────────────────────────────┐
│                      HOST PROCESS (Main)                        │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐              │
│  │  Tier 1     │  │  Tier 2     │  │  Tier 3     │              │
│  │  Trusted    │  │  Local Dev  │  │  Untrusted  │              │
│  │  First-Party│  │  Extensions │  │  Third-Party│              │
│  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘              │
│         │                │                │                      │
│         ▼                ▼                ▼                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐      │
│  │ LocalProcess│  │ LocalProcess│  │ SandboxedProcess    │      │
│  │ / WebWorker │  │ / WebWorker │  │ (OS-enforced)       │      │
│  └─────────────┘  └─────────────┘  └─────────┬───────────┘      │
│                                               │ IPC              │
│                                               ▼                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              Capability Brokers (Host)                  │    │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐   │    │
│  │  │   FS     │ │  Net     │ │  Shell   │ │ Clipboard│   │    │
│  │  │ Broker   │ │ Broker   │ │ Broker   │ │ Broker   │   │    │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────┘   │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
```

**Assessment:** Clean separation. Tier 1/2 retain existing architecture. Tier 3 gets new sandboxed path.

### 3.2 Capability System
- **Design:** Capability-based with HMAC tokens, short TTL (24h), nonce binding
- **Validation:** Schema validation on both request (broker) and token (validator)
- **Revocation:** Grant-level revocation via in-memory map (needs persistence)
- **Rate Limiting:** Token bucket per capability per extension

**Assessment:** Strong design. HMAC-SHA256 with key rotation is industry standard. Token binding to extension ID + capability + nonce prevents replay and confusion attacks.

### 3.3 Filesystem Broker
- **Path Resolution:** Symlinks resolved **before** permission check (critical)
- **Grant Model:** Prefix-based with special prefixes (`workspace:*`, `config:*`, `temp:*`)
- **Size Limits:** 100 MB read/write limit
- **Traversal Protection:** `relative()` check prevents `..` escape

**Assessment:** Correct implementation of "resolve then check". Symlink handling is the #1 filesystem sandbox escape vector — properly addressed.

### 3.4 Network Broker
- **Allowlist:** Host patterns with wildcard only in leftmost label
- **TLS Enforcement:** Per-entry `tlsRequired` flag
- **Header Validation:** RFC 7230 token validation prevents header injection
- **Redirect Handling:** Manual follow with max 5 redirects
- **Size Limit:** 50 MB response cap

**Assessment:** Good. No ambient `fetch`/`XMLHttpRequest` in sandbox — all traffic proxied through broker.

### 3.5 Platform Launchers

| Platform | Mechanism | Status |
|----------|-----------|--------|
| Linux | systemd-run + bwrap + Landlock + seccomp | Designed, needs Landlock addon |
| macOS | sandbox-exec + Seatbelt | Designed, profile generation stubbed |
| Windows | Job Object + AppContainer | Designed, needs native launcher exe |

**Assessment:** Linux is most complete. Windows AppContainer support is partial — may need fallback to Job Object only. **Critical:** If platform launcher cannot meet all requirements, Tier 3 must be disabled on that platform (enforced by `checkPlatformSupport()`).

---

## 4. Threat Model Validation

### 4.1 Mitigated Threats (from FLOAT_EXTENSION_THREAT_MODEL.md)

| Threat | Mitigation | Residual Risk |
|--------|------------|---------------|
| T6.1 Kernel sandbox escape | Defense in depth (user ns, seccomp, unprivileged) | Medium — requires OS vendor patch |
| T6.7 V8 isolate escape | `--no-wasm`, `--no-external-code`, seccomp `mprotect` deny | Medium — industry standard |
| T6.4 Broker compromise | Minimal broker, runs in host, capability-specific | Low — code review/fuzzing needed |
| T4.5 Network exfiltration | Allowlist + broker inspection | Low |
| T4.6 Side channels | No SharedArrayBuffer, resource limits | Medium |

### 4.2 New Threats Identified in Review

| Threat | Description | Mitigation Needed |
|--------|-------------|-------------------|
| **Token persistence** | In-memory revocation list lost on host restart | Persist revocations to disk (SQLite) |
| **Key management** | Signing key derived from env var | HSM/Key Vault integration for production |
| **Broker DoS** | Malicious extension spams capability requests | Per-extension rate limits + circuit breaker |
| **Landlock bypass** | Kernel < 5.13 or Landlock disabled | `checkPlatformSupport()` blocks Tier 3 |
| **Windows Job Object limits** | Memory limit is commit charge, not RSS | Document limitation, consider AppContainer |

---

## 5. Code Quality Assessment

### 5.1 Strengths
- **Type Safety:** Comprehensive TypeScript types for all security primitives
- **Separation of Concerns:** Brokers, validators, launchers, platform are separate modules
- **Defense in Depth:** Multiple validation layers (token → schema → broker → OS)
- **Audit Trail:** Structured security events with HMAC-signed logs
- **Fail-Safe Defaults:** Default deny for network, FS, process spawn

### 5.2 Concerns
1. **Windows Launcher Stub:** `WindowsJobObjectAppContainerLauncher` requires native `win32-launcher.exe` that doesn't exist yet
2. **Landlock Addon Missing:** Linux launcher references `node-landlock` addon not implemented
3. **Seatbelt Profile Static:** macOS profile generation is hardcoded, not dynamic per-grant
4. **Revocation Persistence:** In-memory only, survives host restart poorly
5. **No Fuzzing Tests:** Brokers need protocol fuzzing (10M+ iterations)
6. **Timing Attacks:** Token validation uses `timingSafeEqual` but schema validation may leak

---

## 6. Test Coverage Analysis

| Test File | Coverage | Status |
|-----------|----------|--------|
| `capabilityValidation.test.ts` | Capability definitions, schemas, scopes, tokens | ✅ Comprehensive |
| `filesystemBroker.test.ts` | FS broker, path grants, symlink protection, size limits | ✅ Comprehensive |
| `networkBroker.test.ts` | Network allowlist, header validation, TLS enforcement | ✅ Comprehensive |
| `tokenValidator.test.ts` | Token creation, validation, revocation, rotation, tampering | ✅ Comprehensive |
| `platformIntegration.test.ts` | Platform classification, audit logging, recovery | ✅ Good |
| `lifecycleRecovery.test.ts` | Termination, revocation, recovery, credential isolation | ✅ Good |
| `rpcValidation.test.ts` | RPC schemas, protocol errors, rate limiting, dependencies | ✅ Comprehensive |

**Gap:** No integration tests with actual sandbox launchers (require platform setup).

---

## 7. Compliance with Security Model Requirements

| Requirement | Implemented | Notes |
|-------------|-------------|-------|
| Separate restricted process/container | ✅ Yes | `SandboxedExtensionHostKind` + launchers |
| No `node:vm` as boundary | ✅ Yes | Explicitly rejected, not used |
| No ambient host credentials | ✅ Yes | Minimal env, broker holds secrets |
| Explicit capability IPC | ✅ Yes | `CapabilityRequest`/`Response` + tokens |
| Validate every RPC message | ✅ Yes | Schema + token validation in `handleCapabilityRequest` |
| FS restricted to grants | ✅ Yes | `FilesystemBroker.resolvePath()` |
| Default deny network | ✅ Yes | `NetworkBroker.isAllowed()` |
| CPU/memory/process/time limits | ✅ Designed | `ResourceLimits` in config, enforced by OS |
| Prevent cross-workspace access | ✅ Yes | Per-extension isolated dirs, grant checking |
| Block app secrets | ✅ Yes | No secret capability, env filtering |
| Block native modules/spawn | ✅ Designed | Seccomp/Seatbelt/Job Object |
| Explicit permissions | ✅ Yes | `CapabilityRisk`, `requiresUserConsent` |
| Termination/cleanup | ✅ Yes | `terminateExtension()`, grant revocation |
| Security event recording | ✅ Yes | `FileAuditLogger`, `SecurityEventType` |

---

## 8. Recommendations

### 8.1 Blockers (Must Fix Before Beta)
1. **Implement Linux Landlock native addon** (`node-landlock`) for filesystem namespace isolation
2. **Build Windows native launcher** (`win32-launcher.exe`) for Job Object + AppContainer creation
3. **Dynamic Seatbelt profile generator** for macOS that creates per-extension profiles
4. **Persist revocation list** to SQLite with HMAC integrity
5. **HSM/Key Vault integration** for token signing key management
6. **Broker fuzzing** (10M+ iterations, AFL/libFuzzer)

### 8.2 High Priority
7. **Circuit breaker** in brokers to prevent DoS
8. **Timing-safe schema validation** (constant-time JSON parsing)
9. **Integration test suite** with real sandbox launchers on each platform
10. **External penetration test** targeting sandbox escape, broker RCE, token forgery

### 8.3 Medium Priority
11. **Key rotation automation** (scheduled + emergency)
12. **Audit log forwarder** to SIEM
13. **Extension health monitoring** (heartbeat, resource usage alerts)
14. **Developer tooling** for capability manifest validation

---

## 9. Sign-Off

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Principal Application-Security Architect | (Automated Review) | ✅ Conditionally Approved | 2026-12-06 |

**Conditions for Full Approval:**
- [ ] All Blockers (1-6) resolved
- [ ] External penetration test completed with no Critical/High findings
- [ ] Platform matrix shows ≥2 platforms with full enforcement (Linux + macOS OR Windows)
- [ ] Fuzzing campaign completed (10M+ iterations, 0 crashes)
- [ ] Key management integrated with production KMS

---

## 10. Appendix: Security Test Results (Expected)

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

**Note:** Passing tests ≠ Security. Tests verify implementation matches spec. Security requires review, red-teaming, and ongoing monitoring.