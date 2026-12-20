[CmdletBinding()]
param([switch]$GuiOnly)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$gui = Join-Path $root 'TEMU\gui'
$node = Get-Command node.exe -ErrorAction SilentlyContinue
$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (!$node -or !$npm) { throw 'Install Node.js 24 with npm and reopen PowerShell.' }
& $node.Source -e "const [m,n]=process.versions.node.split('.').map(Number); console.log('Node',process.version); process.exit((m===22 && n>=13)||m>=24?0:1)"
if ($LASTEXITCODE) { throw 'Use Node.js 22.13+ (22.x) or 24+.' }
Write-Host "npm $(& $npm.Source --version)"
if ($LASTEXITCODE) { throw 'Cannot run npm.cmd' }
if (!(Test-Path -LiteralPath "$gui\package-lock.json")) { throw "Missing GUI at $gui" }
if (!(Test-Path -LiteralPath "$gui\node_modules\electron\dist\electron.exe")) {
  Write-Host '[setup] Run npm.cmd ci inside TEMU\gui or use start-gui.ps1 -Install'
}
if ($GuiOnly) { return }
# Pass argv without shell interpolation. Bound a stalled WSL startup.
$probe = @'
const { spawnSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { SystemRoot, TEMU_DISTRO, TEMU_USER, TEMU_REPO } = process.env
const root = process.argv[2]
console.log('WSL', TEMU_DISTRO || '(default)', 'user', TEMU_USER || '(default)')
const result = spawnSync(join(SystemRoot, 'System32', 'wsl.exe'), [
  ...(TEMU_DISTRO ? ['--distribution', TEMU_DISTRO] : []),
  ...(TEMU_USER ? ['--user', TEMU_USER] : []),
  '--cd', '/', '--exec', '/bin/bash', '-s', '--', root, TEMU_USER ? 'fixed' : 'auto', ...(TEMU_REPO ? [TEMU_REPO] : [])
], { input: readFileSync(join(root, 'scripts', 'check-env.sh'), 'utf8').replaceAll('\r', ''), timeout: 45000, windowsHide: true })
for (const buf of [result.stdout, result.stderr]) if (buf?.length) console.log(buf.toString(buf.includes(0) ? 'utf16le' : 'utf8').trimEnd())
if (result.error) console.error(result.error.message)
process.exitCode = result.status ?? 1
'@
$probe | & $node.Source - $root
if ($LASTEXITCODE) { throw 'Check WSL and TEMU settings. See docs/troubleshooting.md. Mock is available without WSL.' }
