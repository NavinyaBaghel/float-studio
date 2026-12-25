# FLOAT B3 – Verification Matrix

## Purpose

This matrix collects **independent, distribution‑focused tests** that must pass before a B3 commit can be considered verified. Every test runs against the **extracted portable ZIP** (or the installed `FLOAT‑Setup‑x64.exe`), **not** against source files or the developer’s `node_modules`.

The matrix is divided into ten work‑streams that map directly to the B3 claim categories listed in the objective.

---

## 1. Compilation (Build)

| # | Test | Command (run on CI/workstation) | Expected outcome |
|---|------|----------------------------------|------------------|
| 1.1 | `npm ci` (production) | `npm ci --no-audit --no-fund` | Installs exact lockfile versions; no `EERROR` |
| 1.2 | `npm run build` (Vite + Electron) | `npm run build` | `dist/` directory populated, `index.html` present, no console errors |
| 1.3 | `npm run build:float-daemon-worker` (if defined) | `npm run build:float-daemon-worker` | Produces `daemonWorker.js` (or `buildFloatDaemonWorker.mjs`) in `dist/` |

**Acceptance criterion**: All three commands exit with code 0; the `dist/` tree contains the files listed in the `packageDesktopRelease.cjs` `assembleAppPayload` step.

---

## 2. Packaging

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 2.1 | Generate Windows ZIP | `node scripts/packageDesktopRelease.cjs --platform=windows-x64` | `dist/release/FLOAT-Setup-x64.exe` **and** `dist/release/FLOAT-win32-x64.zip` are created |
| 2.2 | Generate Linux artefacts (optional) | `node scripts/packageDesktopRelease.cjs --platform=linux-x64` | `float-studio_amd64.deb` and `FLOAT-linux-x64.tar.gz` appear under `dist/release/` |
| 2.3 | Generate macOS artefacts (optional) | `node scripts/packageDesktopRelease.cjs --platform=darwin-arm64` | `FLOAT-arm64.dmg` and `FLOAT-darwin-arm64.zip` appear |

**Acceptance criterion**: Both the `.exe` and the `.zip` exist; the `.exe` is a genuine PE executable (MZ signature) – verified by `validateReleaseArtifacts.cjs`.

---

## 3. Archive integrity

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 3.1 | List ZIP contents | `unzip -l dist/release/FLOAT-win32-x64.zip` | Entry count reported (per B3 claim: **8 585** files; actual count must be recorded) |
| 3.2 | Total size check | `du -sh dist/release/FLOAT-win32-x64.zip` | Size ≈ 169 MB (reported figure); must be ≥ 20 MB gate |
| 3.3 | Binary header validation | `node scripts/validateReleaseArtifacts.cjs --platform=windows-x64` | ✅ Size ≥ 20 MiB **and** PE MZ header detected; no “SIZE FAILURE” or “HEADER FAILURE” messages |

**Acceptance criterion**: All three sub‑tests pass; the entry count and size are documented in the review report.

---

## 4. Runtime dependency resolution

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 4.1 | Extract ZIP to isolated dir | `mkdir /tmp/float-test && unzip -q dist/release/FLOAT-win32-x64.zip -d /tmp/float-test` | Directory contains `FLOAT.exe` (or wrapper `index.cjs`), `electron/`, `resources/`, `daemonWorker.js` |
| 4.2 | Run packaged app (no global Node) | On a clean Windows VM, execute `FLOAT.exe` (or `node /tmp/float-test/index.cjs`) | Application starts, main window appears, no “TypeScript not found” error |
| 4.3 | Verify daemon starts | Check console/log output for `float:daemon:ready` | Daemon reports `ready` status; IPC channel active |
| 4.4 | Confirm `typescript` **absent** from runtime | `grep -Ri "typescript" /tmp/float-test/node_modules 2>/dev/null || echo "typescript not present"` | No `typescript` in the extracted `node_modules` (only dev‑deps may remain) |

**Acceptance criterion**: The app launches successfully on a machine that has **no** global Node installation; `typescript` is absent from the runtime bundle.

---

## 5. WASM and grammar loading

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 5.1 | Locate WASM file | `find /tmp/float-test -name "tree-sitter.wasm"` | Returns a path under `resources/node_modules/tree-sitter-wasm/wasm/` |
| 5.2 | Daemon WASM load log | Run the app, capture stdout/stderr; grep for `float:wasm:loaded` | Log line present, `ok: true` |
| 5.3 | Grammar resolution | Run the app, trigger a language‑service action (e.g., open a `.ts` file); capture `float:grammar:resolved` | Log line present, `ok: true` and no “grammar not found” error |
| 5.4 | Independent path test (no repo‑relative paths) | Verify that the WASM path is **absolute** or packaged‑relative, not `../src/...` | The daemon reads the WASM from `./resources/node_modules/tree-sitter-wasm/wasm/tree-sitter.wasm` relative to the extracted directory |

**Acceptance criterion**: All four sub‑tests pass; the application can locate and use Tree‑sitter WASM grammars from the portable package alone.

---

## 6. Native‑module degradation

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 6.1 | Run on machine lacking VC++ Redist | Execute the packaged `FLOAT.exe` on a minimal Windows VM (no Visual C++ Redistributable) | Application starts; each native service logs a **warn** (policy‑watch, keymap, registry, sqlite3) and continues in fallback mode |
| 6.2 | Verify fallback UI remains functional | After native‑module fallback, perform a basic edit (open → edit → save → close) | Editing works; no crash; settings that have a fallback (e.g., SQLite → JSON) are stored in the session‑level JSON file |
| 6.3 | Log check | After run, grep logs for `warn` entries from the four modules | Four distinct `warn` messages present (or documented as “feature disabled”) |

**Acceptance criterion**: The application **does not crash**; each optional native module either loads successfully **or** gracefully disables its feature with an observable warning. No silent data loss (SQLite fallback must write to a JSON file, not just an in‑memory map).

---

## 7. Clean Windows first launch

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 7.1 | Execute installer | Run `FLOAT-Setup-x64.exe` (generated by Inno Setup) on a fresh Windows VM | Installer completes, creates `FLOAT` folder in `Program Files\Float Studio` |
| 7.2 | First‑run UI | Launch `FLOAT.exe` from the Start menu | Main window appears with title “Float Studio — AI Coding Agent & IDE” |
| 7.3 | No fatal exception | Verify that the process exits with code 0 **or** stays alive; no `Unhandled exception` dialog | Process stays alive, no crash report |

**Acceptance criterion**: Installer succeeds, first run produces the expected window, and no fatal startup exception occurs.

---

## 8. FLOAT contribution availability

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 8.1 | IPC query | After launch, send `float:get-info` via the UI or a test script | Response `{ isDesktop: true, version: x.y.z, platform: "win32" }` |
| 8.2 | Duplicate‑registration guard | Attempt to register the contribution a second time (e.g., via dev tools) | System logs `info` “Contribution already registered”; no error that aborts startup |
| 8.3 | Composer view appears | Open the Command Palette (`Ctrl+Shift+P`) and type `float.composer.open` | Composer view becomes visible; exactly one instance appears |

**Acceptance criterion**: The contribution is registered **once**, the `float.composer.open` command works, and the UI reflects the presence of the Float workbench.

---

## 9. File editing and persistence

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
| 9.1 | Open a test file | In the workbench, use `File → Open` to select a temporary `.txt` file inside the workspace folder | File content displayed in the editor |
| 9.2 | Edit & save | Modify content, choose `File → Save` | File on disk reflects the changes |
| 9.3 | Re‑open and verify | Close the file, re‑open it | Content persists exactly as saved (no corruption) |
| 9.4 | Persistence across restarts | Shut down the application, restart it, repeat 9.1‑9.3 | File content still present; if configuration uses SQLite fallback, the JSON file must be present for persistence; otherwise an informational warning is shown. |

**Acceptance criterion**: Editing, saving, and re‑opening a file works; data persists for the duration of the session; any cross‑session persistence is explicitly documented (JSON file presence).

---

## 10. Daemon health & semantic indexing

| # | Test | Command | Expected outcome |
|---|------|---------|------------------|
|10.1| Daemon ping| After launch, query `float:daemon:ping` (or check console output) | Responds `pong` and prints “daemon healthy”|
|10.2| Semantic index count| Trigger a syntax‑highlight or go‑to‑definition action; capture the index‑size report in logs | Log contains a non‑zero integer (e.g., “semantic index size: 237”) |
|10.3| Daemon stays alive| Leave the application running for 2 minutes without interaction; ensure the process does not exit | Process still alive; no “unexpected exit” in event viewer |
|10.4| Graceful shutdown| Use `File → Exit` or `Ctrl‑C` in the console; verify the daemon terminates cleanly (exit code 0) | Clean shutdown; no orphan processes |

**Acceptance criterion**: The daemon is responsive, reports semantic indexing activity, remains running for the session, and can be shut down cleanly.

---

## Overall pass condition

All **40** sub‑tests (across the ten work‑streams) must pass **on a clean Windows x64 VM** that has **no** build tools or global Node installation beyond the packaged distribution. The review report records the exact output of each command, the observed entry count/size, and any fallback warnings. Only when the matrix is fully green can the B3 verdict be moved from “UNVERIFIED” to a firm **PASS** (or **PARTIAL** if a limited set of optional native modules are known to be unavailable on the target configuration).

--- 

*End of FLOAT_B3_VERIFICATION_MATRIX.md*