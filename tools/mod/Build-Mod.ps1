<#
Builds a new data.win with the debug menu. It does not install anything or
change the input file. The same input and source should give the same output.
Requires the .NET 10 SDK and UndertaleModTool.exe 0.9.2.0.
#>
param(
    [Parameter(Mandatory)][string]$InputData,
    [Parameter(Mandatory)][string]$OutputData,
    [Parameter(Mandatory)][string]$ModTool
)
$ErrorActionPreference = 'Stop'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'

$root    = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$events  = Join-Path $root 'src\obj_mod_debug'
$scripts = Join-Path $root 'src\scripts'
$work    = Join-Path $root 'workspace\build\mod'
$libs    = Join-Path $work 'modlib'; $builder = Join-Path $work 'builder'; $source = Join-Path $work 'builder-src'
$InputData  = (Resolve-Path -LiteralPath $InputData).Path
$OutputData = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputData)
$ModTool    = (Resolve-Path -LiteralPath $ModTool).Path
$sdks = @(if (Get-Command dotnet -ErrorAction SilentlyContinue) { & dotnet --list-sdks })
if (-not ($sdks | Where-Object { [int]($_ -split '\.')[0] -ge 10 })) { throw 'The .NET 10 SDK is needed: https://dotnet.microsoft.com/download' }
if ($InputData -eq $OutputData) { throw 'The input and output must be different files.' }

New-Item -ItemType Directory -Force -Path $builder, $source | Out-Null
& (Join-Path $PSScriptRoot 'Get-ModLib.ps1') -ModTool $ModTool -Destination $libs
# Build in the workspace so generated files stay out of the source folders.
foreach ($file in 'ModBuilder.csproj', 'Program.cs') { Copy-Item -LiteralPath (Join-Path $PSScriptRoot "ModBuilder\$file") -Destination $source }
# Use a relative output path to avoid dotnet copy errors in paths with
# apostrophes (for example C:\Users\O'Brien).
$log = & dotnet build (Join-Path $source 'ModBuilder.csproj') -c Release '-p:OutDir=..\builder\' "-p:ModLibDir=$libs" --nologo -v quiet
if ($LASTEXITCODE -ne 0) { $log; throw 'The mod builder did not compile.' }
Copy-Item -LiteralPath (Join-Path $libs 'Magick.Native-Q8-x64.dll') -Destination $builder

# Remove old output so a failed build cannot be mistaken for a successful one.
if (Test-Path -LiteralPath $OutputData) { Remove-Item -LiteralPath $OutputData }
& dotnet (Join-Path $builder 'ModBuilder.dll') $InputData $events $scripts $OutputData
if ($LASTEXITCODE -ne 0) { throw 'The debug menu was not built.' }
