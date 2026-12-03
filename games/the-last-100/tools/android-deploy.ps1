#Requires -Version 5.1
<#
.SYNOPSIS
  Export The Last 100 Godot presentation as a debug APK and install on USB device.

.DESCRIPTION
  1. Locate GODOT_BIN
  2. Ensure export templates at %APPDATA%\Godot\export_templates\4.7.1.stable\
  3. Ensure debug.keystore
  4. Write EditorSettings Android SDK / JDK / keystore paths
  5. Headless --export-debug "Android"
  6. adb install -r, monkey launch (GodotApp is not exported), screencap
#>
[CmdletBinding()]
param(
  [string]$DeviceSerial = $(if ($env:ADB_SERIAL) { $env:ADB_SERIAL } else { '00166157Q000249' }),
  [string]$GodotBin = $env:GODOT_BIN,
  [string]$Adb = $env:ADB,
  [string]$AndroidSdk = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }),
  [string]$JavaHome = $(if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot' }),
  [switch]$SkipInstall,
  [switch]$SkipExport
)

$ErrorActionPreference = 'Stop'
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$ProjectDir = Join-Path $RepoRoot 'games\the-last-100\godot'
$ToolsGodot = Join-Path $env:USERPROFILE 'craftera-tools\godot'
$TemplateVersion = '4.7.1.stable'
$TemplateDir = Join-Path $env:APPDATA "Godot\export_templates\$TemplateVersion"
$Keystore = Join-Path $ToolsGodot 'debug.keystore'
$ApkOut = Join-Path $ProjectDir 'build\android\the-last-100-debug.apk'
$CaptureDir = Join-Path $ProjectDir 'device-captures'
$PackageName = 'com.craftera.thelast100'
$PresetName = 'Android'

function Write-Step([string]$Message) {
  Write-Host "==> $Message" -ForegroundColor Cyan
}

function Resolve-GodotBin {
  param([string]$Hint)
  $candidates = @()
  if ($Hint) { $candidates += $Hint }
  $candidates += @(
    (Join-Path $ToolsGodot 'Godot_v4.7.1-stable_win64_console.exe'),
    (Join-Path $ToolsGodot 'Godot_v4.7.1-stable_win64.exe'),
    (Join-Path $ToolsGodot 'Godot_v4.7.1-stable_win64.exe\Godot_v4.7.1-stable_win64_console.exe'),
    (Join-Path $ToolsGodot 'Godot_v4.7.1-stable_win64.exe\Godot_v4.7.1-stable_win64.exe')
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path -LiteralPath $c)) { return (Resolve-Path -LiteralPath $c).Path }
  }
  throw @"
Godot 4.7.1 binary not found.
Set GODOT_BIN or place Godot_v4.7.1-stable_win64(_console).exe under:
  $ToolsGodot
Deploy blocked until the editor binary is present.
"@
}

function Resolve-Adb {
  param([string]$Hint, [string]$Sdk)
  if ($Hint -and (Test-Path -LiteralPath $Hint)) { return (Resolve-Path -LiteralPath $Hint).Path }
  $fromSdk = Join-Path $Sdk 'platform-tools\adb.exe'
  if (Test-Path -LiteralPath $fromSdk) { return (Resolve-Path -LiteralPath $fromSdk).Path }
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  throw "adb not found. Set ADB or install platform-tools under $Sdk"
}

function Ensure-ExportTemplates {
  $marker = Join-Path $TemplateDir 'android_debug.apk'
  if (Test-Path -LiteralPath $marker) {
    Write-Step "Export templates present: $TemplateDir"
    return
  }
  $tpz = Join-Path $ToolsGodot 'Godot_v4.7.1-stable_export_templates.tpz'
  if (-not (Test-Path -LiteralPath $tpz)) {
    throw "Export templates missing and .tpz not found at $tpz"
  }
  $size = (Get-Item -LiteralPath $tpz).Length
  if ($size -lt 1MB) {
    throw "Export templates .tpz looks incomplete ($size bytes). Wait for download to finish: $tpz"
  }
  Write-Step "Installing export templates from $tpz"
  New-Item -ItemType Directory -Force -Path $TemplateDir | Out-Null
  $tmp = Join-Path $env:TEMP ("godot-templates-" + [guid]::NewGuid().ToString('n'))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  # Expand-Archive rejects .tpz; .tpz is a zip — copy to .zip or use ZipFile.
  $zipCopy = Join-Path $tmp 'templates.zip'
  try {
    Copy-Item -LiteralPath $tpz -Destination $zipCopy -Force
    Expand-Archive -LiteralPath $zipCopy -DestinationPath $tmp -Force
    $src = Join-Path $tmp 'templates'
    if (-not (Test-Path -LiteralPath $src)) {
      throw "Unexpected .tpz layout: missing templates/ (zip of export templates)"
    }
    Copy-Item -Path (Join-Path $src '*') -Destination $TemplateDir -Recurse -Force
  } finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
  }
  if (-not (Test-Path -LiteralPath $marker)) {
    throw "Template install failed; missing $marker"
  }
}

function Ensure-DebugKeystore {
  if (Test-Path -LiteralPath $Keystore) {
    Write-Step "Debug keystore present: $Keystore"
    return
  }
  $keytool = Join-Path $JavaHome 'bin\keytool.exe'
  if (-not (Test-Path -LiteralPath $keytool)) {
    throw "keytool not found at $keytool (set JAVA_HOME)"
  }
  Write-Step "Creating debug keystore: $Keystore"
  New-Item -ItemType Directory -Force -Path (Split-Path $Keystore) | Out-Null
  & $keytool -genkeypair -v `
    -keystore $Keystore `
    -storepass android `
    -alias androiddebugkey `
    -keypass android `
    -keyalg RSA `
    -keysize 2048 `
    -validity 10000 `
    -dname 'CN=Android Debug,O=Android,C=US'
  if ($LASTEXITCODE -ne 0) { throw "keytool failed with exit $LASTEXITCODE" }
}

function Ensure-EditorSettings {
  param(
    [string]$Sdk,
    [string]$Java,
    [string]$DebugKeystore
  )
  $godotConfig = Join-Path $env:APPDATA 'Godot'
  New-Item -ItemType Directory -Force -Path $godotConfig | Out-Null
  $settingsFiles = @(
    (Join-Path $godotConfig 'editor_settings-4.5.tres'),
    (Join-Path $godotConfig 'editor_settings-4.4.tres'),
    (Join-Path $godotConfig 'editor_settings-4.3.tres'),
    (Join-Path $godotConfig 'editor_settings-4.tres')
  )
  $existing = $settingsFiles | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  $target = if ($existing) { $existing } else { $settingsFiles[0] }

  $javaEsc = $Java -replace '\\', '/'
  $sdkEsc = $Sdk -replace '\\', '/'
  $ksEsc = $DebugKeystore -replace '\\', '/'

  $block = @"
export/android/java_sdk_path = "$javaEsc"
export/android/android_sdk_path = "$sdkEsc"
export/android/debug_keystore = "$ksEsc"
export/android/debug_keystore_user = "androiddebugkey"
export/android/debug_keystore_pass = "android"
"@

  if (-not (Test-Path -LiteralPath $target)) {
    Write-Step "Creating EditorSettings: $target"
    @"
[gd_resource type="EditorSettings" format=3]

[resource]

$block
"@ | Set-Content -LiteralPath $target -Encoding UTF8
    return
  }

  Write-Step "Updating EditorSettings Android paths: $target"
  $text = Get-Content -LiteralPath $target -Raw
  $replacements = @{
    'export/android/java_sdk_path'        = $javaEsc
    'export/android/android_sdk_path'     = $sdkEsc
    'export/android/debug_keystore'       = $ksEsc
    'export/android/debug_keystore_user'  = 'androiddebugkey'
    'export/android/debug_keystore_pass'  = 'android'
  }
  foreach ($key in $replacements.Keys) {
    $val = $replacements[$key]
    $line = "$key = `"$val`""
    if ($text -match [regex]::Escape($key)) {
      $text = [regex]::Replace($text, [regex]::Escape($key) + '\s*=\s*"[^"]*"', $line)
    } else {
      if ($text -notmatch '\[resource\]') {
        $text = $text.TrimEnd() + "`r`n`r`n[resource]`r`n"
      }
      $text = $text.TrimEnd() + "`r`n$line`r`n"
    }
  }
  Set-Content -LiteralPath $target -Value $text -Encoding UTF8 -NoNewline
}

function Invoke-Godot {
  param(
    [string]$Godot,
    [string[]]$GodotArgs
  )
  # Godot writes ERROR: lines to stderr for missing optional loaders; do not treat as PS terminating.
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    & $Godot @GodotArgs 2>&1 | ForEach-Object {
      Write-Host $_
      $_
    }
    return $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $prev
  }
}

function Invoke-Export {
  param([string]$Godot)
  New-Item -ItemType Directory -Force -Path (Split-Path $ApkOut) | Out-Null
  if (Test-Path -LiteralPath $ApkOut) { Remove-Item -LiteralPath $ApkOut -Force }
  Write-Step "Importing project (headless)"
  $null = Invoke-Godot -Godot $Godot -GodotArgs @('--headless', '--path', $ProjectDir, '--import', '--quit-after', '30')
  Write-Step "Exporting debug APK: $ApkOut"
  $code = Invoke-Godot -Godot $Godot -GodotArgs @('--headless', '--path', $ProjectDir, '--export-debug', $PresetName, $ApkOut)
  if (-not (Test-Path -LiteralPath $ApkOut)) {
    throw "Export failed (exit=$code); APK not created at $ApkOut"
  }
  $len = (Get-Item -LiteralPath $ApkOut).Length
  if ($len -lt 1MB) {
    throw "Export produced suspiciously small APK ($len bytes); exit=$code"
  }
  Write-Step "APK ready ($len bytes)"
}

function Resolve-DeviceSerial {
  param([string]$AdbPath, [string]$Preferred)
  $want = ("$Preferred").Trim()
  if ($want) {
    $state = & $AdbPath -s $want get-state 2>&1
    if ("$state".Trim() -eq 'device') { return $want }
  }
  $lines = & $AdbPath devices 2>&1 | ForEach-Object { "$_" }
  foreach ($line in $lines) {
    if ($line -match '^\s*([^\s]+)\s+device\s*$') {
      return $Matches[1]
    }
  }
  throw "No adb device in 'device' state. Preferred='$want'. Enable USB debugging / authorize this PC."
}

function Invoke-DeviceInstall {
  param([string]$AdbPath, [string]$Serial)
  $Serial = Resolve-DeviceSerial -AdbPath $AdbPath -Preferred $Serial
  Write-Step "Checking device $Serial"
  $state = & $AdbPath -s $Serial get-state 2>&1
  if ("$state".Trim() -ne 'device') {
    throw "Device $Serial not ready (state=$state). Enable USB debugging / authorize this PC."
  }
  Write-Step "Installing APK (replace)"
  & $AdbPath -s $Serial install -r $ApkOut
  if ($LASTEXITCODE -ne 0) { throw "adb install failed with exit $LASTEXITCODE" }

  ## Redmi feel smoke: STREAM_MUSIC=0 makes AudioTrack stay [mute] even after Godot bus unmute.
  Write-Step "Ensuring STREAM_MUSIC volume (diagnose #9 OS mute)"
  & $AdbPath -s $Serial shell cmd media_session volume --stream 3 --set 10 | Out-Null

  Write-Step "Launching $PackageName (GodotAppLauncher via monkey; GodotApp is not exported)"
  & $AdbPath -s $Serial shell monkey -p $PackageName -c android.intent.category.LAUNCHER 1
  if ($LASTEXITCODE -ne 0) {
    & $AdbPath -s $Serial shell am start -n "$PackageName/com.godot.game.GodotAppLauncher"
  }

  Start-Sleep -Seconds 3
  New-Item -ItemType Directory -Force -Path $CaptureDir | Out-Null
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $remote = '/sdcard/the-last-100-screencap.png'
  $local = Join-Path $CaptureDir "the-last-100-$stamp.png"
  Write-Step "Screencap -> $local"
  & $AdbPath -s $Serial shell screencap -p $remote
  & $AdbPath -s $Serial pull $remote $local
  & $AdbPath -s $Serial shell rm $remote
  if (Test-Path -LiteralPath $local) {
    Write-Host "Capture saved: $local"
  } else {
    Write-Warning "Screencap pull failed"
  }
}

# --- main ---
Write-Step "Project: $ProjectDir"
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir 'project.godot'))) {
  throw "project.godot missing under $ProjectDir"
}
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir 'export_presets.cfg'))) {
  throw "export_presets.cfg missing under $ProjectDir"
}

$godot = Resolve-GodotBin -Hint $GodotBin
Write-Step "GODOT_BIN=$godot"
$adbPath = Resolve-Adb -Hint $Adb -Sdk $AndroidSdk
Write-Step "ADB=$adbPath"
Write-Step "ANDROID_SDK=$AndroidSdk"
Write-Step "JAVA_HOME=$JavaHome"

Ensure-ExportTemplates
Ensure-DebugKeystore
Ensure-EditorSettings -Sdk $AndroidSdk -Java $JavaHome -DebugKeystore $Keystore

if (-not $SkipExport) {
  Invoke-Export -Godot $godot
} elseif (-not (Test-Path -LiteralPath $ApkOut)) {
  throw "-SkipExport set but APK missing: $ApkOut"
}

if (-not $SkipInstall) {
  Invoke-DeviceInstall -AdbPath $adbPath -Serial $DeviceSerial
}

Write-Step 'Done'
