# FLOAT Git Release Procedure

**Version:** 1.0  
**Applies To:** All FLOAT release candidates and production releases  
**Authority:** Release Manager role  

---

## 1. Principles

1. **Reproducibility:** Every release candidate must be buildable from a single Git commit SHA.
2. **Separation of Concerns:** Each phase/feature gets its own commit with clear message.
3. **Verification Before Publication:** All CI checks must pass before branch push.
4. **No Direct Main Pushes:** All changes enter `main` via Pull Request with required reviews.
5. **Artifact Traceability:** Release reports must include exact SHA for every verification step.
6. **No Working Tree Destruction:** Never discard, reset, or overwrite uncommitted user data.

---

## 2. Pre-Release Inspection Checklist

Run these commands **in order** from the repository root. Record the SHA at each step.

### 2.1 Repository State
```bash
# Current branch and HEAD SHA
git branch -v
git rev-parse HEAD

# Staged changes
git diff --staged --stat
git diff --staged

# Unstaged changes
git diff --stat
git diff

# Untracked files
git status --porcelain | grep '^??'

# Ignored files (build outputs)
git status --ignored --porcelain | grep '^!!'

# Package/lockfile differences
git diff HEAD -- package.json package-lock.json
```

### 2.2 Git Hygiene
```bash
# Check for whitespace errors
git diff --check
git diff --staged --check
```

**Required:** Zero output from both commands.

---

## 3. Secret Scanning

Scan **all** file categories. Zero findings required.

```bash
# Staged files
git diff --staged --name-only | xargs -r grep -l -i "api_key\|secret\|password\|token\|private_key" 2>/dev/null

# Unstaged files
git diff --name-only | xargs -r grep -l -i "api_key\|secret\|password\|token\|private_key" 2>/dev/null

# Untracked files
git ls-files --others --exclude-standard | xargs -r grep -l -i "api_key\|secret\|password\|token\|private_key" 2>/dev/null

# Tracked files (full repo scan)
git ls-files | xargs -r grep -l -i "api_key\|secret\|password\|token\|private_key" 2>/dev/null | grep -v node_modules | grep -v ".git"
```

**Required:** Zero matches in all four scans.

---

## 4. Dependency & Build Verification

### 4.1 Clean Install
```bash
npm ci --prefer-offline
```
**Required:** Exit code 0, no vulnerabilities reported (or only acceptable dev deps).

### 4.2 TypeScript Compilation
```bash
npm run lint
```
**Required:** Exit code 0, no type errors.

### 4.3 Test Suite
```bash
# Unit tests (Vitest)
npm run test:vitest

# Extension security tests (if applicable)
vitest run tests/extensions/security/
```
**Required:** All tests pass. Record test count and duration.

---

## 5. Commit Creation

### 5.1 Phase Separation
**Rule:** Each logical phase gets exactly one commit.

```bash
# Phase 1: Staged changes (if any)
git commit -m "Phase N: <concise description>

<Body explaining what and why>

Verification: <SHA at time of verification>"

# Phase 2: New functionality (untracked files)
git add <paths>
git commit -m "Phase N+1: <concise description>

<Body explaining what and why>

Verification: <SHA at time of verification>"
```

### 5.2 Commit Message Format
```
Phase <N>: <Imperative summary>

<Detailed description of changes>

Files: <key files/directories changed>
Verification: <git rev-parse HEAD at verification time>
```

---

## 6. Release Candidate Branch

### 6.1 Branch Naming
```
release-candidate/phase<N>-<N+1>-YYYYMMDD
```
Example: `release-candidate/phase17-18-20261206`

### 6.2 Branch Creation
```bash
# From verified HEAD
git checkout -b release-candidate/phase17-18-20261206
```

### 6.3 Push to Remote
```bash
git push origin release-candidate/phase17-18-20261206
```

### 6.4 SHA Verification
```bash
# Local SHA
LOCAL_SHA=$(git rev-parse HEAD)

# Remote SHA
REMOTE_SHA=$(git ls-remote origin refs/heads/release-candidate/phase17-18-20261206 | cut -f1)

# Verify match
test "$LOCAL_SHA" = "$REMOTE_SHA" && echo "✅ SHA MATCH" || echo "❌ SHA MISMATCH"
```

**Required:** Local SHA == Remote SHA.

---

## 7. Pull Request Creation

### 7.1 PR Requirements
```bash
# Via GitHub CLI (gh) or web UI
gh pr create \
  --base main \
  --head release-candidate/phase17-18-20261206 \
  --title "Release Candidate: Phase 17 CFO Hardening + Phase 18 Extension Security Platform" \
  --body-file docs/FLOAT_RELEASE_CANDIDATE.md
```

### 7.2 PR Configuration
- **Base:** `main`
- **Head:** `release-candidate/phase17-18-20261206`
- **Required Checks:**
  - `npm ci` 
  - `npm run lint`
  - `npm run test:vitest`
  - Security test suite
- **Branch Protection:** Must be enforced on `main` (no direct pushes, required reviews, required CI)

---

## 8. Release Report (FLOAT_RELEASE_CANDIDATE.md)

Must include:
- [ ] Base commit SHA and message
- [ ] Complete working tree state table
- [ ] Phase separation rationale
- [ ] Verification results table with SHAs
- [ ] Secret scan results (all four scopes)
- [ ] Dependency install result
- [ ] Build/lint/test results with SHA
- [ ] Release candidate branch name
- [ ] Remote SHA verification result
- [ ] PR URL
- [ ] Artifact checksums (SHA256)
- [ ] Sign-off table

---

## 9. Post-Merge Procedure

After PR merge to `main`:

### 9.1 Tag Release
```bash
git checkout main
git pull origin main
git tag -a "v<MAJOR>.<MINOR>.<PATCH>-rc.<N>" -m "Release Candidate <N>: <description>"
git push origin "v<MAJOR>.<MINOR>.<PATCH>-rc.<N>"
```

### 9.2 Clean Up
```bash
# Delete release candidate branch (local and remote)
git branch -d release-candidate/phase17-18-20261206
git push origin --delete release-candidate/phase17-18-20261206
```

### 9.3 Update Documentation
- Update `docs/FLOAT_RELEASE_CANDIDATE.md` with final SHA and checksums
- Archive to `docs/releases/<version>/`

---

## 10. Main Branch Protection Rules

**Enforced via GitHub Branch Protection:**

| Rule | Setting |
|------|---------|
| Require PR before merge | ✅ Enabled |
| Required approving reviews | 1+ |
| Dismiss stale reviews on push | ✅ Enabled |
| Require status checks to pass | ✅ Enabled |
| Required status checks | `npm ci`, `npm run lint`, `npm run test:vitest`, `security-tests` |
| Require branches to be up to date | ✅ Enabled |
| Require linear history | ✅ Enabled |
| Allow force pushes | ❌ Disabled |
| Allow deletions | ❌ Disabled |
| Require conversation resolution | ✅ Enabled |

---

## 11. Emergency Hotfix Procedure

For critical production fixes only:

```bash
# 1. Create hotfix branch from main
git checkout main
git pull origin main
git checkout -b hotfix/<description>-YYYYMMDD

# 2. Apply fix, verify (same as Section 4)
# 3. Commit with "Hotfix:" prefix
git commit -m "Hotfix: <description>

Verification: <SHA>"

# 4. Push and PR directly to main (bypass RC process)
git push origin hotfix/<description>-YYYYMMDD
gh pr create --base main --head hotfix/<description>-YYYYMMDD --title "Hotfix: <description>"

# 5. After merge, tag patch release
git tag -a "v<MAJOR>.<MINOR>.<PATCH+1>" -m "Hotfix: <description>"
git push origin "v<MAJOR>.<MINOR>.<PATCH+1>"
```

---

## 12. Checklist Template

Copy this into each `FLOAT_RELEASE_CANDIDATE.md`:

```
## Release Candidate Checklist

### Pre-Release Inspection
- [ ] git branch -v recorded
- [ ] git rev-parse HEAD recorded
- [ ] Staged changes documented
- [ ] Unstaged changes documented
- [ ] Untracked files documented
- [ ] Ignored files documented
- [ ] Package/lockfile diff recorded
- [ ] git diff --check passes
- [ ] git diff --staged --check passes

### Secret Scanning
- [ ] Staged: 0 findings
- [ ] Unstaged: 0 findings
- [ ] Untracked: 0 findings
- [ ] Tracked: 0 findings

### Verification
- [ ] npm ci succeeds (SHA: ________)
- [ ] npm run lint passes (SHA: ________)
- [ ] npm run test:vitest passes (SHA: ________)
- [ ] Security tests pass (SHA: ________)

### Branch & PR
- [ ] Release candidate branch created
- [ ] Branch pushed to origin
- [ ] Local SHA == Remote SHA
- [ ] PR opened against main
- [ ] Required CI checks configured
- [ ] Main branch protection verified

### Documentation
- [ ] FLOAT_RELEASE_CANDIDATE.md complete with all SHAs
- [ ] Artifact checksums computed
- [ ] Sign-off table complete
```

---

## 13. Versioning Scheme

| Release Type | Version Format | Branch Source |
|--------------|----------------|---------------|
| Release Candidate | `v<MAJOR>.<MINOR>.<PATCH>-rc.<N>` | `release-candidate/*` |
| Production | `v<MAJOR>.<MINOR>.<PATCH>` | `main` (post-merge) |
| Hotfix | `v<MAJOR>.<MINOR>.<PATCH+1>` | `hotfix/*` |

**Examples:**
- `v1.0.0-rc.1` — First RC for 1.0.0
- `v1.0.0` — Production 1.0.0
- `v1.0.1` — Hotfix for 1.0.0

---

## 14. Rollback Procedure

If RC fails CI or review:

```bash
# 1. Delete remote branch
git push origin --delete release-candidate/phase17-18-20261206

# 2. Reset local branch (if needed)
git checkout main
git branch -D release-candidate/phase17-18-20261206

# 3. Fix issues on main or feature branch
# 4. Re-run from Section 2
```

**Never** force-push to fix a release candidate. Always start fresh.

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-06  
**Owner:** FLOAT Release Manager