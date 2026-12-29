param(
  [string]$CamoufoxDir = "",
  [switch]$Rebuild,
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$WebDir = Join-Path $ProjectDir "web"
$DistDir = Join-Path $ProjectDir "dist"
$WebOutDir = Join-Path $WebDir "out"

function Find-CamoufoxDir {
  param([string]$Explicit)

  if ($Explicit) {
    $cleaned = $Explicit.Trim().Trim('"')
    if (Test-Path (Join-Path $cleaned "camoufox-pm.exe")) { return $cleaned }
    throw "Could not find camoufox-pm.exe in: $cleaned"
  }

  $candidates = New-Object System.Collections.Generic.List[string]
  if ($env:CAMOUFOX_PM_DIR) { $candidates.Add($env:CAMOUFOX_PM_DIR) }

  # 1. Running process path (most reliable if the app is currently open)
  $proc = Get-Process -Name "camoufox-pm" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($proc -and $proc.Path) {
    $candidates.Add((Split-Path -Parent $proc.Path))
  }

  # 2. Windows Uninstall registry keys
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

  # 3. Standard install and Desktop locations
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

  # 4. Interactive fallback
  Write-Host "Could not auto-detect Camoufox Profile Manager." -ForegroundColor Yellow
  $manual = Read-Host "Please paste or drag your Camoufox folder path (containing camoufox-pm.exe)"
  $manual = $manual.Trim().Trim('"')
  if ($manual -and (Test-Path (Join-Path $manual "camoufox-pm.exe"))) {
    return $manual
  }
  throw "Could not find camoufox-pm.exe. Pass -CamoufoxDir '<path>' to specify the install folder."
}

$CamoufoxDir = Find-CamoufoxDir -Explicit $CamoufoxDir
Write-Host "Target Camoufox folder: $CamoufoxDir" -ForegroundColor DarkCyan

$TargetWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui"
$BackupWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui.original"
$StagingWebUi = Join-Path $CamoufoxDir "_internal\camoufox_pm\webui.donut_staging"
$running = Get-Process -Name "camoufox-pm" -ErrorAction SilentlyContinue

# Resolve static bundle source (supports pre-built Release ZIP in dist/ or source build in web/out)
$SourceBundle = $null
if (-not $Rebuild -and (Test-Path (Join-Path $DistDir "index.html"))) {
  $SourceBundle = $DistDir
  Write-Host "[1/3] Using pre-built Donut UI bundle in $DistDir" -ForegroundColor Cyan
} elseif (-not $Rebuild -and (Test-Path (Join-Path $WebOutDir "index.html"))) {
  $SourceBundle = $WebOutDir
  Write-Host "[1/3] Using existing static build in $WebOutDir" -ForegroundColor Cyan
} elseif ($SkipBuild) {
  throw "No pre-built UI bundle found in $DistDir or $WebOutDir. Re-run without -SkipBuild."
} else {
  if (-not (Test-Path (Join-Path $WebDir "package.json"))) {
    throw "Source folder $WebDir not found and no pre-built bundle in $DistDir."
  }
  Write-Host "[1/3] Building static Donut UI bundle from source..." -ForegroundColor Cyan
  Push-Location $WebDir
  try {
    if (-not (Test-Path (Join-Path $WebDir "node_modules"))) {
      Write-Host "      Installing frontend dependencies (npm ci)..." -ForegroundColor DarkGray
      & npm.cmd ci
      if ($LASTEXITCODE -ne 0) { throw "npm ci failed with exit code $LASTEXITCODE" }
    }
    $env:NEXT_EXPORT = "1"
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Static build failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
  $SourceBundle = $WebOutDir
}

if (-not (Test-Path $BackupWebUi)) {
  if (Test-Path $TargetWebUi) {
    Write-Host "[2/3] Backing up original UI to $BackupWebUi ..." -ForegroundColor Cyan
    Copy-Item -Path $TargetWebUi -Destination $BackupWebUi -Recurse -Force
  }
} else {
  Write-Host "[2/3] Original UI backup already exists at $BackupWebUi (preserved)" -ForegroundColor DarkGray
}

Write-Host "[3/3] Installing Donut UI into $TargetWebUi ..." -ForegroundColor Cyan
if ($running) {
  # Mirror files in place while camoufox-pm.exe is running so directory handles stay intact.
  & robocopy $SourceBundle $TargetWebUi /MIR /NFL /NDL /NJH /NJS /NC /NS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) {
    throw "robocopy mirror failed with exit code $LASTEXITCODE"
  }
} else {
  if (Test-Path $StagingWebUi) {
    Remove-Item -Path $StagingWebUi -Recurse -Force
  }
  Copy-Item -Path $SourceBundle -Destination $StagingWebUi -Recurse -Force

  if (Test-Path $TargetWebUi) {
    Remove-Item -Path $TargetWebUi -Recurse -Force
  }
  Move-Item -Path $StagingWebUi -Destination $TargetWebUi
}

Set-Content -Path (Join-Path $TargetWebUi ".donut-ui-plugin") -Value "Camoufox Donut UI Plugin (installed $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))" -Encoding UTF8

Write-Host ""
Write-Host "Done! Camoufox Donut UI has been installed." -ForegroundColor Green
if ($running) {
  Write-Host "camoufox-pm.exe is running — press F5 / Ctrl+R inside the window (or reopen it) to load the updated UI." -ForegroundColor Yellow
} else {
  Write-Host "You can now launch $(Join-Path $CamoufoxDir 'camoufox-pm.exe') as usual." -ForegroundColor Green
}
Write-Host "To restore the original UI at any time, run restore-original-ui.ps1 or double-click 还原原版界面.bat." -ForegroundColor DarkGray
