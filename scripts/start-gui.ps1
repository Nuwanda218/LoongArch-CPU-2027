[CmdletBinding()]
param([switch]$Install, [switch]$Dev, [switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
& "$PSScriptRoot\check-env.ps1" -GuiOnly
$gui = Join-Path (Split-Path -Parent $PSScriptRoot) 'TEMU\gui'
Push-Location -LiteralPath $gui
try {
  if ($Install) {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'npm ci failed. See docs/troubleshooting.md.' }
  }
  if (!(Test-Path 'node_modules\.bin\electron-vite.cmd') -or !(Test-Path 'node_modules\electron\dist\electron.exe')) {
    throw 'Dependencies missing. Run scripts\start-gui.ps1 -Install first.'
  }
  if ($CheckOnly) { Write-Host "GUI ready in $gui"; return }
  if ($Dev) {
    npm.cmd run dev
  } else {
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'GUI build failed.' }
    npm.cmd start
  }
  if ($LASTEXITCODE) { throw 'Failed to launch TEMU Studio.' }
} finally {
  Pop-Location
}
