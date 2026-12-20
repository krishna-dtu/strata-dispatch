# Build from source on Windows 11 x64. Project libraries are bundled in third_party.
[CmdletBinding()]
param([switch]$InstallTools, [ValidateRange(1,16)][int]$Jobs = 2)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = $PSScriptRoot
function Find-StrataCompiler {
    $locations = @(
        "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\BrechtSanders.WinLibs.POSIX.UCRT_*\mingw64\bin",
        "$env:ProgramFiles\WinGet\Packages\BrechtSanders.WinLibs.POSIX.UCRT_*\mingw64\bin"
    )
    $command = Get-Command 'g++.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { $locations += (Split-Path -Parent $command.Source) }
    foreach ($location in $locations) {
        foreach ($item in (Get-Item -Path $location -ErrorAction SilentlyContinue)) {
            $missing = @('gcc.exe','g++.exe','cmake.exe','ctest.exe','ninja.exe') |
                Where-Object { -not (Test-Path -LiteralPath (Join-Path $item.FullName $_)) }
            if (-not $missing) { return $item.FullName }
        }
    }
}
function Invoke-StrataBuildTool {
    param([string]$Tool, [string[]]$Arguments)
    & (Join-Path $bin $Tool) @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Tool failed with exit code $LASTEXITCODE" }
}
$bin = Find-StrataCompiler
if (-not $bin -and $InstallTools) {
    if (-not (Get-Command 'winget.exe' -ErrorAction SilentlyContinue)) {
        throw 'Install Microsoft App Installer to get WinGet, or extract WinLibs x64 and add mingw64\bin to PATH.'
    }
    Write-Host 'Installing the open-source x64 WinLibs toolchain through WinGet...'
    & winget.exe install --id BrechtSanders.WinLibs.POSIX.UCRT --exact --source winget --architecture x64 --scope user --accept-source-agreements --accept-package-agreements
    $result = $LASTEXITCODE
    $bin = Find-StrataCompiler
    if (-not $bin) { throw "WinLibs unavailable after WinGet (exit $result). Reopen PowerShell or see README." }
}
if (-not $bin) { throw 'WinLibs x64 with CMake and Ninja is required. Run .\Setup.ps1 -InstallTools or use the README.' }
$oldPath = $env:Path
try {
    $env:Path = "$bin;$oldPath"
    $build = Join-Path $root 'build'
    Invoke-StrataBuildTool -Tool 'cmake.exe' -Arguments @('-S',$root,'-B',$build,'-G','Ninja','-DCMAKE_BUILD_TYPE=Release',
        "-DCMAKE_C_COMPILER=$bin\gcc.exe","-DCMAKE_CXX_COMPILER=$bin\g++.exe","-DCMAKE_MAKE_PROGRAM=$bin\ninja.exe")
    Invoke-StrataBuildTool -Tool 'cmake.exe' -Arguments @('--build',$build,'--parallel',"$Jobs")
    Invoke-StrataBuildTool -Tool 'ctest.exe' -Arguments @('--test-dir',$build,'--output-on-failure')
    Set-Content -LiteralPath (Join-Path $build '.setup-ok') -Value '2.0.0' -Encoding Ascii
    Write-Host 'Build complete. Run .\Run.ps1 to start Strata Dispatch.'
} finally { $env:Path = $oldPath }
