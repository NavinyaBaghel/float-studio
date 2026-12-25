# FLOAT B3 – PR #1 Reuse Matrix

## 1. PR metadata

- **PR number:** 1  
- **Title:** Draft: Consolidate FLOAT release-candidate into main history  
- **State:** Closed (`closed_at: 2026-12-17T19:13:20Z`)  
- **Merged:** `false` (`merged_at: null`)  
- **Head SHA:** `2973de2a7a74d3b8a735bce0a9194d6f10bda393`  
- **Base SHA:** `e738495e7462756b0020bee0a0c231b12f8ca1b5`  
- **Head branch:** `integration/float-mainline-20261218` (not present in remote refs)  
- **Commits:** 30  
- **Files changed:** > 100 (skills, benchmarks, desktop source, daemon, workflows, etc.)

---

## 2. Reuse assessment

| Component | Present in release‑candidate branch? | Present in PR #1? | Reuse decision | Notes |
|-----------|--------------------------------------|-------------------|----------------|-------|
| **Electron main** (`electron/main.ts`) | Yes | Yes (modified) | **Reuse from release‑candidate** | PR modifies it to add fail‑closed native‑launcher gate; those changes are valuable but not essential for B3 launch. |
| **Workbench desktop source** (`desktop/`) | Yes (release‑candidate) | Yes (full Code‑OSS tree) | **Reuse from release‑candidate** | PR’s desktop tree is the same; no need to pull from PR. |
| **Packaging script** (`scripts/packageDesktopRelease.cjs`) | Yes | Yes (same) | **Reuse from release‑candidate** | Already present and functional. |
| **Release workflow** (`.github/workflows/release.yml`) | Yes (placeholder version) | Yes (placeholder version) | **Replace** | Both write placeholder text files; must be replaced with a real packaging step. |
| **Daemon worker** (`daemon/src/floatDaemonWorkerMain.ts`, `floatDaemonServer.ts`, `floatIpcProtocol.ts`, etc.) | **No** | **Yes** | **Selective reuse** | The daemon is required for B3. Port the daemon source from PR #1 into the release‑candidate branch. |
| **Tree‑sitter WASM files** (`daemon/wasm/tree-sitter*.wasm`) | **No** | **Yes** | **Selective reuse** | Required for grammar loading. Copy from PR head. |
| **Grammar catalogs** (`daemon/grammars/data/*GrammarCatalog.ts`) | **No** | **Yes** | **Selective reuse** | Required for syntax highlighting. |
| **Native‑module security fixes** (AppContainer detection, Job‑Object rejection, env clearing) | **No** | **Yes** | **Reuse if native launcher is built** | These are security‑critical; port them along with the daemon. |
| **CI checks** (Linux build/test, Windows extension‑security, native launcher gate) | Partial | Yes | **Reuse** | Add the CI triggers to the release‑candidate branch. |
| **MCP SDK dependency** | Not verified | Yes (added to root manifest) | **Verify before reuse** | Must confirm the active server imports it. |
| **Benchmarks / SWE‑Bench tasks** | No | Yes (many) | **Not needed for B3** | Exclude from packaging to reduce size. |
| **Firebase skills / .agents** | No | Yes | **Not needed for B3** | Exclude. |

---

## 3. Reuse decisions (detailed)

### 3.1. Reuse directly (no changes)

- `scripts/packageDesktopRelease.cjs` – already present and implements multi‑platform packaging.  
- `scripts/validateReleaseArtifacts.cjs` – already present and enforces size/header gates.  
- `desktop/` (Code‑OSS source) – already present; PR’s copy is identical.  
- `electron/main.ts` – already present; PR’s modifications are optional security hardening.

### 3.2. Selective reuse (port into release‑candidate)

- **Daemon source** (`daemon/src/…`) – required for IPC, WASM loading, and semantic indexing.  
- **WASM files** (`daemon/wasm/…`) – required for Tree‑sitter parsing.  
- **Grammar catalogs** (`daemon/grammars/data/…`) – required for syntax highlighting.  
- **Native‑module security fixes** – required for fail‑closed behaviour on Windows/Linux/macOS.

### 3.3. Replace (do not reuse)

- `.github/workflows/release.yml` – both versions write placeholder text files; must be rewritten to call the packaging script.  
- `package.json` / `package-lock.json` – PR adds MCP SDK; verify whether the active server imports it before adding.

### 3.4. Exclude (not needed for B3)

- `.agents/skills/…` – AI‑assistant skill definitions, not runtime.  
- `benchmarks/…` – benchmark data, not runtime.  
- `src/` (React/Vite app) – legacy web‑shell, must not be packaged as the desktop fallback.

---

## 4. Risks of reusing PR #1

1. **PR is closed, not merged** – the head branch is not in the remote; fetching it requires access to the PR head SHA.  
2. **PR modifies `main` history** – merging it into the release‑candidate branch would create a two‑parent commit; this may complicate the clean‑baseline requirement.  
3. **PR includes large benchmark data** – copying the entire PR tree would bloat the repository.  
4. **PR’s release workflow is still placeholder‑based** – even the PR version does not produce real binaries.  

---

## 5. Recommended reuse strategy

- **Do not merge PR #1.**  
- **Fetch the PR head commit** into an isolated clone.  
- **Cherry‑pick only the daemon, WASM, grammar, and native‑module security commits** into a new integration branch based on the release‑candidate.  
- **Leave the benchmark and skill files behind.**  
- **Rewrite `release.yml`** to call `packageDesktopRelease.cjs` and fail closed if `desktop/out/main.js` is missing.

--- 

*End of FLOAT_B3_PR1_REUSE_MATRIX.md*