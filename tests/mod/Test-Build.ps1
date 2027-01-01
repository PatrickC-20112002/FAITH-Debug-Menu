<#
Checks the build without installing the mod or launching FAITH.
Needs an original FAITH v1.7 data.win and FAITH.exe. Both are read-only inputs.
#>
param(
    [Parameter(Mandatory)][string]$ModTool,
    [Parameter(Mandatory)][string]$GameFolder
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$data = Join-Path $GameFolder 'data.win'
$work = Join-Path $root 'workspace\build\mod\test'
New-Item -ItemType Directory -Force -Path $work | Out-Null
$script:failed = 0
function Check([string]$What, [bool]$Ok, [string]$Detail = '') {
    if (-not $Ok) { $script:failed++ }
    '{0}  {1}{2}' -f $(if ($Ok) { 'PASS' } else { 'FAIL' }), $What, $(if ($Detail) { " ($Detail)" })
}
function Get-Hash([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash }
function Build([string]$Out) { & (Join-Path $root 'tools\mod\Build-Mod.ps1') -InputData $data -OutputData $Out -ModTool $ModTool }

$before = Get-Hash $data
$first = Join-Path $work 'first.win'; $second = Join-Path $work 'second.win'
$output = Build $first; Build $second | Out-Null
Check 'removing the menu gives back the input byte for byte' ([bool]($output -match 'reversal verified'))
Check 'two builds are identical' ((Get-Hash $first) -eq (Get-Hash $second)) (Get-Hash $first)
Check 'the input file is unchanged' ((Get-Hash $data) -eq $before)

# Check that the functions used by the menu are registered in FAITH.exe.
$exe = [Text.Encoding]::GetEncoding(28591).GetString([IO.File]::ReadAllBytes((Join-Path $GameFolder 'FAITH.exe')))
$used = (@($output -match '^Functions used: ')[0] -replace '^Functions used: ') -split ', '
$unknown = @($used | Where-Object { $exe.IndexOf("`0$_`0", [StringComparison]::Ordinal) -lt 0 })
Check 'every function exists in FAITH.exe' ($used.Count -gt 20 -and $unknown.Count -eq 0) $(if ($unknown) { $unknown -join ', ' } else { "$($used.Count) functions" })

# Give the builder some invalid GML and check that it refuses to build it.
# Start the tests together, then collect their results.
$builder = Join-Path $root 'workspace\build\mod\builder\ModBuilder.dll'
$cases = @(
    @{ Name = 'adding the menu twice';  InputData = $first; Gml = 'x = 1;'; Pattern = 'already contains' }
    @{ Name = 'a Steam function';       InputData = $data;  Gml = 'steam_set_achievement("X");'; Pattern = 'not allowed: steam_set_achievement' }
    @{ Name = 'loading a DLL';          InputData = $data;  Gml = 'x = external_define("a.dll", "f", dll_cdecl, ty_real, 0);'; Pattern = 'not allowed: external_define' }
    @{ Name = 'file access';            InputData = $data;  Gml = 'file_delete("sav_CH1.csv");'; Pattern = 'not allowed: file_delete' }
    @{ Name = 'an unknown function';    InputData = $data;  Gml = 'not_a_real_function();'; Pattern = 'does not exist' }
)
for ($i = 0; $i -lt $cases.Count; $i++) {
    $case = $cases[$i]; $folder = Join-Path $work "case$i"; $case.Out = Join-Path $folder 'refused.win'
    New-Item -ItemType Directory -Force -Path (Join-Path $folder 'events') | Out-Null
    if (Test-Path -LiteralPath $case.Out) { Remove-Item -LiteralPath $case.Out }
    [IO.File]::WriteAllText((Join-Path $folder 'events\Step_0.gml'), $case.Gml)
    $info = New-Object Diagnostics.ProcessStartInfo 'dotnet', "`"$builder`" `"$($case.InputData)`" `"$folder\events`" `"$($case.Out)`""
    $info.UseShellExecute = $false; $info.RedirectStandardError = $true
    $case.Process = [Diagnostics.Process]::Start($info)
}
foreach ($case in $cases) {
    $text = $case.Process.StandardError.ReadToEnd(); $case.Process.WaitForExit()
    Check "refuses $($case.Name)" ($case.Process.ExitCode -ne 0 -and $text -match $case.Pattern -and -not (Test-Path -LiteralPath $case.Out)) $text.Trim()
}

Remove-Item -LiteralPath $first, $second
"Result: $(if ($script:failed) { "$($script:failed) failed" } else { 'all passed' })"
exit [int]($script:failed -ne 0)
