# FLOAT B3 – Runtime Dependency Closure

## 1. Purpose

This document enumerates every **runtime** file, package, and asset that must be present in the portable Windows x64 ZIP for the application to launch and function correctly. It is derived from:

- The release‑candidate branch (`release-candidate/phase17-18-20261206`).  
- The closed PR #1 (daemon, WASM, grammar assets).  
- The packaging script `scripts/packageDesktopRelease.cjs`.

**No “137‑package” claim is made** because the actual `npm ls --prod --depth=0` output has not been captured from the release‑candidate branch or from the PR head.

---

## 2. Dependency‑closure table

| # | Component | Required files / packages | Runtime vs. Dev | Packaged location (relative to app root) | Native ABI / platform | Verification method |
|---|-----------|---------------------------|-----------------|------------------------------------------|-----------------------|---------------------|
| 1 | **Electron main** | `electron/main.ts`, `electron/preload.cjs` | Runtime | `electron/` (copied by `assembleAppPayload`) | Pure JS/TS | `FLOAT.exe` (or wrapper) starts and creates window |
| 2 | **Bundled server** | `server.cjs` | Runtime | `server.cjs` (next to `index.cjs`) | Pure JS | `waitForServer` succeeds within 15 s |
| 3 | **Workbench desktop** | `desktop/out/main.js`, `desktop/out/vs/workbench/…` | Runtime | `out/` (copied by `assembleAppPayload`) | Pure JS/TS | `desktop/out/main.js` exists; no React fallback |
| 4 | **Renderer assets** | `dist/index.html`, `dist/assets/…` | Runtime | `dist/` (copied by `assembleAppPayload`) | Pure JS | `index.html` loads and renders React tree |
| 5 | **Daemon worker** | `daemon/src/floatDaemonWorkerMain.ts` (compiled to `daemonWorker.js`) | Runtime | `resources/daemon/daemonWorker.js` | Pure JS | Daemon emits `float:daemon:ready` |
| 6 | **Tree‑sitter WASM** | `daemon/wasm/tree-sitter*.wasm` (18 files) | Runtime | `resources/node_modules/tree-sitter-wasm/wasm/` | `.wasm` binaries | `find /app -name "tree-sitter.wasm"` returns a path |
| 7 | **Grammar catalogs** | `daemon/grammars/data/*GrammarCatalog.ts` (compiled) | Runtime | `resources/grammars/` | Pure JS | Daemon logs `float:grammar:resolved` |
| 8 | **IPC protocol** | `daemon/src/ipc/floatIpcProtocol.ts` | Runtime | `resources/daemon/ipc/` | Pure JS | IPC messages flow between main and daemon |
| 9 | **Semantic indexer** | `daemon/src/indexer/floatTreeSitterIndexer.ts` | Runtime | `resources/daemon/indexer/` | Pure JS | Daemon reports non‑zero semantic index count |
| 10 | **Vector engine** | `daemon/src/vector/floatVectorEngine.ts` | Runtime | `resources/daemon/vector/` | Pure JS | Vector search returns results |
| 11 | **SQLite storage** (`@vscode/storage/sqlite3`) | Native `.node` module + fallback JSON | Runtime (optional) | `resources/node_modules/@vscode/storage/sqlite3/build/Release/sqlite3.node` | Requires VC++ Build Tools; fallback to JSON file | Run on clean VM; verify `warn` + `config.json` |
| 12 | **Policy watcher** (`@vscode/policy-watcher`) | Native `.node` module | Runtime (optional) | `resources/node_modules/@vscode/policy-watcher/build/policyWatcher.node` | Windows‑only native DLL | Same VC++‑redist test; feature disabled if missing |
| 13 | **Native keymap** (`native-keymap`) | Native `.node` module | Runtime (optional) | `resources/node_modules/native-keymap/build/keymap.node` | Windows native | Same test |
| 14 | **Windows registry** (`@vscode/windows-registry`) | Native `.node` module | Runtime (optional) | `resources/node_modules/@vscode/windows-registry/build/registry.node` | Windows native | Same test |
| 15 | **Core Node built‑ins** | `fs`, `path`, `http`, `child_process`, etc. | Runtime | Built‑in (Electron/Node) | – | `process.binding('fs')` check |
| 16 | **Electron built‑ins** | `app`, `BrowserWindow`, `ipcMain`, `dialog`, `Menu` | Runtime | Electron binaries | – | Window creation succeeds |
| 17 | **React / React‑DOM** | Bundled in `dist/` | Runtime | `dist/` (compiled) | – | React tree renders |
| 18 | **TypeScript** | – | **Dev‑only** | **Excluded** from portable ZIP | – | `unzip -l` must show **no** `typescript` in `node_modules` |

---

## 3. Runtime vs. development‑only summary

| Category | Packaged? | Reason |
|----------|-----------|--------|
| **Runtime required** | **Yes** for: Electron, bundled server, workbench desktop, renderer assets, daemon worker, Tree‑sitter WASM, grammar catalogs, IPC protocol, semantic indexer, vector engine, core Node/Electron built‑ins, React/React‑DOM, optional native modules (with fallback). | Needed for startup, rendering, parsing, indexing, and storage. |
| **Development only** | **No** – must be excluded from the portable ZIP. | `typescript`, `vite` (source), `Inno Setup` (installer generator), `curl`, `ditto`, `hdiutil`, benchmark data, Firebase skills. |
| **Optional native modules** | **Conditional** – included only if the CI build compiles the native `.node` files; otherwise a fallback is activated. | Platform‑specific; may be missing on clean distribution machines. |

---

## 4. Verification checklist

- [ ] Extract the ZIP onto a clean Windows VM.  
- [ ] Verify `typescript` is **absent** from `node_modules`.  
- [ ] Confirm `tree-sitter*.wasm` files exist under `resources/node_modules/tree-sitter-wasm/wasm/`.  
- [ ] Run the packaged app; daemon emits `float:daemon:ready` and `float:wasm:loaded`.  
- [ ] Run on a machine **without** Visual C++ Redistributable; verify fallback warnings for SQLite, policy‑watcher, keymap, registry.  
- [ ] Verify the SQLite fallback writes to a JSON file (not an in‑memory map) and logs a warning.  
- [ ] Confirm `validateReleaseArtifacts.cjs` passes (size ≥ 20 MB, correct binary headers).  

--- 

*End of FLOAT_B3_RUNTIME_DEPENDENCY_CLOSURE.md*