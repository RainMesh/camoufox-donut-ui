param(
  [string]$CamoufoxDir = ""
)

$ErrorActionPreference = "Stop"

function Find-CamoufoxDir {
  param([string]$Explicit)

  if ($Explicit) {
    $cleaned = $Explicit.Trim().Trim('"')
    if (Test-Path (Join-Path $cleaned "camoufox-pm.exe")) { return $cleaned }
    throw "Could not find camoufox-pm.exe in: $cleaned"
  }

  $candidates = New-Object System.Collections.Generic.List[string]
  if ($env:CAMOUFOX_PM_DIR) { $candidates.Add($env:CAMOUFOX_PM_DIR) }

  foreach ($hive in @(
    "HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*",
    "HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*"
  )) {
    $entries = Get-ItemProperty -Path $hive -ErrorAction SilentlyContinue |
      Where-Object { $_.DisplayName -like "*Camoufox Profile Manager*" }
    foreach ($entry in $entries) {
      if ($entry.InstallLocation) { $candidates.Add($entry.InstallLocation.TrimEnd('\')) }
      if ($entry.UninstallString) {
        $raw = $entry.UninstallString.Trim().Trim('"')
        if (Test-Path $raw) { $candidates.Add((Split-Path -Parent $raw)) }
      }
    }
  }

  foreach ($dir in @(
    (Join-Path $env:LOCALAPPDATA "Programs\Camoufox Profile Manager"),
    (Join-Path $env:ProgramFiles "Camoufox Profile Manager"),
    (Join-Path $env:USERPROFILE "Desktop\Camoufox"),
    (Join-Path $env:USERPROFILE "Desktop\Camoufox Profile Manager")
  )) {
    if ($dir) { $candidates.Add($dir) }
  }

  foreach ($dir in ($candidates | Select-Object -Unique)) {
    if ($dir -and (Test-Path (Join-Path $dir "camoufox-pm.exe"))) {
      return $dir
    }
  }

  Write-Host "Could not auto-detect Camoufox Profile Manager." -ForegroundColor Yellow
  $manual = Read-Host "Please paste or drag your Camoufox folder path (containing camoufox-pm.exe)"
  $manual = $manual.Trim().Trim('"')
  if ($manual -and (Test-Path (Join-Path $manual "camoufox-pm.exe"))) {
    return $manual
  }
  throw "Could not find camoufox-pm.exe. Pass -CamoufoxDir '<path>' to specify the install folder."
}

$CamoufoxDir = Find-CamoufoxDir -Explicit $CamoufoxDir
$TargetWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui"
$BackupWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui.original"
$StagingWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui.restore_staging"

$running = Get-Process -Name "camoufox-pm" -ErrorAction SilentlyContinue
if ($running) {
  Write-Warning "camoufox-pm.exe is currently running. Please close Camoufox Profile Manager first, then re-run this script."
  exit 1
}

if (-not (Test-Path (Join-Path $BackupWebUi "index.html"))) {
  throw "Original UI backup was not found at $BackupWebUi"
}

Write-Host "Restoring original Camoufox Profile Manager UI in $CamoufoxDir ..." -ForegroundColor Cyan
if (Test-Path $StagingWebUi) {
  Remove-Item -Path $StagingWebUi -Recurse -Force
}
Copy-Item -Path $BackupWebUi -Destination $StagingWebUi -Recurse -Force

if (Test-Path $TargetWebUi) {
  Remove-Item -Path $TargetWebUi -Recurse -Force
}
Move-Item -Path $StagingWebUi -Destination $TargetWebUi

Write-Host "Done! Original Camoufox UI has been restored." -ForegroundColor Green
