#Requires -Version 5.1
[CmdletBinding(DefaultParameterSetName = 'Raw')]
param(
  [Parameter(Mandatory)][string]$StageProject,
  [Parameter(Mandatory)][string]$EditorProfile,
  [Parameter(Mandatory)][string]$GodotBin,
  [Parameter(Mandatory)][string]$OutputApk,
  [ValidateRange(1, 2147483647)][int]$VersionCode,
  [Parameter(Mandatory, ParameterSetName = 'SignVulkan')][string]$SignedOutputApk,
  [Parameter(Mandatory, ParameterSetName = 'SignVulkan')][string]$BuildTools,
  [Parameter(Mandatory, ParameterSetName = 'SignVulkan')][string]$JdkBin,
  [Parameter(Mandatory, ParameterSetName = 'SignVulkan')][string]$DebugKeystore,
  [Parameter(Mandatory, ParameterSetName = 'SignVulkan')][ValidatePattern('^[0-9a-fA-F]{64}$')][string]$ExpectedCertSha256,
  [Parameter(ParameterSetName = 'SignVulkan')][switch]$NormalizeZipTimestamps
)

$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..')).Path
$stage = (Resolve-Path -LiteralPath $StageProject).Path
$profile = (Resolve-Path -LiteralPath $EditorProfile).Path
$godot = (Resolve-Path -LiteralPath $GodotBin).Path
$apk = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputApk)
$manifest = $apk + '.build-inputs.json'
$signVulkan = $PSCmdlet.ParameterSetName -eq 'SignVulkan'
$rootPrefix = $repo + [IO.Path]::DirectorySeparatorChar
if ($stage -ieq $repo -or $stage.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'StageProject must be an isolated copy outside the checkout.'
}
if (!(Test-Path -LiteralPath (Join-Path $stage '.godot\imported') -PathType Container)) {
  throw 'StageProject must already have an import cache.'
}
if ([IO.Path]::GetExtension($apk) -ine '.apk' -or (Test-Path -LiteralPath $apk) -or (Test-Path -LiteralPath $manifest)) {
  throw 'OutputApk and its build-input manifest must both be new paths.'
}
if ($apk.StartsWith($stage + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'OutputApk must be outside StageProject.'
}
if ($signVulkan) {
  $signedApk = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($SignedOutputApk)
  $signingReceipt = $signedApk + '.signing.json'
  if ([IO.Path]::GetExtension($signedApk) -ine '.apk' -or $signedApk -ieq $apk -or
      (Test-Path -LiteralPath $signedApk) -or (Test-Path -LiteralPath $signingReceipt)) {
    throw 'SignedOutputApk and its signing receipt must be new paths distinct from the raw export.'
  }
  if ($signedApk.StartsWith($stage + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'SignedOutputApk must be outside StageProject.'
  }
}
$preset = Join-Path $stage 'export_presets.cfg'
$original = [IO.File]::ReadAllBytes($preset)
$configuration = [IO.File]::ReadAllText($preset)
$audit = Join-Path $PSScriptRoot 'audit-android-assets.py'
$sourceProject = Join-Path $repo 'games\the-last-100\godot'
$holds = & python $audit --print-exclusions
if ($LASTEXITCODE -ne 0 -or !$holds) { throw 'Could not load the asset holds.' }

function Set-Field([string]$Name, [string]$Value) {
  $field = [regex]::new('(?m)^' + [regex]::Escape($Name) + '=(.*)$')
  if ($field.Matches($configuration).Count -ne 1) { throw "Expected one $Name in the staged Android preset." }
  $field.Replace($configuration, { param($match) "$Name=$Value" }, 1)
}

if ($configuration -notmatch '(?m)^exclude_filter="([^"]*)"') { throw 'Missing staged exclude_filter.' }
$exclusions = (@($Matches[1] -split ',') + @($holds -split ',') + 'tools/*' | Where-Object { $_ } | Select-Object -Unique) -join ','
$configuration = Set-Field 'exclude_filter' ('"' + $exclusions + '"')
$configuration = Set-Field 'package/unique_name' '"com.craftera.thelast100.assetaudit"'
$configuration = Set-Field 'package/name' '"The Last 100 Asset Audit"'
$configuration = Set-Field 'package/signed' 'false'
$presetVersionCode = $null
if ($PSBoundParameters.ContainsKey('VersionCode')) {
  $configuration = Set-Field 'version/code' ([string]$VersionCode)
  $presetVersionCode = $VersionCode
} elseif ($configuration -match '(?m)^version/code=(\d+)\s*$') {
  $presetVersionCode = [int]$Matches[1]
}

function Get-Sha256([string]$Path) {
  $algorithm = [Security.Cryptography.SHA256]::Create()
  try {
    $stream = [IO.File]::OpenRead($Path)
    try { [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose() }
  } finally { $algorithm.Dispose() }
}

function Get-StagedInputs {
  $files = [Collections.Generic.List[string]]::new()
  $folders = [Collections.Generic.Stack[string]]::new()
  $folders.Push($stage)
  while ($folders.Count -gt 0) {
    $folder = $folders.Pop()
    foreach ($child in [IO.Directory]::EnumerateDirectories($folder)) {
      $relative = $child.Substring($stage.Length + 1).Replace('\', '/')
      if ($relative -eq '.godot') {
        $folders.Push((Join-Path $child 'imported'))
      } elseif ($relative -notin @('.git', 'build', 'device-captures', 'data/live', 'tools')) {
        $folders.Push($child)
      }
    }
    foreach ($file in [IO.Directory]::EnumerateFiles($folder)) {
      $relative = $file.Substring($stage.Length + 1).Replace('\', '/')
      if ($relative -ne '.git') { $files.Add($relative) }
    }
  }
  $files.Sort([StringComparer]::Ordinal)
  $hashes = [ordered]@{}
  foreach ($relative in $files) { $hashes[$relative] = Get-Sha256 (Join-Path $stage $relative) }
  $hashes
}

if ($configuration -notmatch '(?m)^gradle_build/use_gradle_build=false\r?$') {
  throw 'This audit export requires the direct Android APK preset.'
}
if ($configuration -notmatch '(?m)^custom_template/debug="([^"]*)"') {
  throw 'Missing staged debug template setting.'
}
$customTemplate = $Matches[1]
$base = & git -c "safe.directory=$($repo.Replace('\', '/'))" -C $repo rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the checkout revision.' }

$nonce = [guid]::NewGuid().ToString('N')
$temporaryApk = Join-Path ([IO.Path]::GetDirectoryName($apk)) ('.audit-' + $nonce + '.apk')
$temporaryManifest = $temporaryApk + '.json'
$temporarySigned = $null
$temporarySigningReceipt = $null
if ($signVulkan) {
  $temporarySigned = Join-Path ([IO.Path]::GetDirectoryName($signedApk)) ('.audit-signed-' + $nonce + '.apk')
  $temporarySigningReceipt = $temporarySigned + '.json'
}
$temporaryPreset = $preset + '.' + $nonce + '.tmp'
$previousProfile = $env:APPDATA
$presetReplaced = $false
try {
  $env:APPDATA = $profile
  $godotVersion = ((& $godot --version) -join ' ').Trim()
  if ($godotVersion -notmatch '^(\d+\.\d+(?:\.\d+)?\.[^.]+)') { throw 'Could not identify the Godot version.' }
  $templateVersion = $Matches[1]
  $template = if (!$customTemplate) {
    Join-Path $profile "Godot\export_templates\$templateVersion\android_debug.apk"
  } elseif ([IO.Path]::IsPathRooted($customTemplate)) {
    $customTemplate
  } else {
    Join-Path $stage ($customTemplate -replace '^res://', '')
  }

  [IO.File]::WriteAllText($temporaryPreset, $configuration)
  [IO.File]::Replace($temporaryPreset, $preset, [NullString]::Value)
  $presetReplaced = $true
  $before = Get-StagedInputs
  $godotHash = Get-Sha256 $godot
  $engine = $godot -replace '_console\.exe$', '.exe'
  $engineHash = if ($engine -ne $godot -and [IO.File]::Exists($engine)) { Get-Sha256 $engine }
  $templateHash = Get-Sha256 $template
  & $godot --headless --path $stage --export-debug Android $temporaryApk | Out-Host
  if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $temporaryApk -PathType Leaf)) { throw 'Audit APK export failed.' }
  & python $audit $temporaryApk --project $stage --reference-project $sourceProject
  if ($LASTEXITCODE -ne 0) { throw 'The audit APK did not pass the asset hold.' }

  $after = Get-StagedInputs
  foreach ($relative in @($before.Keys) + @($after.Keys)) {
    if ($before[$relative] -cne $after[$relative]) { throw "Staged export input changed: $relative" }
  }
  if ((Get-Sha256 $godot) -cne $godotHash -or (Get-Sha256 $template) -cne $templateHash) {
    throw 'Godot or its Android template changed during export.'
  }
  if ($engineHash -and (Get-Sha256 $engine) -cne $engineHash) { throw 'The Godot engine changed during export.' }
  $receipt = [ordered]@{
    schemaVersion = 1
    checkoutHead = $base
    stagedFilesMayDifferFromCheckout = $true
    godot = $godotVersion
    godotSha256 = $godotHash
    godotEngineSha256 = $engineHash
    androidTemplateSha256 = $templateHash
    apkSha256 = Get-Sha256 $temporaryApk
    apkBytes = (Get-Item -LiteralPath $temporaryApk).Length
    presetVersionCode = $presetVersionCode
    stagedFilesSha256 = $before
  }
  [IO.File]::WriteAllText($temporaryManifest, ($receipt | ConvertTo-Json -Depth 4))
  [IO.File]::WriteAllBytes($temporaryPreset, $original)
  [IO.File]::Replace($temporaryPreset, $preset, [NullString]::Value)
  $presetReplaced = $false
  [IO.File]::Move($temporaryApk, $apk)
  try {
    [IO.File]::Move($temporaryManifest, $manifest)
  } catch {
    [IO.File]::Move($apk, $temporaryApk)
    throw
  }
  Write-Output $apk
  Write-Output $manifest
  Write-Output $receipt.apkSha256

  if ($signVulkan) {
    $env:APPDATA = $previousProfile
    $sourceReceiptHash = Get-Sha256 $manifest
    $signer = Join-Path $PSScriptRoot 'sign-android-qa.py'
    $identityArgs = @()
    if ($PSBoundParameters.ContainsKey('VersionCode')) {
      $identityArgs = @('--expect-package', 'com.craftera.thelast100.assetaudit', '--expect-version-code', $VersionCode)
    }
    $normalizationArgs = @()
    if ($NormalizeZipTimestamps) { $normalizationArgs = @('--normalize-zip-timestamps') }
    $signingOutput = & python -B $signer --build-tools $BuildTools --jdk-bin $JdkBin --debug-keystore $DebugKeystore `
      --expected-cert-sha256 $ExpectedCertSha256 --expect-vulkan optional @identityArgs @normalizationArgs $apk $temporarySigned
    if ($LASTEXITCODE -ne 0 -or ![IO.File]::Exists($temporarySigned)) {
      throw 'Signing failed. The verified raw audit export and its receipt are available.'
    }
    $proof = ConvertFrom-Json -InputObject ($signingOutput -join "`n")
    & python $audit $temporarySigned --project $stage --reference-project $sourceProject
    if ($LASTEXITCODE -ne 0) { throw 'The signed audit APK did not pass the asset hold.' }
    if ($proof.sourceApkSha256 -cne $receipt.apkSha256 -or (Get-Sha256 $apk) -cne $receipt.apkSha256 -or
        $proof.apkSha256 -cne (Get-Sha256 $temporarySigned) -or $proof.vulkanPolicy -cne 'optional' -or
        $proof.signerCertificateSha256 -ine $ExpectedCertSha256 -or (Get-Sha256 $manifest) -cne $sourceReceiptHash) {
      throw 'The signing receipt does not match the verified audit artifacts.'
    }
    $proof | Add-Member -NotePropertyName sourceBuildInputsSha256 -NotePropertyValue $sourceReceiptHash
    [IO.File]::WriteAllText($temporarySigningReceipt, ($proof | ConvertTo-Json -Depth 4))
    [IO.File]::Move($temporarySigned, $signedApk)
    try {
      [IO.File]::Move($temporarySigningReceipt, $signingReceipt)
    } catch {
      [IO.File]::Move($signedApk, $temporarySigned)
      throw
    }
    Write-Output $signedApk
    Write-Output $signingReceipt
    Write-Output $proof.apkSha256
  }
} finally {
  $env:APPDATA = $previousProfile
  try {
    if ($presetReplaced) {
      [IO.File]::WriteAllBytes($temporaryPreset, $original)
      [IO.File]::Replace($temporaryPreset, $preset, [NullString]::Value)
    }
  } finally {
    foreach ($file in @($temporaryPreset, $temporaryApk, $temporaryManifest, $temporarySigned, $temporarySigningReceipt)) {
      if ([IO.File]::Exists($file)) { [IO.File]::Delete($file) }
    }
  }
}
