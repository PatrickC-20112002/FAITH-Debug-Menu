<#
Install or remove the debug menu in a FAITH v1.7 folder.

  Install.ps1 -GameFolder <FAITH folder> -ModTool <UndertaleModTool.exe>
  Install.ps1 -GameFolder <FAITH folder> -Uninstall

Only data.win is changed. Keep the original as data.win.before-debug-menu
so -Uninstall can restore it later.
#>
param(
    [Parameter(Mandatory)][string]$GameFolder,
    [string]$ModTool,
    [switch]$Uninstall
)
$ErrorActionPreference = 'Stop'

# Only accept the Windows v1.7 build we have tested.
$originalHash = '6E3113A2071C880270826A285880B6034A01856A3AE96C0489B286E9DC350813'
$GameFolder = (Resolve-Path -LiteralPath $GameFolder).Path
$data   = Join-Path $GameFolder 'data.win'
$backup = Join-Path $GameFolder 'data.win.before-debug-menu'
$record = Join-Path $GameFolder 'data.win.debug-menu-hashes'   # Hashes of our installed builds
$new    = Join-Path $GameFolder 'data.win.new'                 # Temporary build output
function Get-Hash([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash }
function Remove-Files([string[]]$Paths) { foreach ($file in $Paths) { if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force } } }
# Replace the file in one operation. Move-Item -Force could delete the original
# before a failed move, leaving the game without data.win.
function Set-Data([string]$From) { [IO.File]::Replace($From, $data, [NullString]::Value) }

foreach ($name in 'FAITH.exe', 'data.win') {
    if (-not (Test-Path -LiteralPath (Join-Path $GameFolder $name) -PathType Leaf)) { throw "$name was not found in $GameFolder." }
}
if (Get-Process -Name FAITH -ErrorAction SilentlyContinue) { throw 'FAITH is running. Close it first.' }

# Refuse unknown files so we do not overwrite another mod or a game update.
# Also check the backup before touching an existing install.
$known = @(if (Test-Path -LiteralPath $record) { Get-Content -LiteralPath $record })
$current = Get-Hash $data
$isOriginal = $current -eq $originalHash
if (-not $isOriginal -and $current -notin $known) {
    throw 'data.win is not the original FAITH v1.7 file or a build made by this script, so nothing was changed. Use "Verify integrity of game files" in Steam to get the original back.'
}
if (-not $isOriginal -and (-not (Test-Path -LiteralPath $backup) -or (Get-Hash $backup) -ne $originalHash)) {
    throw 'The backup of data.win is missing or damaged, so nothing was changed. Use "Verify integrity of game files" in Steam to get the original back.'
}

if ($Uninstall) {
    if (-not $isOriginal) { Set-Data $backup }
    if ((Get-Hash $data) -ne $originalHash) { throw 'data.win was not restored correctly. Use "Verify integrity of game files" in Steam.' }
    Remove-Files $backup, $record, $new
    'Debug menu removed. data.win is the original file again.'
    return
}

if (-not $ModTool) { throw 'Use -ModTool to give the path to UndertaleModTool.exe.' }
try {
    if ($isOriginal) {
        Copy-Item -LiteralPath $data -Destination $backup -Force
        if ((Get-Hash $backup) -ne $originalHash) { throw 'The backup of data.win could not be made.' }
    }
    # Build from the original each time to avoid adding the menu twice.
    # Record the new hash before swapping in the finished file.
    & (Join-Path $PSScriptRoot 'Build-Mod.ps1') -InputData $backup -OutputData $new -ModTool $ModTool
    @($known) + (Get-Hash $new) | Select-Object -Unique | Out-File -LiteralPath $record -Encoding ascii
    Set-Data $new
} catch {
    # Clean up the failed build. Keep the backup if a modded file is still installed.
    Remove-Files $(if ($isOriginal) { $new, $backup, $record } else { $new })
    throw "Not installed, and data.win was not changed. $($_.Exception.Message)"
}
'Debug menu installed. Press F1 in the game to open it.'
'Saves and Steam achievements are not protected. The game writes them as usual.'
