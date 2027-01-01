<#
Tests the installer in a temporary game folder using an original v1.7 data.win.
Only src and tools\mod are copied over, so the test cannot rely on private tools.
The original game files are not changed.
#>
param(
    [Parameter(Mandatory)][string]$ModTool,
    [Parameter(Mandatory)][string]$GameFolder
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$original = Join-Path $GameFolder 'data.win'
$work = Join-Path ([IO.Path]::GetTempPath()) "debug menu test $PID"   # Test paths with spaces
$copy = Join-Path $work 'mod'; $game = Join-Path $work 'game'; $data = Join-Path $game 'data.win'
$script:failed = 0
function Check([string]$What, [bool]$Ok, [string]$Detail = '') {
    if (-not $Ok) { $script:failed++ }
    '{0}  {1}{2}' -f $(if ($Ok) { 'PASS' } else { 'FAIL' }), $What, $(if ($Detail) { " ($Detail)" })
}
function Get-Hash([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash }
function Files { (Get-ChildItem -LiteralPath $game | Sort-Object Name | ForEach-Object { $_.Name }) -join ', ' }
# Start a separate PowerShell process, just like running the installer normally.
function Run([string[]]$More) {
    $ErrorActionPreference = 'Continue'   # Let us check the installer's own error output
    $script:text = (& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $copy 'tools\mod\Install.ps1') -GameFolder $game @More 2>&1 | Out-String) -replace '\s+', ' '
    $LASTEXITCODE -eq 0
}
# Simulate a file lock while the installer is running.
function Run-Locked([string[]]$More) {
    $handle = [IO.File]::Open($data, 'Open', 'Read', 'Read')
    try { Run $More } finally { $handle.Close() }
}

if (Get-Process -Name FAITH -ErrorAction SilentlyContinue) { throw 'FAITH is running. Close it first.' }
try {
    New-Item -ItemType Directory -Force -Path $game, (Join-Path $copy 'tools') | Out-Null
    Copy-Item -LiteralPath (Join-Path $root 'src') -Destination $copy -Recurse
    Copy-Item -LiteralPath (Join-Path $root 'tools\mod') -Destination (Join-Path $copy 'tools') -Recurse
    Copy-Item -LiteralPath $original -Destination $game
    [IO.File]::WriteAllText((Join-Path $game 'FAITH.exe'), 'stand-in')
    $clean = Get-Hash $original
    $tool = @('-ModTool', $ModTool)

    Check 'a locked data.win stops the install and leaves nothing behind' (-not (Run-Locked $tool) -and $script:text -match 'data.win was not changed' -and (Get-Hash $data) -eq $clean -and (Files) -eq 'data.win, FAITH.exe') (Files)
    Check 'installs' (Run $tool) $script:text
    $installed = Get-Hash $data
    Check 'data.win changed and the original was kept' ($installed -ne $clean -and (Get-Hash "$data.before-debug-menu") -eq $clean)
    Check 'installing again gives the same file' ((Run $tool) -and (Get-Hash $data) -eq $installed)
    $installedFiles = Files
    Check 'a failed second install keeps the menu and the backup' (-not (Run @('-ModTool', (Join-Path $game 'FAITH.exe'))) -and (Get-Hash $data) -eq $installed -and (Files) -eq $installedFiles) (Files)
    Check 'a locked data.win stops the removal and keeps the backup' (-not (Run-Locked '-Uninstall') -and (Get-Hash $data) -eq $installed -and (Files) -eq $installedFiles)
    $saved = Join-Path $work 'saved'; Copy-Item -LiteralPath $game -Destination $saved -Recurse

    # Simulate a game update or another mod replacing data.win.
    [IO.File]::WriteAllText($data, 'other version')
    Check 'refuses to install over an unknown data.win' (-not (Run $tool) -and $script:text -match 'nothing was changed')
    Check 'refuses to uninstall over an unknown data.win' (-not (Run '-Uninstall') -and (Get-Content -LiteralPath $data -Raw) -eq 'other version')

    # Simulate Steam verifying and restoring the original game file.
    Copy-Item -LiteralPath $original -Destination $data -Force
    Check 'cleans up after Steam restored the original' ((Run '-Uninstall') -and (Files) -eq 'data.win, FAITH.exe')

    # Put the installed build back to test a normal uninstall.
    Copy-Item -Path (Join-Path $saved '*') -Destination $game -Force
    Check 'uninstalls without UndertaleModTool' (Run '-Uninstall') $script:text
    Check 'the original is back and nothing is left behind' ((Get-Hash $data) -eq $clean -and (Files) -eq 'data.win, FAITH.exe') (Files)
    Check 'uninstalling twice is harmless' ((Run '-Uninstall') -and (Get-Hash $data) -eq $clean)
    Check 'explains a missing ModTool and changes nothing' (-not (Run @()) -and $script:text -match '-ModTool' -and (Files) -eq 'data.win, FAITH.exe')
    Check 'a wrong ModTool changes nothing' (-not (Run @('-ModTool', (Join-Path $game 'FAITH.exe'))) -and $script:text -match 'SingleFile download' -and (Get-Hash $data) -eq $clean -and (Files) -eq 'data.win, FAITH.exe')
    Check 'the source data.win is unchanged' ((Get-Hash $original) -eq $clean)
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
}
"Result: $(if ($script:failed) { "$($script:failed) failed" } else { 'all passed' })"
exit [int]($script:failed -ne 0)
