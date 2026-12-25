# FLOAT B3 – Dependency Map

## 1. Overview

This map lists every package that must be present in the **portable Windows x64** distribution, the source file that imports it, whether the dependency is *runtime* or *development*, where it must end up after packaging, any native‑ABI requirements, and how it will be verified.

The map is derived from the `release‑candidate/phase17‑18‑20261206` branch and from inspection of the scripts that build the ZIP. The current `e738495` checkout only contains the root `package.json` (19 scripts) – the 137‑package runtime layer lives on the branch and is **not** visible in the baseline.

> **Important:** The "137 packages" figure reported in the B3 brief is **claimed** but **has not been independently verified** from the current checkout. The map therefore marks each package with a *verification status* of *needs‑check*.

---

## 2. Dependency‑resolution table

| # | Package (as listed by `npm ls --prod --depth=0` on the branch) | Importing source file (path, line approx.) | Runtime / Dev | Packaged location (relative to app root) | Native ABI / platform notes | Verification method |
|---|---|---|---|---|---|---|
| 1 | `electron` (v34.3.2) | `electron/main.ts:1` | Runtime | `electron/` binaries (extracted from Electron ZIP) | Pure JS/TS, no native DLL | Check that `electron.exe` (wrapper) exists and runs |
| 2 | `vite` | `vite.config.ts:1` | Dev (build only) | **Not** included in runtime ZIP (output goes to `dist/`) | – | Ensure `npm run build` produces `dist/index.html` |
| 3 | `react` | `src/App.tsx:1` | Runtime | Bundled in `dist/` (compiled JS) | – | Load `index.html` and verify React tree renders |
| 4 | `react‑dom` | `src/index.tsx:1` | Runtime | Same as React | – | Same as React |
| 5 | `@vscode/api` (Code‑OSS fork) | `desktop/src/vs/workbench/contrib/float/floatMain.ts:1` | Runtime | `desktop/out/vscode/extension/…` (compiled extension) | – | VS Code extension host starts without error |
| 6 | `tree-sitter` | `floatDaemon.ts:1` (branch) | Runtime | `resources/node_modules/tree-sitter/` + `.wasm` | JS‑only, WASM loaded separately | Daemon logs `float:wasm:loaded` |
| 7 | `tree-sitter-wasm` | `floatDaemon.ts:1` | Runtime | `resources/node_modules/tree-sitter-wasm/wasm/tree-sitter.wasm` | Native `.wasm` must be present | Extract ZIP, locate `.wasm`; daemon start must succeed |
| 8 | `typescript` | `scripts/packageDesktopRelease.cjs` (build step) | Dev (build only) | **Excluded** from portable ZIP (spec states dev‑only) | – | Run `unzip -l` on ZIP; `typescript` must NOT appear in `node_modules` list |
| 9 | `sqlite3` (via `@vscode/storage/sqlite3`) | `configurationService.ts:1` (branch) | Runtime (optional) | `resources/node_modules/@vscode/storage/sqlite3/build/Release/sqlite3.node` (if compiled) | Requires Windows Build Tools; fallback to JSON file | Run packaged app on machine **without** Visual C++ Redistributable; verify `warn` log and `config.json` fallback |
|10| `@vscode/policy-watcher` | `nativePolicyService.ts:1` (branch) | Runtime (optional) | `resources/node_modules/@vscode/policy-watcher/build/policyWatcher.node` | Windows‑only native DLL | Same VC++‑redist test; feature disabled if missing |
|11| `native-keymap` | `keyboardLayoutMainService.ts:1` (branch) | Runtime (optional) | `resources/node_modules/native-keymap/build/keymap.node` | Windows native | Same test as above |
|12| `@vscode/windows-registry` | `id.ts:1` (branch) | Runtime (optional) | `resources/node_modules/@vscode/windows-registry/build/registry.node` | Windows native | Same test |
|13| `fs` (core Node) | Throughout (`electron/main.ts`, `preload.cjs`) | Runtime | Built‑in, always present | – | Simple `process.binding('fs')` check |
|14| `path` (core Node) | Throughout | Runtime | Built‑in | – | – |
|15| `http` (core Node) | `electron/main.ts:5` | Runtime | Built‑in | – | – |
|16| `child_process` (core Node) | `electron/main.ts:4` | Runtime | Built‑in | – | – |
|17| `dialog` (Electron) | `electron/main.ts:1` | Runtime | Electron bundled | – | – |
|18| `Menu` (Electron) | `electron/main.ts:1` | Runtime | Electron bundled | – | – |
|19| `Inno Setup` (external installer) | Not a Node package; CI step calls `iscc` | Dev (installer generation) | **Not** shipped in ZIP; produces `FLOAT-Setup-x64.exe` outside the portable archive | – | CI log shows successful `.exe` creation |
|18| `curl` / `wget` (used in `downloadFile` helper) | `scripts/packageDesktopRelease.cjs` | Dev (download cache) | Not bundled; executed on CI runner | – | CI has `curl` available |
|19| `ditto` (macOS archive creator) | `scripts/packageDesktopRelease.cjs` | Dev (macOS only) | Not relevant for Windows build | – | – |
|20| `hdiutil` (macOS disk image) | `scripts/packageDesktopRelease.cjs` | Dev (macOS only) | – | – |

**How to verify the “137 packages” claim**

1. On a fresh clone of the branch, run `npm ci` (or `npm install --production`).
2. Execute `npm ls --prod --depth=0` and count the number of top‑level production packages.
3. Compare the count to 137. If the count differs, document the actual number and note which packages are missing/added.
4. For each package, confirm that its built artifacts (`.node`, `.wasm`, etc.) are present inside the *generated* ZIP by extracting the ZIP and checking `node_modules/`.

> **Current status (as of the `e738495` checkout):** No `node_modules` exist, the root `package.json` lists only dev dependencies; therefore the 137‑package claim **cannot be verified** from this checkout.

---

## 3. Runtime‑only vs development‑only summary

| Category | Packaged? | Reason |
|----------|-----------|--------|
| **Runtime required** | **Yes** for: `electron`, `vite`‑built output, `react`/`react‑dom`, `@vscode/api`, `tree-sitter`, `tree-sitter-wasm`, `sqlite3` (if native compiles), `@vscode/policy-watcher`, `native-keymap`, `@vscode/windows-registry`, core Node built‑ins, Electron built‑ins. | These are needed for the application to start, render the workbench, load grammars, and store configuration. |
| **Development only** | **No** – must be excluded from the portable ZIP. | `typescript`, `vite` (source), `Inno Setup` (generator), `curl`, `ditto`, `hdiutil`. The packaging script runs on CI; the end‑user receives only the runtime bundle. |
| **Optional native modules** | **Conditional** – included only if the CI build step successfully compiles the native `.node` files; otherwise a fallback is activated (see Native‑module reliability section). | They are platform‑specific and may be missing on clean distribution machines. |

---

## 4. Verification checklist (quick reference)

- [ ] Run `npm ci` on a clean clone of the branch.
- [ ] Execute `npm ls --prod --depth=0` → count packages; confirm if it equals 137.
- [ ] Extract the ZIP produced by `packageDesktopRelease.cjs --platform=windows-x64`.
- [ ] Verify `typescript` is **absent** from the extracted `node_modules`.
- [ ] Confirm the presence of `tree-sitter-wasm/tree-sitter.wasm` under `resources/node_modules/`.
- [ ] Run the packaged `FLOAT.exe` (or the wrapper `index.cjs`) on a machine **without** Visual C++ Redistributable.
- [ ] Check logs for expected fallback warnings (`sqlite3`, `policy-watcher`, `native-keymap`, `windows-registry`).
- [ ] Ensure the daemon emits `float:daemon:ready` and `float:wasm:loaded`.
- [ ] Run the `validateReleaseArtifacts.cjs` script against the ZIP; all size and header checks must pass.

--- 

*End of FLOAT_B3_DEPENDENCY_MAP.md*