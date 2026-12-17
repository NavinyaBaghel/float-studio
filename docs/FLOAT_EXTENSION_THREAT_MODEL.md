# FLOAT Extension Platform — Threat Model

**Version:** 1.0  
**Methodology:** STRIDE + Attack Trees  
**Scope:** Tier 3 (Untrusted Third-Party) Extensions

---

## 1. Assets & Trust Boundaries

### 1.1 Assets (What We Protect)
| Asset | Classification | Impact if Compromised |
|-------|----------------|----------------------|
| User source code / workspace | Confidential | IP theft, competitive harm |
| Host API keys (LLM, telemetry, marketplace) | Secret | Unauthorized API usage, billing fraud, service abuse |
| User credentials (OAuth, Git, SSH) | Secret | Account takeover, lateral movement |
| Encryption keys (storage, sync) | Secret | Data decryption, tampering |
| Extension sandbox escape → Host RCE | Critical | Full host compromise, persistence |
| Cross-extension data leakage | Confidential | Extension A reads Extension B's data |
| User PII / telemetry | Confidential | Privacy violation, regulatory fines |

### 1.2 Trust Boundaries
```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           HOST PROCESS (Main)                               │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐ │
│  │ Capability      │  │ Filesystem      │  │ Network Broker              │ │
│  │ Registry        │  │ Broker          │  │ (TLS termination, allowlist)│ │
│  └────────┬────────┘  └────────┬────────┘  └──────────────┬──────────────┘ │
│           │                    │                          │                │
│           ▼                    ▼                          ▼                │
│  ┌─────────────────────────────────────────────────────────────────────┐   │
│  │                    Validated Capability RPC Protocol                │   │
│  │  (Schema validation, token verification, rate limiting, audit log)  │   │
│  └─────────────────────────────────────────────────────────────────────┘   │
└──────────────────────────────────┬────────────────────────────────────────┘
                                   │ IPC (Unix socket / Named pipe / ALPC)
                                   ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    SANDBOXED EXTENSION PROCESS (Tier 3)                     │
│  • No ambient authority (no process, fs, net, crypto, child_process)       │
│  • V8 isolate: --no-wasm --no-external-code                                │
│  • Seccomp / Seatbelt / Job Object: syscall filtering                      │
│  • Resource limits: Memory, CPU, PIDs, FDs, Wall-time                      │
│  • Runs as restricted user / AppContainer / Seatbelt profile               │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. STRIDE Analysis

### 2.1 Spoofing

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T1.1 | Extension spoofs another extension's ID in RPC | Capability tokens bound to `ext` claim; host verifies signature | Low |
| T1.2 | Malicious extension registers duplicate capability | Capability Registry enforces unique IDs; host-owned | Low |
| T1.3 | Extension forges capability token | HMAC-SHA256 with host secret; short expiry (24h max) | Low |
| T1.4 | Extension impersonates host in IPC | IPC channel bound to sandbox PID; host verifies peer credentials | Low |

### 2.2 Tampering

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T2.1 | Extension modifies RPC arguments in transit | IPC integrity (kernel-enforced); host re-validates all args | Low |
| T2.2 | Extension tampers with broker response | Broker runs in host process; extension cannot modify | Low |
| T2.3 | Extension modifies its own manifest at runtime | Manifest hash verified at activation; immutable in sandbox | Low |
| T2.4 | Extension tampers with another extension's storage | Per-extension isolated SQLite DBs; no cross-access | Low |
| T2.5 | Extension modifies host configuration | No capability grants host config write; broker denies | Low |

### 2.3 Repudiation

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T3.1 | Extension denies making capability call | Audit log: signed, append-only, includes token, args hash, timestamp | Low |
| T3.2 | Host cannot prove extension was terminated | Process exit logged with PID, exit code, signal, timestamp | Low |
| T3.3 | Malicious extension clears its audit trail | Audit log written by host (not extension); append-only | Low |

### 2.4 Information Disclosure

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T4.1 | Extension reads host process memory | Separate PID; no `process_vm_readv` / `ReadProcessMemory` | Low |
| T4.2 | Extension reads host secrets via `process.env` | Sandbox process has minimal env (no secrets); broker holds secrets | Low |
| T4.3 | Extension reads another extension's storage | Isolated SQLite DBs per extension; broker enforces | Low |
| T4.4 | Extension reads workspace files outside grant | FS Broker resolves symlinks, checks grant before read | Low |
| T4.5 | Extension exfiltrates data via allowed network | Network Broker: allowlist only; host can inspect/log all traffic | Medium |
| T4.6 | Extension leaks data via side channels (timing, cache) | V8 isolate + resource limits; no SharedArrayBuffer in sandbox | Medium |
| T4.7 | Extension accesses host clipboard without consent | `clipboard.read` capability requires user consent per invocation | Low |

### 2.5 Denial of Service

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T5.1 | Extension exhausts host memory via IPC | IPC message size limits; backpressure; broker queues bounded | Low |
| T5.2 | Extension exhausts host CPU via capability spam | Rate limiting per capability (token bucket); broker enforces | Low |
| T5.3 | Extension crashes sandbox repeatedly | Host tracks crash count; exponential backoff; max 3 → disable | Low |
| T5.4 | Extension holds capability token indefinitely | Short TTL (24h); host revokes on termination; nonce rotation | Low |
| T5.5 | Extension deadlocks broker | Broker uses async I/O; per-request timeouts; circuit breaker | Medium |
| T5.6 | Extension creates many sandbox processes | Host enforces max 1 sandbox per extension; `TasksMax=1` | Low |

### 2.6 Elevation of Privilege

| Threat | Description | Mitigation | Residual Risk |
|--------|-------------|------------|---------------|
| T6.1 | Sandbox escape → Host RCE (kernel exploit) | Minimal syscall surface (seccomp/Seatbelt/Job Object); unprivileged user | Medium |
| T6.2 | Sandbox escape → Other extension's data | Per-extension isolation; separate PIDs; no shared memory | Low |
| T6.3 | Capability token theft → Privilege escalation | Tokens bound to extension ID + nonce; short TTL; HMAC verified | Low |
| T6.4 | Extension exploits broker bug → Host RCE | Broker minimal, audited, runs in host (not sandbox); capability-specific | Medium |
| T6.5 | Extension uses `shell.exec` to escape | `shell.exec` blocked by default; if granted: broker spawns, not extension | Low |
| T6.6 | Extension loads malicious native addon | `dlopen`/`LoadLibrary` blocked by syscall filter | Low |
| T6.7 | Extension exploits V8 bug → Sandbox escape | `--no-wasm`, `--no-external-code`; V8 isolate; seccomp `mprotect` deny | Medium |
| T6.8 | Extension abuses `net.connect` to attack internal services | Allowlist only; broker enforces host/port; no metadata service access | Low |

---

## 3. Attack Trees

### 3.1 Goal: Achieve Host RCE from Tier 3 Extension
```
Host RCE
├── Sandbox Escape (Kernel)
│   ├── Seccomp bypass (CVE in kernel)
│   ├── Seatbelt bypass (CVE in XNU)
│   └── Job Object bypass (CVE in Windows)
├── V8 Exploit → Sandbox Process RCE → Kernel Exploit
│   ├── WASM JIT bug (mitigated: --no-wasm)
│   ├── External code execution (mitigated: --no-external-code)
│   └── Type confusion in V8 isolate
├── Broker Compromise
│   ├── Capability argument parsing bug → Host RCE
│   ├── IPC protocol deserialization bug
│   └── Broker logic flaw (TOCTOU, path traversal)
├── Capability Token Forgery
│   ├── HMAC key extraction (side channel)
│   ├── Token replay (mitigated: nonce + TTL)
│   └── Extension ID confusion (mitigated: token binding)
└── Supply Chain
    ├── Malicious extension in marketplace (mitigated: signature verification)
    └── Compromised host binary (out of scope)
```

### 3.2 Goal: Steal Host Secrets (API Keys, User Tokens)
```
Secret Theft
├── Direct Access
│   ├── process.env (mitigated: sandbox has no secrets)
│   ├── Host memory (mitigated: separate PID)
│   └── Host filesystem (mitigated: broker denies)
├── Indirect Access
│   ├── Capability `secret.get` (DOES NOT EXIST for Tier 3)
│   ├── Network exfiltration to attacker server (mitigated: allowlist)
│   ├── Filesystem write to attacker-controlled path (mitigated: grant required)
│   └── Clipboard (mitigated: requires consent)
└── Side Channels
    ├── Timing attacks on broker
    └── Cache attacks (mitigated: no SharedArrayBuffer)
```

### 3.3 Goal: Persist Across Host Restarts
```
Persistence
├── Extension Storage
│   ├── Host SQLite (mitigated: host-owned, verified on restart)
│   └── Extension isolated DB (mitigated: re-verified on restart)
├── Host Configuration
│   ├── Settings.json (mitigated: no capability)
│   └── Keybindings (mitigated: no capability)
├── Auto-start Mechanisms
│   ├── Extension manifest (mitigated: hash verified)
│   └── OS startup (mitigated: sandbox cannot write OS startup)
└── Supply Chain
    └── Marketplace update (mitigated: signature + user consent)
```

---

## 4. Risk Assessment Matrix

| Threat | Likelihood | Impact | Risk | Mitigation Status |
|--------|------------|--------|------|-------------------|
| T6.1 Kernel sandbox escape | Low | Critical | **High** | Platform-dependent; requires OS patches |
| T6.7 V8 sandbox escape | Medium | Critical | **High** | V8 isolates + `--no-wasm` + seccomp |
| T6.4 Broker compromise | Low | Critical | **Medium** | Minimal broker, code review, fuzzing |
| T4.5 Network exfiltration | Medium | High | **Medium** | Allowlist + broker inspection |
| T4.6 Side channels | Medium | Medium | **Medium** | V8 isolate, no SAB, resource limits |
| T5.5 Broker deadlock | Low | High | **Medium** | Timeouts, circuit breaker, async I/O |
| T1.3 Token forgery | Very Low | Critical | **Low** | HMAC-SHA256, short TTL, nonce |
| T2.5 Host config tamper | Very Low | High | **Low** | No capability, broker denies |
| T3.1 Repudiation | Very Low | Medium | **Low** | Signed audit log |

---

## 5. Assumptions & Exclusions

### 5.1 Assumptions
1. Host OS kernel is patched (no known sandbox escape CVEs)
2. V8 isolates provide memory safety within sandbox process
3. HMAC-SHA256 with 256-bit key is unforgeable
4. User consents are genuine (not phished)
5. Marketplace signatures are valid (supply chain trust)

### 5.2 Exclusions (Out of Scope)
- Host binary compromise (supply chain)
- Physical access to device
- Malicious OS / hypervisor
- Hardware side channels (Spectre/Meltdown class)
- Social engineering of user consent
- Tier 1/2 extension compromise (different trust model)

---

## 6. Residual Risk Acceptance

| Risk | Acceptance Criteria |
|------|---------------------|
| Kernel sandbox escape | Accepted: Defense in depth (user namespace, seccomp, unprivileged); requires OS vendor patch |
| V8 isolate escape | Accepted: Industry standard; mitigated by `--no-wasm`, seccomp `mprotect` deny |
| Broker logic flaw | **Not Accepted**: Must be eliminated via formal verification / extensive fuzzing before beta |
| Network exfiltration | Accepted: Allowlist reduces surface; broker logging enables detection |

---

## 7. Detection & Response

### 7.1 Detection Signals
| Signal | Source | Action |
|--------|--------|--------|
| Sandbox process killed by OOM | Host monitor | Alert, disable extension if recurrent |
| Capability token validation failures > 10/min | Audit log | Alert, investigate token theft |
| Network connections to non-allowlist | Network broker | Block, alert, quarantine extension |
| Seccomp violations (syscall denies) | Kernel audit / host monitor | Alert, analyze syscall pattern |
| Broker latency spike > 5s | Host metrics | Circuit breaker, investigate |

### 7.2 Response Playbook
1. **Quarantine**: Disable extension, revoke all tokens, kill sandbox
2. **Forensics**: Preserve sandbox memory dump, audit logs, broker logs
3. **Analysis**: Determine root cause (extension bug vs platform flaw)
4. **Remediation**: Patch platform, update allowlists, rotate HMAC keys
5. **Communication**: Notify affected users per incident response policy

---

## 8. Review Checklist (Pre-Beta)

- [ ] External security firm completes penetration test (target: sandbox escape, broker RCE)
- [ ] All test cases in [FLOAT_EXTENSION_SECURITY_MODEL.md#16](./FLOAT_EXTENSION_SECURITY_MODEL.md#16) pass
- [ ] Platform matrix shows ≥2 platforms with full enforcement (Linux + macOS OR Windows)
- [ ] Audit log integrity verified (tamper-evident, signed)
- [ ] Capability token rotation tested (key compromise scenario)
- [ ] Broker fuzzing completed (10M+ iterations, 0 crashes)
- [ ] Supply chain: Marketplace signature verification implemented
- [ ] Incident response plan documented and exercised