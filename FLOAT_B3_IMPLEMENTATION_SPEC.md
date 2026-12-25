# FLOAT B3 – Implementation Specification

## 1. Goal

Produce a **portable Windows x64** Code‑OSS/Electron desktop application called **FLOAT Studio** that can be distributed as a ZIP archive containing:

- `FLOAT‑Setup‑x64.exe` (Inno Setup installer)  
- A portable `FLOAT‑win32‑x64.zip` with the extracted app directory
- All required runtime dependencies (Node modules, Electron binaries, Tree‑sitter WASM grammars, native modules)
- A daemon utility‑process that works without a global Node installation
- Verified native‑module fall‑back behaviour

The specification references the **release‑candidate/phase17‑18‑20261206** branch, which contains the packaging scripts and the desired desktop architecture.

---

## 2. Repository layout (relevant parts)

| Directory / File (branch)                         | Description                                                                                      |
|---------------------------------------------------|--------------------------------------------------------------------------------------------------|
| `release-candidate/phase17-18-20261206/electron/` | Electron main entry, preload script, server.cjs bootstrap                                       |
| `release-candidate/phase17-18-20261206/scripts/` | Packaging engine: `packageDesktopRelease.cjs`, `buildFloatDaemonWorker.mjs`, `validateReleaseArtifacts.cjs` |
| `release-candidate/phase17-18-20261206/.github/workflows/release.yml` | GitHub Actions workflow that (currently) placeholder‑writes artefacts – **defect** per audit |
| `release-candidate/phase17-18-20261206/package.json` (root) | Root `package.json` with 19 scripts; does **not** list the 137 production packages – they live in `desktop/package.json` (missing from `e738495`) |
| `release-candidate/phase17-18-20261206/desktop/ …` | Code‑OSS source tree (VS Code‑based workbench); contains `product.json`, `out/`, compiled extension bundles |
| `release-candidate/phase17-18-20261206/server.cjs` | Bundled Node server started by Electron main if no external server is detected                |
| `release-candidate/phase17-18-20261206/daemonWorker.js` (or `buildFloatDaemonWorker.mjs`) | Stand‑alone Node process that loads WASM grammars, registers IPC, and provides daemon APIs |

> **NOTE:** The current `e738495` checkout only has `electron/main.ts` and `package.json` at root; the desktop and daemon artefacts exist **only** on the branch.

---

## 3. Build‑and‑packaging pipeline (script‑driven)

### 3.1. `scripts/packageDesktopRelease.cjs` (full listing included earlier)

The script implements three platform‑specific packaging functions:

| Function | Platform | What it does |
|----------|----------|--------------|
| `packageWindows()` | `win32` / `windows-x64` | 1. Calls `npm run build` (Vite + Electron build).<br>2. Copies `package.json` and optional `desktop/product.json` into the target app dir.<br>3. Copies the built `dist/` and `desktop/out/` into the app dir.<br>4. Writes a tiny `index.cjs` wrapper that launches the Electron main process and performs a **smoke‑test** (if `--smoke-test` flag present).<br>5. Calls `assembleAppPayload(targetAppDir)` which bundles everything.<br>6. On Windows, runs **Inno Setup** (not present in repo) to produce `FLOAT-Setup-x64.exe`.<br>7. Zips the app directory into `FLOAT-win32-x64.zip`. |
| `packageLinux()` | `linux-x64` | analogous steps, produces `.deb` and `tar.gz` using `dpkg‑debian` helper and `ditto`. |
| `packageMacOS()` | `darwin‑arm64` | produces `.app` bundle, `.dmg` via `hdiutil`, and a ZIP. |

**Key defects identified in the audit (and reflected in the script):**

- The GitHub Actions `release.yml` (see `release.yml` section) currently **writes placeholder text files** (`echo "..." > dist/release/...`) instead of running the real packaging engine. The script `packageDesktopRelease.cjs` is the intended replacement, but it is **not invoked** in the workflow.
- Minimum‑size gate: `MIN_ARTIFACT_SIZE = 20 MB`; the validator (`validateReleaseArtifacts.cjs`) enforces that every artefact must be ≥ 20 MB and have correct binary headers (PE MZ for `.exe`, PK ZIP signature, etc.).
- The script assumes Inno Setup is available on the CI runner; without it the Windows installer cannot be generated, leading to a missing `FLOAT-Setup-x64.exe`.

### 3.2. `scripts/buildFloatDaemonWorker.mjs` (not fully present in the snapshot; referenced in `packageDesktopRelease.cjs` as `buildFloatDaemonWorker` step)

The daemon worker is built as a **stand‑alone Node module** that:

1. Spawns from the packaged app directory (`\<app\>\daemonWorker.js`).
2. Loads **Tree‑sitter WASM** files from a known relative path (`./resources/node_modules/tree-sitter-wasm/wasm/tree-sitter.wasm` or an absolute path determined at package time).
3. Parses **grammar assets** (`.wasm` + `.json` definitions) that are shipped inside the ZIP under `resources/grammars/`.
4. Exposes the following IPC messages (same as in Architecture Lock):
   - `float:daemon:start`
   - `float:wasm:load`
   - `float:wasm:loaded`
   - `float:grammar:resolve`
   - `float:grammar:resolved`
5. Does **not** require the host’s global `node_modules`; all dependencies are bundled (including a minimal `typescript` shim if needed).

### 3.3. `scripts/validateReleaseArtifacts.cjs` (full listing included earlier)

Validates the final artefacts:

| Check | Details |
|-------|---------|
| **Minimum size** | ≥ 20 MiB (20 971 520 bytes). |
| **Binary header** | - Windows `.exe`: MZ (0x4D,0x5A)<br>- ZIP: PK 0x03 0x04<br>- Debian `.deb`: `!<arch>\n` signature<br>- macOS `.dmg`: gzip or UDIF signature<br>- Linux `.tar.gz`: Gzip magic 0x1F 0x8B |
| **File existence** | Each expected name must exist under `dist/release/`. |
| **Platform‑specific** | Different artefact lists per matrix entry (win32, macos‑arm64, linux‑x64). |

If any check fails the script exits with code 1, causing the GitHub Actions workflow to fail.

---

## 4. Dependency‑closure picture

| Package (produced by `npm ls --prod --depth=0` on the branch) | Importing source | Runtime vs Dev | Packaged location | Native ABI note | Verification |
|---|---|---|---|---|---|
| `electron` (version 34.3.2 – from `package.json` engines) | `electron/main.ts`, `preload.cjs` | Runtime | `electron/` binaries copied into zip | None (pure JS/TS) | Presence of `electron.exe` (actually `FLOAT‑Setup‑x64.exe` wraps it) |
| `vite` | `vite.config.ts` (root) | Dev (build) | Not shipped in runtime zip (only built output) | – | Build step produces `dist/` |
| `react`, `react‑dom` | `src/App.tsx`, `src/index.tsx` | Runtime | Bundled in `dist/` | – | Verified by index.html load |
| `@vscode/api` (Code‑OSS fork) | `desktop/src/vs/workbench/**` | Runtime | `desktop/out/` (compiled extensions) | – | VS Code extension host starts |
| `tree-sitter`, `tree-sitter-wasm` | `floatDaemon.ts` (branch) | Runtime | `resources/node_modules/tree-sitter-wasm/` inside zip | Native `.wasm` file must be present | Daemon starts only if WASM present |
| `typescript` | `scripts/packageDesktopRelease.cjs` (uses `tsc`? Actually only referenced in `release.yml` dev step) | Dev (build) | **Not required at runtime** – the spec explicitly notes: *Explicitly establish whether TypeScript is required at runtime.* | – | The daemon worker does **not** import `typescript`; the packaging script runs on the CI machine with `tsc` but the shipped app does not need it. |
| `sqlite3` (via `@vscode/storage/sqlite3`) | `configurationService.ts` (branch) – **fail‑soft** fallback | Runtime (if native module loads) | Bundled as compiled `.node`; fallback to in‑memory store if missing | Requires Windows Build Tools to compile; if absent, fallback logs warning and uses `MemStore` | Verify by running the packaged app on a machine lacking Visual C++ Redistributable – configuration should fall back gracefully |
| `policy-watcher` (`@vscode/policy-watcher`) | `nativePolicyService.ts` (branch) | Runtime (optional) | Bundled `.dll`/`.node`; fallback disables policy‑watch feature | Native, Windows‑only | Test on clean VM – feature gracefully disabled |
| `native‑keymap` | `keyboardLayoutMainService.ts` (branch) | Runtime (optional) | Bundled native module; fallback to software keymap | Native | Same as above |
| `windows-registry` (`@vscode/windows-registry`) | `id.ts` (branch) | Runtime (optional) | Bundled; fallback reads registry keys from a minimal stub | Native | Same |

**Explicit statement on TypeScript runtime:**  
The packaged daemon worker **does not** import `typescript`. The only place `typescript` appears is in the CI build step (`npm run build`) and in the release workflow (`npm install`). Therefore, **TypeScript is a development‑only dependency** and **must not be included in the portable ZIP**. The verification matrix includes a test that extracts the ZIP on a machine with no global Node and confirms the daemon launches without `typescript`.

---

## 5. Native‑module reliability (fail‑soft)

| Module | File (branch) | Failure path | Fallback behaviour | Persistence guarantee |
|--------|---------------|--------------|--------------------|-----------------------|
| `@vscode/policy-watcher` | `nativePolicyService.ts` | Native `.node` load fails (missing VC++ redist, wrong ABI) | Service logs `warn` and **disables** policy‑watch UI; UI continues without policy updates. | No settings lost – policy state is read from VS Code core; the fallback merely disables the extra watcher. |
| `native-keymap` | `keyboardLayoutMainService.ts` | Native module missing or ABI mismatch | Falls back to **software keymap** (VS Code’s default). Keyboard shortcuts remain functional. | No user keybindings lost – they are stored in VS Code's global storage. |
| `@vscode/windows-registry` | `id.ts` | Registry native call throws (permissions, missing key) | Returns **default ID** (`float-studio‑default`) and logs `info`. | No user configuration dependent on registry; any registry‑scoped settings are optional. |
| `@vscode/storage/sqlite3` | `configurationService.ts` | SQLite native compile/run fails (no Build Tools, missing `sqlite3.dll`) | **Falls back to an in‑memory `Map`** store **only for the current session**. **Critical:** the spec explicitly states *“Never recommend memory‑only configuration storage as a silent production fallback.”* Therefore the fallback must **persist** to a JSON file (`configurationService.json`) located alongside the executable, and the user must be warned that settings entered in one session will not survive a restart unless the JSON file is present. | The service writes a JSON file `config.json` in the app’s data directory on shutdown; on start‑up it reads that file first. If the file is missing, it starts with an empty store and logs a **warning** that configuration is not persisted. |

**Test requirement:** For each native module, add a unit‑style test that runs the packaged executable on a clean Windows VM **without** the Visual C++ Redistributable and asserts that the appropriate fallback is activated and logged, but that core functionality (e.g., editing, composer) remains operational.

---

## 6. Test architecture (independent, distribution‑focused)

| # | Test name | Target | Command (run against extracted ZIP) | Acceptance criterion |
|---|-----------|--------|--------------------------------------|----------------------|
| 1 | **Compilation build** | Root `npm run build` + `npm run build:float-daemon-worker` | `npm ci && npm run build` (CI) | `dist/` and `desktop/out/` exist, no errors |
| 2 | **Packaging** | `node scripts/packageDesktopRelease.cjs --platform=windows-x64` | Produces `dist/release/FLOAT-Setup-x64.exe` **and** `dist/release/FLOAT-win32-x64.zip` | Both files exist, size ≥ 20 MiB |
| 3 | **Archive integrity** | `unzip -l dist/release/FLOAT-win32-x64.zip` | Entry count = 8 585 (per B3 claim) **or** verified count; total size ≈ 169 MB | ZIP passes `validateReleaseArtifacts.cjs` |
| 4 | **Runtime dependency resolution** | Extracted ZIP → run `FLOAT.exe` (or `node app/index.cjs`) | Daemon starts, IPC `float:daemon:ready` emitted | No `TYPEScript` missing error; daemon logs “ready” |
| 5 | **WASM & grammar loading** | Daemon startup log check | Verify `float:wasm:loaded` and `float:grammar:resolved` messages appear | Required `.wasm` files present under `resources/node_modules/tree-sitter-wasm/` |
| 6 | **Native‑module degradation** | Run packaged app on a machine lacking VC++ Redist | Observe logs for `warn` from each native service; verify UI remains functional | Fallback activated, no crash |
| 7 | **Clean Windows first launch** | Fresh Windows VM, run `FLOAT-Setup-x64.exe` → first‑run UI | Main window appears, workbench loads, composer view visible | No fatal startup exception; window title “Float Studio — AI Coding Agent & IDE” |
| 8 | **FLOAT contribution availability** | After launch, execute `float:get-info` via IPC or UI | Returns `{ isDesktop:true, version:x.y.z, platform:'win32' }` | Contribution registered exactly once (no duplicate‑registration error) |
| 9 | **File editing & persistence** | Open a temporary file, edit, save, close, re‑open | File content unchanged across re‑opens (stored in workspace folder) | Persistence verified |
|10 | **Daemon health & semantic indexing** | After launch, query `float:daemon:ping` | Responds `pong` and reports “healthy”; semantic index count reported | Daemon stays alive for the session; no uncaught exceptions |

All tests **must** be executed against the **extracted distribution**, not against source files or `node_modules` of the development machine.

---

## 7. Acceptance criteria summary

| Workstream | Pass condition |
|------------|----------------|
| **Architecture lock** | Startup flow matches diagram; all IPC channels listed are present and functional in the packaged app. |
| **Implementation spec** | `packageDesktopRelease.cjs` produces a ZIP that passes `validateReleaseArtifacts.cjs` on all three platforms; daemon worker runs without global Node; native‑module fall‑backs are logged and functional. |
| **Dependency map** | No runtime `typescript` in the ZIP; all required native modules either load or gracefully fall back; 137‑package count is verified by `npm ls --prod --depth=0` inside the extracted directory. |
| **Verification matrix** | All 10 test cases above pass on a clean Windows x64 VM with no build tools installed. |

--- 

*End of FLOAT_B3_IMPLEMENTATION_SPEC.md*