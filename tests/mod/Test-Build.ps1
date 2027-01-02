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

# Read the function table straight from the files, without the builder's library.
# Each entry is a name pointer, a call count and the address of the first call.
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.IO; using System.Text;
public static class FunctionTable {
    public static List<string> Read(string path) {
        byte[] b = File.ReadAllBytes(path); var list = new List<string>(); int at = 8;
        while (Encoding.ASCII.GetString(b, at, 4) != "FUNC") at += 8 + BitConverter.ToInt32(b, at + 4);
        for (int i = 0, n = BitConverter.ToInt32(b, at + 8); i < n; i++) {
            int entry = at + 12 + 12 * i, name = BitConverter.ToInt32(b, entry);
            list.Add(Encoding.UTF8.GetString(b, name, BitConverter.ToInt32(b, name - 4)) + "|" + BitConverter.ToInt32(b, entry + 4));
        }
        return list;
    }
}
'@
$gated = 'gamepad_axis_value', 'gamepad_button_check', 'gamepad_button_check_pressed', 'gamepad_button_check_released', 'gamepad_hat_value'
$old = [FunctionTable]::Read($data); $new = [FunctionTable]::Read($first)
# A wrapper's own definition adds one use to the entry it takes over.
$expected = @($old | ForEach-Object { $name, $count = $_ -split '\|'; if ($name -in $gated) { "gml_Script_mod_$name|$([int]$count + 1)" } })
$changed = @(for ($i = 0; $i -lt $old.Count; $i++) { if (($new[$i] -split '\|')[0] -cne ($old[$i] -split '\|')[0]) { $new[$i] } })
Check 'exactly the five gamepad entries are redirected' ($changed.Count -eq 5 -and -not (Compare-Object $expected $changed -CaseSensitive)) ($changed -join ', ')
$added = @($new | Select-Object -Skip $old.Count)
# One call from the wrapper, plus the ones written in the menu.
$menu = (Get-ChildItem -LiteralPath (Join-Path $root 'src\obj_mod_debug') -Filter *.gml | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
$calls = @($gated | ForEach-Object { $_ + '|' + (1 + [regex]::Matches($menu, '\b' + $_ + '\(').Count) })
Check 'only the wrappers and the menu call the original gamepad functions' (-not ($calls | Where-Object { $_ -cnotin $added })) ($calls -join ', ')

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
    @{ Name = 'a menu that reads the gated controller'; InputData = $data; Gml = 'x = mod_gamepad_button_check(0, gp_face1);'; Pattern = 'instead of the original' }
    @{ Name = 'a missing wrapper';  InputData = $data;  Gml = 'x = 1;'; Scripts = { $_ -replace 'mod_gamepad_hat_value', 'mod_other' }; Pattern = 'no wrapper for gamepad_hat_value' }
    @{ Name = 'a wrapper for the wrong function'; InputData = $data; Gml = 'x = 1;'; Scripts = { $_ -replace 'return gamepad_hat_value', 'return gamepad_axis_value' }; Pattern = 'gamepad_hat_value does not call the original' }
    @{ Name = 'an unknown function';    InputData = $data;  Gml = 'not_a_real_function();'; Pattern = 'does not exist' }
)
for ($i = 0; $i -lt $cases.Count; $i++) {
    $case = $cases[$i]; $folder = Join-Path $work "case$i"; $case.Out = Join-Path $folder 'refused.win'
    New-Item -ItemType Directory -Force -Path (Join-Path $folder 'events') | Out-Null
    if (Test-Path -LiteralPath $case.Out) { Remove-Item -LiteralPath $case.Out }
    [IO.File]::WriteAllText((Join-Path $folder 'events\Step_0.gml'), $case.Gml)
    New-Item -ItemType Directory -Force -Path (Join-Path $folder 'scripts') | Out-Null
    $gate = [IO.File]::ReadAllText((Join-Path $root 'src\scripts\mod_gamepad_gate.gml'))
    if ($case.Scripts) { $gate = $gate | ForEach-Object $case.Scripts }
    [IO.File]::WriteAllText((Join-Path $folder 'scripts\mod_gamepad_gate.gml'), $gate)
    $info = New-Object Diagnostics.ProcessStartInfo 'dotnet', "`"$builder`" `"$($case.InputData)`" `"$folder\events`" `"$folder\scripts`" `"$($case.Out)`""
    $info.UseShellExecute = $false; $info.RedirectStandardError = $true
    $case.Process = [Diagnostics.Process]::Start($info)
}
foreach ($case in $cases) {
    $text = $case.Process.StandardError.ReadToEnd(); $case.Process.WaitForExit()
    Check "refuses $($case.Name)" ($case.Process.ExitCode -ne 0 -and $text -match $case.Pattern -and -not (Test-Path -LiteralPath $case.Out)) $text.Trim()
}

# The menu must still be able to read the real controller. Build one that does.
$folder = Join-Path $work 'reader'; $out = Join-Path $folder 'reader.win'
New-Item -ItemType Directory -Force -Path (Join-Path $folder 'events') | Out-Null
[IO.File]::WriteAllText((Join-Path $folder 'events\Step_0.gml'), (($gated | ForEach-Object { "x = $_(0, 0);" }) -join "`n"))
& dotnet $builder $data "$folder\events" (Join-Path $root 'src\scripts') $out | Out-Null
$added = if ($LASTEXITCODE -eq 0) { @([FunctionTable]::Read($out) | Select-Object -Skip $old.Count) }
Check 'gamepad calls in the menu reach the original functions' ($added -and -not ($gated | Where-Object { "$_|2" -cnotin $added })) ($added -join ', ')
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out }

Remove-Item -LiteralPath $first, $second
"Result: $(if ($script:failed) { "$($script:failed) failed" } else { 'all passed' })"
exit [int]($script:failed -ne 0)
