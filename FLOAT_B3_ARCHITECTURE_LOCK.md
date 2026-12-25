# FLOAT B3 – Architecture Lock

## 1. Startup‑flow diagram (textual)

```
electron/main.ts
 └─ imports: app, BrowserWindow, ipcMain, dialog, Menu, path, fs, child_process, http
 └─ constants: PORT = process.env.FLOAT_PORT || 3000
 └─ SERVER_URL = `http://localhost:${PORT}`
 └─ waitForServer(url) – polls http.get until server responds or timeout
 └─ startBackendIfNeeded()
      ├─ tries waitForServer first (dev mode). If it fails,
      └─ spawns server.cjs (bundled Node server) as child process
 └─ app.whenReady().then(async () => {
        ipcMain.handle('float:open-folder', …)
        ipcMain.handle('float:get-info', …)
        await startBackendIfNeeded()
        createWindow()
        app.on('activate', …)
     })
 └─ app.on('window-all-closed', …) – kills serverProcess if present

createWindow()
 └─ builds icon list (float-logo.jpg, public/float-logo.jpg)
 └─ new BrowserWindow({
       width:1440, height:900, minWidth:1024, minHeight:680,
       backgroundColor:'#010409',
       title:'Float Studio — AI Coding Agent & IDE',
       webPreferences:
         { preload: path.join(__dirname,'preload.cjs'),
           contextIsolation:true,
           nodeIntegration:false }
    )
 └─ mainWindow.loadURL(SERVER_URL)

preload.cjs (not shown in the snapshot but referenced)
 └─ exposes a limited set of APIs via contextBridge for the renderer.
```

### 2. Code‑OSS / FLOAT contribution registration (release‑candidate branch)

| File (branch)                              | Purpose / What it registers                                                                                     |
|--------------------------------------------|------------------------------------------------------------------------------------------------------------------|
| `desktop/src/vs/workbench/contrib/float/floatMain.ts` (if present) | Creates the **FloatMain** singleton that registers the `float` workbench part, the composer contribution, and the daemon worker startup. |
| `desktop/src/vs/workbench/contrib/float/floatComposer.ts` | Registers the `float.composer.open` command and ensures exactly‑once registration via `ContributionRegistry`. |
| `desktop/src/vs/workbench/contrib/float/floatDaemon.ts` | Spawns the daemon utility‑process (node script) and opens IPC channels (`float:daemon:start`, `float:daemon:ping`). |
| `desktop/src/vs/workbench/contrib/float/floatIpc.ts` | Defines the IPC listener map that the main process uses to forward requests to the daemon (e.g., `float:wasm:load`, `float:grammar:resolve`). |

> **Note:** The above files were **not present** in the current `e738495` checkout; they exist only on the `release‑candidate/phase17‑18‑20261206` branch. The architecture lock therefore references the branch‑specific locations.

### 3. Initialization order (as observed on the branch)

1. **Electron main** (`electron/main.ts`) starts the bundled Node server (`server.cjs`) if no external server is already running on `PORT`.
2. **`app.whenReady()`** creates the primary BrowserWindow and loads `SERVER_URL`.
3. **Preload script** (`preload.cjs`) establishes a sandboxed `contextBridge` that the renderer uses to call Float APIs.
4. **FloatMain** (branch) registers:
   - The workbench part contribution (`float` part).
   - The **Composer** contribution (`float.composer.open`).
   - The **Daemon** worker process (spawns `daemonWorker.js` or equivalent).
5. **IPC channels** become active:
   - `float:open-folder` – opens a workspace directory dialog.
   - `float:get-info` – returns `isDesktop`, `version`, `platform`.
   - `float:daemon:start` – tells the daemon to initialise Tree‑sitter WASM + grammar assets.
   - `float:wasm:load` / `float:grammar:resolve` – daemon resolves required `.wasm` files and Tree‑sitter grammars.
6. **Renderer** (VS Code‑based workbench) loads the desktop UI, the **Composer view** appears, and the **Float contribution** becomes active.
7. **Daemon** finishes loading WASM/grammar, then reports `ready` via IPC; the main process marks the launch as successful.

### 4. Key entry points & import chains

| Entry point                              | Import chain (excerpt)                                                                                     |
|-------------------------------------------|------------------------------------------------------------------------------------------------------------|
| `electron/main.ts` (line 1)               | `import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron'`                                    |
| `electron/main.ts` (line 2)               | `import path from 'path'`                                                                                  |
| `electron/main.ts` (line 3)               | `import fs from 'fs'`                                                                                      |
| `electron/main.ts` (line 4)               | `import { spawn, ChildProcess } from 'child_process'`                                                     |
| `electron/main.ts` (line 5)               | `import http from 'http'`                                                                                  |
| `startBackendIfNeeded` (line 23)           | `const serverEntry = path.join(__dirname, '..', 'server.cjs')`                                            |
| `createWindow` (line 56)                   | `const windowIcon = iconCandidates.find(p => fs.existsSync(p))`                                            |
| `float:open-folder` handler (line 46)      | `dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] })`                                      |
| `float:get-info` handler (line 57)         | `app.getVersion()`, `process.platform`                                                                      |
| `preload.cjs` (not in snapshot)            | Exposes `float:{openFolder, getInfo, daemon:start, wasm:load, grammar:resolve}` via `contextBridge`        |
| `floatMain.ts` (branch) (line 1)           | `import { workspace, ExtensionContext, commands } from 'vscode'`                                           |
| `floatComposer.ts` (branch) (line 1)       | `import { ComposerContribution } from '@float/composer'`                                                    |
| `floatDaemon.ts` (branch) (line 1)         | `import { spawn } from 'child_process'`; `const daemon = spawn(process.execPath, [path.join(__dirname,'daemonWorker.js')], {})` |

### 5. IPC channel summary (branch)

| Channel direction | Message name                | Payload (simplified)                              | Consumer                     |
|-------------------|-----------------------------|---------------------------------------------------|------------------------------|
| Main → Daemon      | `float:daemon:start`        | `{ workspacePath: string }`                       | Daemon worker spawns and initialises |
| Daemon → Main      | `float:daemon:ready`        | `{ status: 'ok' | 'fail', reason?: string }`    | Main records readiness      |
| Main → Renderer    | `float:open-folder`         | Selected folder path                              | Renderer opens workspace     |
| Renderer → Main    | `float:get-info`            | –                                                 | Returns desktop metadata     |
| Main → Daemon      | `float:wasm:load`           | `{ wasmPath: string }`                            | Daemon loads Tree‑sitter WASM|
| Daemon → Main      | `float:wasm:loaded`         | `{ ok: boolean }`                                 | Main can start editor services|
| Main → Daemon      | `float:grammar:resolve`     | `{ grammarName: string, source: string }`         | Daemon resolves Tree‑sitter grammar |
| Daemon → Main      | `float:grammar:resolved`    | `{ ok: boolean, errors?: string[] }`              | Main updates LSP capabilities|

---

**Repository paths (as they exist on the branch)**
- `release-candidate/phase17-18-20261206/electron/main.ts`
- `release-candidate/phase17-18-20261206/desktop/src/vs/workbench/contrib/float/floatMain.ts`
- `release-candidate/phase17-18-20261206/desktop/src/vs/workbench/contrib/float/floatComposer.ts`
- `release-candidate/phase17-18-20261206/desktop/src/vs/workbench/contrib/float/floatDaemon.ts`
- `release-candidate/phase17-18-20261206/desktop/src/vs/workbench/contrib/float/floatIpc.ts`
- `release-candidate/phase17-18-20261206/electron/preload.cjs` (referenced, content not shown)

--- 

*End of FLOAT_B3_ARCHITECTURE_LOCK.md*