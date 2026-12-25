# FLOAT B3 – Batch Execution Plan

## 1. Overview

This plan splits the B3 reconstruction work into **small, independently reviewable batches**. Each batch has a clear objective, exact files to change, required dependencies, tests, acceptance criteria, blockers, and parallelisation notes.

**Canonical baseline:** `release-candidate/phase17-18-20261206` (`6c8b838ed08bf86846189fce65264a90e5ed9d76`)  
**Missing B2 commit:** `c53dd7fc5e7fffd1fd5de9323bc3fe2df02c7b53` (not found) – the plan does **not** assume its changes exist.

---

## 2. Batch list

### Batch 1 – Baseline verification & PR #1 fetch (read‑only)

- **Objective:** Confirm the release‑candidate branch is the desktop baseline; fetch the PR #1 head commit into an isolated clone for reuse.  
- **Files likely to change:** None (read‑only).  
- **Dependencies:** `git fetch`, network access to GitHub.  
- **Tests:** `git cat‑file -t 2973de2a7a74d3b8a735bce0a9194d6f10bda393` (must succeed on the isolated clone).  
- **Acceptance criteria:** PR head commit is reachable in the isolated clone; daemon/WASM/grammar files are locatable.  
- **Blockers:** Network access; PR head branch not present in remote refs.  
- **Parallelisable:** Yes (can run alongside Batch 2).  
- **Commit boundary:** No commit – read‑only verification.

### Batch 2 – Daemon integration (from PR #1)

- **Objective:** Port the daemon worker, IPC protocol, semantic indexer, and vector engine from PR #1 into the release‑candidate branch.  
- **Files likely to change:**  
  - `daemon/src/floatDaemonWorkerMain.ts`  
  - `daemon/src/server/floatDaemonServer.ts`  
  - `daemon/src/ipc/floatIpcProtocol.ts`  
  - `daemon/src/indexer/floatTreeSitterIndexer.ts`  
  - `daemon/src/vector/floatVectorEngine.ts`  
  - `daemon/src/grammars/floatTreeSitterGrammarRegistry.ts`  
- **Dependencies:** PR #1 head commit (Batch 1).  
- **Tests:** `npm run build:float-daemon-worker` (if defined); daemon emits `float:daemon:ready`.  
- **Acceptance criteria:** Daemon starts from the packaged location and IPC messages flow.  
- **Blockers:** PR #1 head commit must be fetched.  
- **Parallelisable:** Yes (with Batch 3).  
- **Commit boundary:** One commit per logical group (worker, indexer, vector engine).

### Batch 3 – WASM & grammar assets

- **Objective:** Copy Tree‑sitter WASM files and grammar catalogs from PR #1 into the release‑candidate branch and update the packaging script to include them.  
- **Files likely to change:**  
  - `daemon/wasm/tree-sitter*.wasm` (18 files)  
  - `daemon/grammars/data/*GrammarCatalog.ts`  
  - `scripts/packageDesktopRelease.cjs` (add copy step for `resources/grammars/`)  
- **Dependencies:** Batch 2 (daemon must reference the assets).  
- **Tests:** `find /app -name "tree-sitter.wasm"`; daemon logs `float:wasm:loaded`.  
- **Acceptance criteria:** All 18 WASM files present in the portable ZIP under `resources/node_modules/tree-sitter-wasm/wasm/`.  
- **Blockers:** Batch 2.  
- **Parallelisable:** No (depends on Batch 2).  
- **Commit boundary:** One commit for WASM + one for grammar catalogs.

### Batch 4 – Native‑module reliability

- **Objective:** Implement fail‑soft wrappers for `@vscode/policy-watcher`, `native-keymap`, `@vscode/windows-registry`, and `@vscode/storage/sqlite3`. Replace the SQLite in‑memory fallback with a **JSON‑file persistence** mechanism.  
- **Files likely to change:**  
  - `nativePolicyService.ts`  
  - `keyboardLayoutMainService.ts`  
  - `id.ts`  
  - `configurationService.ts`  
- **Dependencies:** None (can be implemented independently).  
- **Tests:** Run packaged app on a clean VM lacking VC++ Redist; verify `warn` logs and `config.json` fallback.  
- **Acceptance criteria:** Application does not crash; each optional native module either loads or disables its feature with an observable warning; SQLite fallback persists to JSON.  
- **Blockers:** None.  
- **Parallelisable:** Yes (with Batch 2/3).  
- **Commit boundary:** One commit per module.

### Batch 5 – Packaging pipeline hardening

- **Objective:** Fix `release.yml` to call `packageDesktopRelease.cjs`; ensure the script **fails closed** if `desktop/out/main.js` is missing.  
- **Files likely to change:**  
  - `.github/workflows/release.yml`  
  - `scripts/packageDesktopRelease.cjs` (add fail‑closed check)  
- **Dependencies:** Batch 2/3 (daemon and assets must be present before packaging).  
- **Tests:** `node scripts/packageDesktopRelease.cjs --platform=windows-x64`; `node scripts/validateReleaseArtifacts.cjs --platform=windows-x64`.  
- **Acceptance criteria:** Both `.exe` and `.zip` are produced; validator passes (size ≥ 20 MB, correct binary headers).  
- **Blockers:** Batch 2/3.  
- **Parallelisable:** No (depends on Batch 2/3).  
- **Commit boundary:** One commit for workflow + one for script changes.

### Batch 6 – Clean‑machine verification

- **Objective:** Extract the ZIP onto a clean Windows x64 VM and run the 10‑workstream verification matrix.  
- **Files likely to change:** None (verification only).  
- **Dependencies:** Batch 5 (packaged artefacts must exist).  
- **Tests:** All 40 sub‑tests in `FLOAT_B3_VERIFICATION_MATRIX.md`.  
- **Acceptance criteria:** All sub‑tests pass; entry count and size documented; fallback warnings recorded.  
- **Blockers:** Batch 5.  
- **Parallelisable:** No (depends on Batch 5).  
- **Commit boundary:** No commit – verification only.

---

## 3. Batch dependency graph

```
Batch 1 (read‑only) ──┐
                      ├─► Batch 2 (daemon) ──┐
                      ├─► Batch 3 (WASM) ────┼─► Batch 5 (packaging) ──► Batch 6 (verification)
                      └─► Batch 4 (native) ──┘
```

- **Batch 1** and **Batch 4** can run in parallel.  
- **Batch 2** and **Batch 3** must run sequentially (Batch 3 depends on Batch 2).  
- **Batch 5** depends on Batch 2/3.  
- **Batch 6** depends on Batch 5.

---

## 4. Commit boundaries

| Batch | Expected commits | Commit message prefix |
|-------|------------------|-----------------------|
| 1 | 0 (read‑only) | – |
| 2 | 3 | `feat(daemon): …` |
| 3 | 2 | `feat(wasm): …`, `feat(grammar): …` |
| 4 | 4 | `fix(native): …` (one per module) |
| 5 | 2 | `ci(release): …`, `fix(packaging): …` |
| 6 | 0 (verification) | – |

---

## 5. Final status

**`BLOCKED_BY_MISSING_SOURCE`**

- The B2 commit (`c53dd7fc5…`) and the branch `fix/desktop-compile-foundation-20261218` are **not present** in any accessible Git object store.  
- The daemon, WASM, and grammar assets exist **only** in the closed PR #1 head commit, which is **not merged** and not reachable from the current remote.  
- Without those source files, Batch 2 and Batch 3 cannot begin.  

**Next action:** Fetch the PR #1 head commit (`2973de2a7a74d3b8a735bce0a9194d6f10bda393`) into an isolated clone, extract the daemon/WASM/grammar files, and then proceed with Batch 2.

--- 

*End of FLOAT_B3_BATCH_EXECUTION_PLAN.md*