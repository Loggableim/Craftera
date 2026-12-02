# Deploy The Last 100 Godot presentation APK to a USB ADB device (Nothing Phone).
# Requires Godot 4.7.1 + Android export templates under craftera-tools / %APPDATA%\Godot.
# Presentation only — not a live simulation.

param(
  [string]$Serial = "00166157Q000249",
  [switch]$SkipExport,
  [switch]$NoLaunch
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Proj = Join-Path $RepoRoot "games\the-last-100\godot"
$OutDir = Join-Path $Proj "build\android"
$Apk = Join-Path $OutDir "the-last-100-debug.apk"
$CapDir = Join-Path $Proj "device-captures"

$GodotCandidates = @(
  $env:GODOT_BIN,
  (Join-Path $env:USERPROFILE "craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe"),
  (Join-Path $env:USERPROFILE "craftera-tools\godot\Godot_v4.7.1-stable_win64.exe")
) | Where-Object { $_ -and (Test-Path $_) }

if (-not $GodotCandidates) {
  throw "Godot 4.7.1 not found. Set GODOT_BIN or install under %USERPROFILE%\craftera-tools\godot\"
}
$Godot = $GodotCandidates[0]

$AdbCandidates = @(
  (Join-Path $env:LOCALAPPDATA "Android\Sdk\platform-tools\adb.exe"),
  (Join-Path $env:ANDROID_HOME "platform-tools\adb.exe"),
  (Join-Path $env:ANDROID_SDK_ROOT "platform-tools\adb.exe")
) | Where-Object { $_ -and (Test-Path $_) }

if (-not $AdbCandidates) { throw "adb.exe not found under Android SDK platform-tools" }
$Adb = $AdbCandidates[0]

New-Item -ItemType Directory -Force -Path $OutDir, $CapDir | Out-Null

Write-Host "adb devices:"
& $Adb devices -l
$state = (& $Adb -s $Serial get-state 2>$null)
if ($state -ne "device") {
  throw "Device $Serial not ready (state='$state'). Unlock phone / accept USB debugging."
}

if (-not $SkipExport) {
  Write-Host "Import $Proj"
  & $Godot --headless --path $Proj --import
  if ($LASTEXITCODE -ne 0) { throw "Godot import failed: $LASTEXITCODE" }
  Write-Host "Export Android debug -> $Apk"
  & $Godot --headless --path $Proj --export-debug "Android" $Apk
  if ($LASTEXITCODE -ne 0) { throw "Godot export failed: $LASTEXITCODE" }
}

if (-not (Test-Path $Apk)) { throw "APK missing: $Apk" }
Write-Host "Install $($(Get-Item $Apk).Length) bytes"
& $Adb -s $Serial install -r $Apk
if ($LASTEXITCODE -ne 0) { throw "adb install failed: $LASTEXITCODE" }

if (-not $NoLaunch) {
  Write-Host "Launch via monkey (GodotApp is not exported)"
  & $Adb -s $Serial shell monkey -p com.craftera.thelast100 -c android.intent.category.LAUNCHER 1 | Out-Null
  Start-Sleep -Seconds 4
  $capRemote = "/sdcard/craftera_deploy.png"
  $capLocal = Join-Path $CapDir "deploy.png"
  & $Adb -s $Serial shell screencap -p $capRemote
  & $Adb -s $Serial pull $capRemote $capLocal | Out-Null
  & $Adb -s $Serial shell rm $capRemote | Out-Null
  Write-Host "Capture: $capLocal"
  & $Adb -s $Serial shell dumpsys window | Select-String -Pattern "mCurrentFocus" | Select-Object -First 2
}

Write-Host "OK"
