# FLOAT B3 – Reconstruction Planning (read‑only)

## 1. Canonical starting point

- **Repository:** `NavinyaBaghel/float-studio`
- **Base branch (verified):** `release-candidate/phase17-18-20261206` → `6c8b838ed08bf86846189fce65264a90e5ed9d76`
- **Main branch:** `e738495e7462756b0020bee0a0c231b12f8ca1b5` (React/Vite/Electron)
- **Historical B2 commit:** `c53dd7fc5e7fffd1fd5de9323bc3fe2df02c7b53` – **NOT FOUND** in any local or remote object store. No branch, tag, or reflog entry references it.
- **Closed PR #1:** `integration/float-mainline-20261218` → head `2973de2a7a74d3b8a735bce0a9194d6f10bda393` (closed, `merged_at: null`). It is **not merged** into `main` and the head branch is not present in the current remote.

**Conclusion:** The only usable desktop baseline is the **release‑candidate branch**. All B3 packaging work must be rebuilt from that baseline plus any selectively reused changes from the closed PR #1 (provided its head commit can be fetched).

---

## 2. What the release‑candidate branch already provides

| Artefact / Script | Location | Status |
|-------------------|----------|--------|
| Electron main entry | `electron/main.ts` | Present (starts bundled `server.cjs`, loads web URL). |
| Workbench desktop source | `desktop/` (Code‑OSS fork) | Present; build output expected in `desktop/out/main.js`. |
| Packaging engine | `scripts/packageDesktopRelease.cjs` | Present – supports Windows/Linux/macOS packaging; calls Inno Setup on Windows. |
| Daemon worker source | `daemon/src/floatDaemonWorkerMain.ts` (PR #1) | **Not present** in the release‑candidate branch; only PR #1 contains it. |
| Tree‑sitter WASM & grammars | `daemon/wasm/` (PR #1) | **Not present** in the release‑candidate branch. |
| Release workflow | `.github/workflows/release.yml` | Present – currently writes placeholder text files (defect per audit). |
| Validator | `scripts/validateReleaseArtifacts.cjs` | Present – enforces ≥ 20 MB and correct binary headers. |

---

## 3. What PR #1 adds (and whether it can be reused)

PR #1 is a **draft consolidation PR** that merges the release‑candidate history into `main` with a two‑parent commit. Its head commit (`2973de2a7a74…`) contains:

- **Daemon runtime:** `daemon/src/floatDaemonWorkerMain.ts`, `floatDaemonServer.ts`, `floatIpcProtocol.ts`, `floatTreeSitterGrammarRegistry.ts`, etc.
- **Tree‑sitter WASM & grammars:** `daemon/wasm/tree-sitter*.wasm`, `daemon/grammars/data/*GrammarCatalog.ts`.
- **Desktop workbench:** Full `desktop/` Code‑OSS tree (≈ 10 k files).
- **Packaging & release workflow:** Updated `.github/workflows/release.yml` and `scripts/packageDesktopRelease.cjs` (same as in release‑candidate).
- **Native‑module security fixes:** Fail‑closed AppContainer detection, Job‑Object rejection for untrusted Tier‑3, environment clearing for Linux/macOS.
- **CI checks:** Linux build/test, Windows extension‑security, native launcher gate.

**Reuse assessment:**  
Because PR #1 is **closed, not merged**, and its head branch is **not present** in the remote refs we can access, the daemon, WASM, and grammar assets **cannot be reused directly** from the local clone. They exist only in the PR’s remote head commit. The release‑candidate branch therefore **does not** contain the daemon or WASM assets that the B3 spec requires.

---

## 4. Reconstruction plan (high‑level)

### 4.1. Phase 0 – Establish the baseline (read‑only)

1. Verify the release‑candidate branch is the only usable desktop baseline.  
2. Fetch the PR #1 head commit (`2973de2a7a74d3b8a735bce0a9194d6f10bda393`) into a **separate, isolated clone** (do not modify the current checkout).  
3. Extract the daemon, WASM, and grammar files from the PR head for reuse.  
4. Run the existing `testTrack1PackagingAndRelease.ts` test suite against the release‑candidate branch to confirm the packaging scripts are functional.

### 4.2. Phase 1 – Daemon & WASM integration

- Port the daemon worker (`daemon/src/floatDaemonWorkerMain.ts`) and its IPC protocol into the release‑candidate branch.  
- Place Tree‑sitter WASM files under `resources/node_modules/tree-sitter-wasm/wasm/` (as required by the packaging script).  
- Place grammar catalogs under `resources/grammars/`.  
- Ensure the daemon can resolve `typescript` **only** as a build‑time dependency; the runtime must not require it.

### 4.3. Phase 2 – Native‑module reliability

- Implement fail‑soft wrappers for `@vscode/policy-watcher`, `native-keymap`, `@vscode/windows-registry`, and `@vscode/storage/sqlite3`.  
- For SQLite, replace the in‑memory fallback with a **JSON‑file persistence** mechanism (`config.json` alongside the executable) and log a warning when the native module is absent.  
- Add independent verification tests that run the packaged app on a clean Windows VM **without** the Visual C++ Redistributable.

### 4.4. Phase 3 – Packaging pipeline hardening

- Fix the `release.yml` workflow to call `scripts/packageDesktopRelease.cjs` instead of writing placeholder text files.  
- Ensure the packaging script **fails closed** if `desktop/out/main.js` is missing (no silent React fallback).  
- Validate the generated ZIP against `validateReleaseArtifacts.cjs` (size ≥ 20 MB, correct binary headers).  
- Verify the daemon worker is copied into the portable ZIP under `resources/daemon/`.

### 4.5. Phase 4 – Clean‑machine verification

- Extract the ZIP onto a clean Windows x64 VM with **no** build tools or global Node.  
- Run the 10‑workstream verification matrix (see `FLOAT_B3_VERIFICATION_MATRIX.md`).  
- Document entry count, total size, and all fallback warnings.

---

## 5. Dependencies and blockers

| Blocker | Impact | Mitigation |
|---------|--------|------------|
| **B2 commit missing** | Cannot verify the nine source modifications or native‑module fixes. | Treat the release‑candidate branch as the canonical baseline; rebuild the missing changes from scratch. |
| **PR #1 not merged** | Daemon, WASM, and grammar assets are not available in the local clone. | Fetch the PR head commit into an isolated clone and extract the needed files. |
| **Placeholder release workflow** | CI produces text files instead of real binaries. | Replace `release.yml` with a call to `packageDesktopRelease.cjs`. |
| **Inno Setup dependency** | Windows installer cannot be generated without Inno Setup on the CI runner. | Use a GitHub‑Actions runner that has Inno Setup pre‑installed, or switch to `electron-builder`/`electron-packager`. |
| **Native‑module compile environment** | `sqlite3`, `policy-watcher`, `native-keymap`, `windows-registry` require VC++ Build Tools. | Cross‑compile in CI; ship fallback logic that activates when the native `.node` file is absent. |

---

## 6. Acceptance criteria (reconstruction)

1. The release‑candidate branch is verified as the desktop baseline.  
2. The daemon worker, WASM files, and grammar assets are present in the portable ZIP.  
3. `validateReleaseArtifacts.cjs` passes on all three platforms.  
4. The packaged app launches on a clean Windows VM with no global Node.  
5. All 10 workstreams in the verification matrix pass.  
6. No silent React fallback occurs when `desktop/out/main.js` is missing.

--- 

*End of FLOAT_B3_RECONSTRUCTION_PLAN.md*