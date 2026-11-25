# Native Code - OSS (Electron) Build Script for Windows
# Prerequisites:
#   1. Python 3.11+ in PATH
#   2. Visual Studio 2022 Build Tools ("Desktop development with C++" + Windows SDK)
#   3. Node.js 20 LTS (or matching code-oss/.nvmrc)

$ErrorActionPreference = "Stop"

if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
  Write-Error "Python 3 is required to compile Code - OSS native node-gyp addons."
  exit 1
}

if (-not (Get-Command cl -ErrorAction SilentlyContinue)) {
  Write-Warning "MSVC 'cl.exe' was not found in PATH. Run from 'x64 Native Tools Command Prompt for VS 2022'."
}

Push-Location "$PSScriptRoot\..\code-oss"
try {
  Write-Host "Installing Code - OSS dependencies..."
  npm ci
  Write-Host "Compiling Code - OSS Electron desktop workbench..."
  npm run compile
  Write-Host "Launching Code - OSS Electron..."
  .\scripts\code.bat
} finally {
  Pop-Location
}
