[CmdletBinding()]
param(
    [switch]$Dev,
    [switch]$NoOpen
)
$ErrorActionPreference = 'Stop'
$offlineFile = Join-Path $PSScriptRoot 'standalone\PaperForge.html'
if (-not $Dev) {
    if (-not (Test-Path -LiteralPath $offlineFile -PathType Leaf)) {
        throw 'Missing standalone/PaperForge.html. Run npm ci and npm run build:offline first.'
    }
    if ($NoOpen) { Write-Output $offlineFile } else { Invoke-Item -LiteralPath $offlineFile }
    return
}
Push-Location -LiteralPath $PSScriptRoot
try {
    if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) { throw 'Node.js and npm are required for -Dev.' }
    if (-not (Test-Path -LiteralPath '.\node_modules\.bin\vite.cmd')) {
        npm.cmd ci
        if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    }
    if ($NoOpen) { npm.cmd run dev } else { npm.cmd run dev -- --open }
    if ($LASTEXITCODE -ne 0) { throw 'Vite failed to start.' }
} finally {
    Pop-Location
}
