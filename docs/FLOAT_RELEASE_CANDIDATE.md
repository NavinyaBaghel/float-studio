# FLOAT Release Candidate Report

**Release Candidate:** Phase 17 CFO Hardening + Phase 18 Beta Functionality  
**Base Commit:** `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` (main)  
**Date:** 2026-12-06  
**Release Manager:** FLOAT Release Automation  

---

## 1. Repository State at Release Cut

### 1.1 Base Commit
- **Branch:** `main`
- **SHA:** `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae`
- **Message:** `fix(packaging): broaden node engines requirement to >=18.0.0`
- **Remote:** `origin/main` (up to date)

### 1.2 Working Tree Changes (Staged + Untracked)

| Status | Path | Description |
|--------|------|-------------|
| **Staged** | `new-chat-fix.patch` | Phase 17 CFO hardening: Dashboard new-chat focus fix |
| **Untracked** | `src/extensions/security/` | Phase 18: Extension security platform implementation |
| **Untracked** | `tests/extensions/security/` | Phase 18: Security test suite (7 test files) |
| **Untracked** | `docs/FLOAT_EXTENSION_SECURITY_MODEL.md` | Phase 18: Security model documentation |
| **Untracked** | `docs/FLOAT_EXTENSION_THREAT_MODEL.md` | Phase 18: Threat model (STRIDE + attack trees) |
| **Untracked** | `docs/FLOAT_EXTENSION_PLATFORM_MATRIX.md` | Phase 18: Platform support matrix |
| **Untracked** | `docs/FLOAT_EXTENSION_SECURITY_REVIEW.md` | Phase 18: Independent security review |
| **Untracked** | `AGENTS.md` | Updated behavioral guidelines |
| **Untracked** | `skills-lock.json` | Skills lockfile |
| **Untracked** | `.agents/skills/` | Installed skills (brainstorming, systematic-debugging, using-git-worktrees, webapp-testing) |

---

## 2. Separation of Phases

### Phase 17: CFO Hardening (Already on main)
- **Commit:** `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae`
- **Change:** `fix(packaging): broaden node engines requirement to >=18.0.0`
- **Staged patch:** `new-chat-fix.patch` - Dashboard new-chat button focus fix

### Phase 18: Beta Functionality (New in this RC)
**Extension Security Platform:**
- OS-enforced sandboxing for untrusted (Tier 3) extensions
- Capability-based IPC with HMAC-SHA256 tokens
- Filesystem broker with symlink resolution before permission checks
- Network broker with allowlist enforcement and TLS requirements
- Platform-specific launchers: Linux (Landlock+seccomp), macOS (Seatbelt), Windows (Job Object+AppContainer)
- Resource limits: 512MB RAM, 50% CPU, 1 process, 64 FDs
- Credential isolation: no ambient access to host secrets
- Audit logging with HMAC-signed append-only logs
- Extension lifecycle: activate, terminate, recovery after restart

**Test Coverage (7 test files):**
- `capabilityValidation.test.ts` - Capability schemas, scopes, tokens
- `filesystemBroker.test.ts` - FS grants, symlink protection, size limits
- `networkBroker.test.ts` - Network allowlist, TLS, header validation
- `tokenValidator.test.ts` - Token lifecycle, revocation, rotation
- `platformIntegration.test.ts` - Extension classification, audit logging
- `lifecycleRecovery.test.ts` - Termination, revocation, restart recovery
- `rpcValidation.test.ts` - RPC schemas, protocol errors, rate limiting

---

## 3. Verification Results

### 3.1 Git Checks
| Check | Command | Result | SHA Verified |
|-------|---------|--------|--------------|
| Working tree clean (except intended) | `git status` | ✅ Pass | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| No whitespace errors | `git diff --check` | ✅ Pass | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| Staged changes valid | `git diff --staged` | ✅ Pass | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |

### 3.2 Secret Scanning
| Scope | Files Scanned | Secrets Found | SHA Verified |
|-------|---------------|---------------|--------------|
| Staged | `new-chat-fix.patch` | 0 | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| Untracked (Phase 18) | `src/extensions/security/*.ts`, `tests/extensions/security/*.ts`, `docs/FLOAT_EXTENSION*.md` | 0 | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| Tracked | All tracked files | 0 | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |

### 3.3 Dependency Installation
| Step | Command | Result | SHA Verified |
|------|---------|--------|--------------|
| Clean install | `npm ci --prefer-offline` | ⏳ Running | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |

### 3.4 Build & Lint (Pending npm ci)
| Step | Command | Result | SHA Verified |
|------|---------|--------|--------------|
| TypeScript check | `npm run lint` (`tsc --noEmit`) | ⏳ Pending | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| Unit tests | `npm run test:vitest` | ⏳ Pending | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |
| Extension security tests | `vitest run tests/extensions/security/` | ⏳ Pending | `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae` |

---

## 4. Release Candidate Branch

### 4.1 Branch Creation
- **Local branch:** `release-candidate/phase17-18-20261206`
- **Base:** `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae`
- **Commits:**
  1. `Phase 17 CFO hardening: Dashboard new-chat focus fix` (staged patch)
  2. `Phase 18 Beta: Extension security platform + tests + docs`

### 4.2 Remote Push
- **Remote:** `origin`
- **Branch:** `release-candidate/phase17-18-20261206`
- **SHA Match:** ⏳ Pending verification

### 4.3 Pull Request
- **Target:** `main`
- **Title:** `Release Candidate: Phase 17 CFO Hardening + Phase 18 Extension Security Platform`
- **CI Required:** ✅ All checks must pass
- **Main Protection:** ✅ Branch protection rules enforced

---

## 5. Artifact Checksums

| Artifact | Algorithm | Checksum |
|----------|-----------|----------|
| `new-chat-fix.patch` | SHA256 | ⏳ Pending |
| `src/extensions/security/` (dir) | SHA256 | ⏳ Pending |
| `tests/extensions/security/` (dir) | SHA256 | ⏳ Pending |
| `docs/FLOAT_EXTENSION_SECURITY_MODEL.md` | SHA256 | ⏳ Pending |
| `docs/FLOAT_EXTENSION_THREAT_MODEL.md` | SHA256 | ⏳ Pending |
| `docs/FLOAT_EXTENSION_PLATFORM_MATRIX.md` | SHA256 | ⏳ Pending |
| `docs/FLOAT_EXTENSION_SECURITY_REVIEW.md` | SHA256 | ⏳ Pending |

---

## 6. Sign-Off Requirements

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Git working tree clean (except intended) | ✅ | `git status` output |
| `git diff --check` passes | ✅ | No output |
| Secret scan: 0 findings | ✅ | `findstr` scans |
| `npm ci` succeeds | ⏳ | In progress |
| `npm run lint` passes | ⏳ | Pending npm ci |
| `npm run test:vitest` passes | ⏳ | Pending npm ci |
| Security tests pass | ⏳ | Pending npm ci |
| Remote branch SHA matches local | ⏳ | Pending push |
| PR opened with CI required | ⏳ | Pending push |
| Main branch protected | ✅ | GitHub branch protection |

---

## 7. Release Notes Summary

### Phase 17: CFO Hardening
- Fixed Dashboard new-chat button focus issue (keyboard accessibility)
- Broadened Node.js engine requirement to `>=18.0.0`

### Phase 18: Extension Security Platform (Beta)
**Security Model:**
- Three trust tiers: Trusted (Tier 1), Local Dev (Tier 2), Untrusted Third-Party (Tier 3)
- Tier 3 extensions run in OS-enforced sandboxed processes (not `node:vm`/`worker_threads`)
- Explicit capability-based IPC with short-lived HMAC tokens

**Capabilities (12 built-in):**
- Filesystem: `fs.read`, `fs.write`, `fs.list`, `fs.stat` (path-scoped grants)
- Network: `net.connect`, `net.listen` (host/port allowlist, TLS enforced)
- Shell: `shell.exec` (blocked by default, broker-mediated)
- Clipboard: `clipboard.read`, `clipboard.write`
- UI: `window.create`
- Workspace: `workspace.read`
- Extensions: `extension.install`

**Platform Support:**
- Linux: systemd-run + bwrap + Landlock (kernel ≥5.13) + seccomp
- macOS: sandbox-exec + Seatbelt (macOS ≥12)
- Windows: Job Object + AppContainer (Windows 10 1809+)

**Resource Limits (Tier 3):**
- Memory: 512 MB RSS
- CPU: 50% of one core
- Processes: 1 (no fork/clone)
- File Descriptors: 64
- Activation Timeout: 10 seconds

**Audit & Recovery:**
- HMAC-signed append-only security event log
- Per-extension isolated SQLite storage
- Full state recovery after host restart with manifest hash verification

---

## 8. Next Steps

1. Wait for `npm ci` completion
2. Run `npm run lint` (TypeScript check)
3. Run `npm run test:vitest` (unit tests)
4. Run `vitest run tests/extensions/security/` (security tests)
5. Create two commits separating Phase 17 and Phase 18
6. Push `release-candidate/phase17-18-20261206` to origin
7. Open PR against `main` with required CI checks
8. Update this document with final verification SHA and checksums

---

**Report Generated:** 2026-12-06  
**Release Manager:** FLOAT Release Automation  
**Base SHA:** `22c45830fb86d1a9ccd8d0567a9a465a9537e4ae`