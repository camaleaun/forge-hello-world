# Builds the hand-written native hello-forge into <out>\hello-forge.exe (default: native\windows\build).
# Needs the Visual Studio C++ tools (Build Tools or any edition). Works in Windows PowerShell 5.1.
param([string]$Out = (Join-Path $PSScriptRoot 'build'))
$ErrorActionPreference = 'Stop'

# A relative path means "relative to where you ran this".
$Out = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
New-Item -ItemType Directory -Force $Out | Out-Null

$arm = 'ARM64' -in $env:PROCESSOR_ARCHITECTURE, $env:PROCESSOR_ARCHITEW6432
$tools = if ($arm) { 'ARM64' } else { 'x86.x64' }
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
$vs = if (Test-Path $vswhere) { & $vswhere -latest -products * -requires "Microsoft.VisualStudio.Component.VC.Tools.$tools" -property installationPath }
if (-not $vs) {
  [Console]::Error.WriteLine('error: the Visual Studio C++ tools were not found. Install "Desktop development with C++" (Visual Studio Build Tools).')
  exit 1
}

# cl needs the variables that vcvars sets, so both run in one cmd. Paths travel as variables: they may have spaces.
$obj = Join-Path ([IO.Path]::GetTempPath()) "hello-forge-$PID"
New-Item -ItemType Directory -Force $obj | Out-Null
$env:HF_VCVARS = Join-Path $vs ('VC\Auxiliary\Build\' + $(if ($arm) { 'vcvarsarm64.bat' } else { 'vcvars64.bat' }))
$env:HF_INSTALLER = Split-Path $vswhere  # vcvars calls vswhere by name
$env:HF_SRC = $PSScriptRoot
$env:HF_OUT = $Out
$env:HF_OBJ = $obj
try {
  cmd /d /s /c 'set "PATH=%HF_INSTALLER%;%PATH%" && call "%HF_VCVARS%" >nul && cd /d "%HF_SRC%" && rc /nologo /fo "%HF_OBJ%\app.res" app.rc && cl /nologo /std:c++20 /O1 /DNDEBUG /D_HAS_EXCEPTIONS=0 /GR- /Gy /Gw /MT /utf-8 /W4 /WX "%HF_SRC%\main.cpp" "%HF_OBJ%\app.res" /Fo"%HF_OBJ%\\" /Fe"%HF_OUT%\hello-forge.exe" /link /SUBSYSTEM:WINDOWS /ENTRY:mainCRTStartup /OPT:REF /OPT:ICF /INCREMENTAL:NO /NODEFAULTLIB:libucrt.lib /DEFAULTLIB:ucrt.lib /MANIFEST:EMBED /MANIFESTINPUT:"%HF_SRC%\app.manifest" user32.lib gdi32.lib'
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
  Remove-Item -Recurse -Force $obj
}
Write-Output "built $(Join-Path $Out 'hello-forge.exe')"
