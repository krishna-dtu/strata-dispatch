[CmdletBinding()]
param(
    [ValidateRange(1,65535)][int]$Port = 8080,
    [string]$Database = 'data/strata.db',
    [switch]$Empty,
    [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$exe = Join-Path $PSScriptRoot 'build\strata.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw 'Run .\Setup.ps1 -InstallTools first.' }
$flags = @('--port',"$Port",'--db',$Database)
if ($Empty) { $flags += '--empty' }
if (-not $NoBrowser) { $flags += '--open' }
Push-Location -LiteralPath $PSScriptRoot
try {
    & $exe @flags
    if ($LASTEXITCODE -ne 0) { throw "Server exited with code $LASTEXITCODE. Try a different -Port." }
} finally { Pop-Location }
