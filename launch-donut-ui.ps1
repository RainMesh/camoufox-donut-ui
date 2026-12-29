param(
  [string]$CamoufoxDir = ""
)

$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DistDir = Join-Path $ProjectDir "dist"
$WebOutDir = Join-Path $ProjectDir "web\out"

$UiBundle = if (Test-Path (Join-Path $DistDir "index.html")) {
  $DistDir
} elseif (Test-Path (Join-Path $WebOutDir "index.html")) {
  $WebOutDir
} else {
  throw "No built Donut UI bundle found in dist/ or web/out/. Run install-to-camoufox.ps1 first or build web/."
}

$candidates = New-Object System.Collections.Generic.List[string]
if ($CamoufoxDir) { $candidates.Add($CamoufoxDir.Trim().Trim('"')) }
if ($env:CAMOUFOX_PM_DIR) { $candidates.Add($env:CAMOUFOX_PM_DIR) }
foreach ($dir in @(
  (Join-Path $env:LOCALAPPDATA "Programs\Camoufox Profile Manager"),
  (Join-Path $env:ProgramFiles "Camoufox Profile Manager"),
  (Join-Path $env:USERPROFILE "Desktop\Camoufox"),
  (Join-Path $env:USERPROFILE "Desktop\Camoufox Profile Manager")
)) {
  if ($dir) { $candidates.Add($dir) }
}

$exe = $null
foreach ($dir in ($candidates | Select-Object -Unique)) {
  $try = Join-Path $dir "camoufox-pm.exe"
  if (Test-Path $try) { $exe = $try; break }
}

if (-not $exe) {
  $manual = Read-Host "Please paste or drag your Camoufox folder path (containing camoufox-pm.exe)"
  $try = Join-Path ($manual.Trim().Trim('"')) "camoufox-pm.exe"
  if (Test-Path $try) { $exe = $try }
}

if (-not $exe) { throw "Could not locate camoufox-pm.exe." }

$env:CPM_WEBUI_DIR = $UiBundle
Write-Host "Launching $exe with CPM_WEBUI_DIR=$UiBundle ..." -ForegroundColor Cyan
Start-Process -FilePath $exe
