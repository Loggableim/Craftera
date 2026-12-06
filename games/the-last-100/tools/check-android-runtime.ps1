#Requires -Version 5.1
<#
.SYNOPSIS
  Capture the Android page size and verify the installed APK SHA-256 evidence.

.DESCRIPTION
  Writes one JSON object. Exit codes: 0 = match at 16 KiB, 1 = size, APK or
  save mismatch, 2 = evidence unavailable. ExpectedSha256 checks only the base APK.

  ExpectedSaveSha256 optionally compares the app-private Last 100 save using
  run-as and on-device sha256sum. This requires a debuggable APK. Only the
  hash leaves the device, and a save match cannot satisfy the 16 KiB check.

  ExpectedApkManifest is a JSON file with an apks array. Each entry must
  contain name and sha256 strings. Use the installed APK basename from
  pm path (for example base.apk or split_config.arm64_v8a.apk). The exact
  APKs selected for this device, including base.apk and every selected split,
  must appear once. Use digests of the APK files, not of the .apks archive.
#>
[CmdletBinding(DefaultParameterSetName = 'SingleApk')]
param(
  [Parameter(Mandatory, Position = 0)]
  [ValidatePattern('^[a-zA-Z0-9_.:\[\]-]+$')]
  [string]$Serial,

  [Parameter(Mandatory, Position = 1)]
  [ValidatePattern('^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$')]
  [string]$PackageName,

  [Parameter(Mandatory, ParameterSetName = 'SingleApk', Position = 2)]
  [ValidatePattern('^[a-fA-F0-9]{64}$')]
  [string]$ExpectedSha256,

  [Parameter(Position = 3)]
  [string]$Adb = $env:ADB,

  [Parameter(Mandatory, ParameterSetName = 'ApkSet')]
  [string]$ExpectedApkManifest,

  [ValidatePattern('^[a-fA-F0-9]{64}\z')]
  [string]$ExpectedSaveSha256
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$result = [ordered]@{
  check = 'android-page-size-and-installed-base-apk'
  checkedAtUtc = [DateTime]::UtcNow.ToString('o')
  serial = $Serial
  package = $PackageName
  expectedSha256 = $ExpectedSha256.ToLowerInvariant()
  pageSizeBytes = $null
  apkPaths = @()
  baseApkPath = $null
  actualSha256 = $null
  status = 'ERROR'
  reasons = @()
}
if ($ExpectedSaveSha256) {
  $result.save = [ordered]@{
    expectedSha256 = $ExpectedSaveSha256.ToLowerInvariant()
    actualSha256 = $null
    matches = $null
  }
}
$checkApkSet = $PSCmdlet.ParameterSetName -eq 'ApkSet'
if ($checkApkSet) {
  $result.check = 'android-page-size-and-installed-apk-set'
  $result.expectedSha256 = $null
  $result.expectedApks = @()
  $result.installedApks = @()
  $result.missingApks = @()
  $result.unexpectedApks = @()
  $result.mismatchedApks = @()
}
$exitCode = 2

function Invoke-AdbShell {
  param([string[]]$Arguments)

  $output = @(& $adbPath -s $Serial shell @Arguments 2>&1)
  $adbExit = $LASTEXITCODE
  $body = ($output | ForEach-Object { [string]$_ }) -join "`n"
  if ($adbExit -ne 0) {
    $detail = $body.Substring(0, [Math]::Min(400, $body.Length))
    throw "ADB $($Arguments[0]) failed (exit $adbExit): $detail"
  }
  return $body.Trim()
}

function Read-ExpectedApkSet {
  param([string]$ManifestPath)

  $manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
  if ($manifest.apks -isnot [array] -or $manifest.apks.Count -eq 0) {
    throw 'The APK manifest must contain a nonempty apks array.'
  }

  $expected = [System.Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
  foreach ($apk in $manifest.apks) {
    if ($apk.name -isnot [string] -or $apk.name -cnotmatch '^[A-Za-z0-9_][A-Za-z0-9_.+~-]*\.apk\z' -or
        $apk.sha256 -isnot [string] -or $apk.sha256 -notmatch '^[a-fA-F0-9]{64}\z') {
      throw 'Each APK manifest entry requires an installed APK basename and a 64-digit SHA-256.'
    }
    if ($expected.ContainsKey($apk.name)) {
      throw "Duplicate APK name in manifest: $($apk.name)"
    }
    $expected.Add($apk.name, $apk.sha256.ToLowerInvariant())
  }
  if (-not $expected.ContainsKey('base.apk')) {
    throw 'The APK manifest must include base.apk.'
  }
  return ,$expected
}

function Get-DeviceFileHash {
  param([string]$Path, [string]$RunAsPackage)

  $command = @('sha256sum', $Path)
  if ($RunAsPackage) { $command = @('run-as', $RunAsPackage) + $command }
  $hashText = Invoke-AdbShell -Arguments $command
  $hash = [regex]::Match($hashText, '^(?<sha>[A-Fa-f0-9]{64})[ \t]+\*?(?<path>[^\r\n]+)$')
  if (-not $hash.Success -or $hash.Groups['path'].Value -cne $Path) {
    throw "sha256sum returned no verifiable digest for $Path"
  }
  return $hash.Groups['sha'].Value.ToLowerInvariant()
}

try {
  if ($checkApkSet) {
    $expected = Read-ExpectedApkSet -ManifestPath $ExpectedApkManifest
    $result.expectedApks = @(foreach ($name in ($expected.Keys | Sort-Object -CaseSensitive)) {
      [ordered]@{ name = $name; sha256 = $expected[$name] }
    })
    $result.expectedSha256 = $expected['base.apk']
  }

  if ($Adb) {
    $adbPath = (Get-Item -LiteralPath $Adb).FullName
  } else {
    $sdk = $env:ANDROID_HOME
    if (-not $sdk) { $sdk = $env:ANDROID_SDK_ROOT }
    if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
    $adbPath = Join-Path $sdk 'platform-tools\adb.exe'
    if (-not (Test-Path -LiteralPath $adbPath -PathType Leaf)) {
      $adbPath = (Get-Command adb -CommandType Application).Source
    }
  }

  $pageSize = 0
  $pageSizeText = Invoke-AdbShell -Arguments @('getconf', 'PAGE_SIZE')
  if ($pageSizeText -notmatch '^\d+$' -or -not [int]::TryParse($pageSizeText, [ref]$pageSize) -or $pageSize -le 0) {
    throw 'getconf PAGE_SIZE returned no valid page size.'
  }
  $result.pageSizeBytes = $pageSize
  if ($pageSize -ne 16384) { $result.reasons += 'page_size_not_16384' }

  $pathsText = Invoke-AdbShell -Arguments @('pm', 'path', $PackageName)
  $paths = @(foreach ($line in ($pathsText -split '\r?\n')) {
    if ($line -notmatch '^package:(/[A-Za-z0-9_./~+=-]+\.apk)$') {
      throw 'pm path returned no usable APK path.'
    }
    $Matches[1]
  })
  $result.apkPaths = $paths
  if ($checkApkSet) {
    $installed = [System.Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    foreach ($path in $paths) {
      $name = $path.Substring($path.LastIndexOf('/') + 1)
      if ($installed.ContainsKey($name)) {
        throw "pm path returned an ambiguous APK name: $name"
      }
      $installed.Add($name, $path)
    }

    $result.missingApks = @($result.expectedApks | Where-Object { -not $installed.ContainsKey($_.name) } | ForEach-Object { $_.name })
    $result.unexpectedApks = @($installed.Keys | Where-Object { -not $expected.ContainsKey($_) } | Sort-Object -CaseSensitive)
    if ($result.missingApks.Count) { $result.reasons += 'missing_apk_paths' }
    if ($result.unexpectedApks.Count) { $result.reasons += 'unexpected_apk_paths' }

    foreach ($name in ($installed.Keys | Sort-Object -CaseSensitive)) {
      $path = $installed[$name]
      $sha256 = Get-DeviceFileHash -Path $path
      $result.installedApks += [ordered]@{ name = $name; path = $path; sha256 = $sha256 }
      if ($name -ceq 'base.apk') {
        $result.baseApkPath = $path
        $result.actualSha256 = $sha256
      }
      if ($expected.ContainsKey($name) -and $sha256 -cne $expected[$name]) {
        $result.mismatchedApks += $name
      }
    }
    if ($result.mismatchedApks.Count) { $result.reasons += 'apk_sha256_mismatch' }
  } else {
    $basePaths = @($paths | Where-Object { $_ -cmatch '/base\.apk$' })
    if ($paths.Count -eq 1) {
      $result.baseApkPath = $paths[0]
    } elseif ($basePaths.Count -eq 1) {
      $result.baseApkPath = $basePaths[0]
    } else {
      throw 'pm path did not identify a unique base APK.'
    }
    $result.actualSha256 = Get-DeviceFileHash -Path $result.baseApkPath
    if ($result.actualSha256 -cne $result.expectedSha256) { $result.reasons += 'base_apk_sha256_mismatch' }
  }

  if ($ExpectedSaveSha256) {
    $result.save.actualSha256 = Get-DeviceFileHash -Path 'files/last100_run_state.json' -RunAsPackage $PackageName
    $result.save.matches = $result.save.actualSha256 -ceq $result.save.expectedSha256
    if (!$result.save.matches) { $result.reasons += 'save_sha256_mismatch' }
  }

  $result.status = 'PASS'
  $exitCode = 0
  if ($result.reasons.Count -gt 0) {
    $result.status = 'FAIL'
    $exitCode = 1
  }
} catch {
  $result.reasons += $_.Exception.Message
}

$result | ConvertTo-Json -Depth 3 -Compress
exit $exitCode
