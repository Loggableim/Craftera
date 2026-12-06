#Requires -Version 5.1
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$StageProject,
  [Parameter(Mandatory)][string]$EditorProfile,
  [Parameter(Mandatory)][string]$GodotBin,
  [Parameter(Mandatory)][string]$BuildTools,
  [Parameter(Mandatory)][string]$DebugKeystore,
  [Parameter(Mandatory)][string]$ReferenceApk,
  [Parameter(Mandatory)][ValidateRange(1, 2100000000)][int]$VersionCode,
  [Parameter(Mandatory)][ValidatePattern('^[0-9A-Za-z._-]+$')][string]$VersionName,
  [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\godot\build\android')
)

$ErrorActionPreference = 'Stop'
$packageName = 'com.craftera.thelast100.fieldqa'
$source = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\godot')).Path
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\..')).Path
$stage = (Resolve-Path -LiteralPath $StageProject).Path
$profile = (Resolve-Path -LiteralPath $EditorProfile).Path
$godot = (Resolve-Path -LiteralPath $GodotBin).Path
$sdkTools = (Resolve-Path -LiteralPath $BuildTools).Path
$key = (Resolve-Path -LiteralPath $DebugKeystore).Path
$reference = (Resolve-Path -LiteralPath $ReferenceApk).Path
$separator = [IO.Path]::DirectorySeparatorChar

if ($stage -ieq $source -or $stage.StartsWith($repo + $separator, [StringComparison]::OrdinalIgnoreCase) -or
    $repo.StartsWith($stage + $separator, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'StageProject must be an isolated, imported Godot project outside the checkout.'
}
if (!(Test-Path -LiteralPath (Join-Path $stage 'project.godot') -PathType Leaf) -or
    !(Test-Path -LiteralPath (Join-Path $stage '.godot\imported') -PathType Container)) {
  throw 'The isolated project must already have an import cache.'
}

function Get-ProjectFiles([string]$Root) {
  $directories = 'addons', 'android', 'assets', 'data', 'docs', 'environments', 'materials', 'scenes', 'scripts', 'themes', 'ui'
  $files = @(Get-ChildItem -LiteralPath $Root -File -Force)
  foreach ($directory in $directories) {
    $path = Join-Path $Root $directory
    if (Test-Path -LiteralPath $path -PathType Container) {
      $files += @(Get-ChildItem -LiteralPath $path -Recurse -File)
    }
  }
  foreach ($file in $files) {
    $relative = $file.FullName.Substring($Root.Length + 1).Replace('\', '/')
    if (!$relative.StartsWith('data/live/')) {
      [pscustomobject]@{ Relative = $relative; Path = $file.FullName }
    }
  }
}

function Get-ApkInfo([string]$Apk) {
  $lines = & (Join-Path $sdkTools 'aapt2.exe') dump badging $Apk
  if ($LASTEXITCODE -ne 0) { throw "Could not read the package identity in $Apk" }
  $header = $lines | Where-Object { $_ -match '^package:' } | Select-Object -First 1
  if ($header -notmatch "^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'") {
    throw "Invalid package identity in $Apk"
  }
  return @{ Package = $Matches[1]; VersionCode = [int]$Matches[2]; VersionName = $Matches[3] }
}

function Get-Signer([string]$Apk) {
  $status = & (Join-Path $sdkTools 'apksigner.bat') verify --verbose --print-certs $Apk
  if ($LASTEXITCODE -ne 0 -or !($status -match '^Verified using v2 scheme.*: true$') -or
      !($status -match '^Verified using v3 scheme.*: true$')) {
    throw "APK signature v2/v3 verification failed for $Apk"
  }
  $certificates = @($status | Where-Object { $_ -match '^Signer #\d+ certificate SHA-256 digest: ' })
  if ($certificates.Count -ne 1 -or $certificates[0] -notmatch ': ([0-9a-f]{64})$') {
    throw "Expected one signer in $Apk"
  }
  return $Matches[1].ToLowerInvariant()
}

function Set-PresetValue([string]$Text, [string]$Key, [string]$Value) {
  $pattern = [regex]::new('(?m)^' + [regex]::Escape($Key) + '=.*$')
  if ($pattern.Matches($Text).Count -ne 1) { throw "Missing or ambiguous Android preset field $Key" }
  return $pattern.Replace($Text, { param($match) $Key + '=' + $Value }, 1)
}

$referenceInfo = Get-ApkInfo $reference
if ($referenceInfo.Package -cne $packageName -or $referenceInfo.VersionCode -ge $VersionCode) {
  throw 'ReferenceApk must be an older Field QA build.'
}
$referenceSigner = Get-Signer $reference
[IO.Directory]::CreateDirectory($OutputDirectory) | Out-Null
$outDir = (Resolve-Path -LiteralPath $OutputDirectory).Path
$output = Join-Path $outDir "the-last-100-field-qa-v$VersionCode.apk"
$manifestPath = [IO.Path]::ChangeExtension($output, '.source.json')
if ((Test-Path -LiteralPath $output) -or (Test-Path -LiteralPath $manifestPath)) {
  throw 'This QA version already exists in the output directory.'
}

$known = @{}
$hashes = [ordered]@{}
foreach ($file in (Get-ProjectFiles $source | Sort-Object Relative)) {
  $known[$file.Relative] = $true
  if ($file.Relative -eq 'export_presets.cfg') { continue }
  $destination = Join-Path $stage $file.Relative
  $hash = (Get-FileHash -LiteralPath $file.Path).Hash
  if (!(Test-Path -LiteralPath $destination) -or (Get-FileHash -LiteralPath $destination).Hash -cne $hash) {
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination)) | Out-Null
    Copy-Item -LiteralPath $file.Path -Destination $destination -Force
    if ((Get-FileHash -LiteralPath $destination).Hash -cne $hash) { throw "Source changed while staging: $($file.Relative)" }
  }
  $hashes[$file.Relative] = $hash
}
foreach ($file in (Get-ProjectFiles $stage | Sort-Object Relative)) {
  if ($known.ContainsKey($file.Relative)) { continue }
  $original = $file.Relative -replace '\.(import|uid)$', ''
  if ($original -eq $file.Relative -or !$known.ContainsKey($original)) {
    throw "Unexpected source in the isolated stage: $($file.Relative)"
  }
  $hashes[$file.Relative] = (Get-FileHash -LiteralPath $file.Path).Hash
}

$presetPath = Join-Path $stage 'export_presets.cfg'
$preset = [IO.File]::ReadAllText((Join-Path $source 'export_presets.cfg'))
$preset = Set-PresetValue $preset 'version/code' $VersionCode
$preset = Set-PresetValue $preset 'version/name' ('"' + $VersionName + '"')
$preset = Set-PresetValue $preset 'package/unique_name' ('"' + $packageName + '"')
$preset = Set-PresetValue $preset 'package/name' '"The Last 100 Field QA"'
$preset = Set-PresetValue $preset 'package/signed' 'false'
if ($preset -notmatch '(?m)^exclude_filter="([^"]*)"') { throw 'Android export exclusions are required.' }
$preset = Set-PresetValue $preset 'exclude_filter' ('"' + $Matches[1] + ',tools/*"')
[IO.File]::WriteAllText($presetPath, $preset)
$hashes['export_presets.cfg'] = (Get-FileHash -LiteralPath $presetPath).Hash
$base = & git -c "safe.directory=$($repo.Replace('\','/'))" -C $repo rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Could not identify the checkout revision.' }

$scratch = Join-Path $outDir ('.field-qa-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($scratch) | Out-Null
$unsigned = Join-Path $scratch 'unsigned.apk'
$signed = Join-Path $scratch 'verified.apk'
$metadata = Join-Path $scratch 'verified.source.json'
$oldProfile = $env:APPDATA
try {
  $env:APPDATA = $profile
  & $godot --headless --path $stage --export-debug Android $unsigned | Out-Host
  if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $unsigned -PathType Leaf)) { throw 'Android export failed.' }
  & (Join-Path $sdkTools 'zipalign.exe') -c 4 $unsigned
  if ($LASTEXITCODE -ne 0) { throw 'Unsigned APK alignment failed.' }
  & (Join-Path $sdkTools 'apksigner.bat') sign --ks $key --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --v4-signing-enabled false --out $signed $unsigned
  if ($LASTEXITCODE -ne 0) { throw 'Field QA signing failed.' }
  $signer = Get-Signer $signed
  if ($signer -cne $referenceSigner) { throw 'Signer differs from the previous Field QA build.' }
  & (Join-Path $sdkTools 'zipalign.exe') -c 4 $signed
  if ($LASTEXITCODE -ne 0) { throw 'Signed APK alignment failed.' }
  $identity = Get-ApkInfo $signed
  if ($identity.Package -cne $packageName -or $identity.VersionCode -ne $VersionCode -or $identity.VersionName -cne $VersionName) {
    throw 'The APK identity does not match the requested Field QA version.'
  }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [IO.Compression.ZipFile]::OpenRead($signed)
  try {
    if ($archive.Entries.FullName -match '^assets/(build/|device-captures/|tools/|data/live/)') {
      throw 'The APK contains local QA or desktop-only files.'
    }
  } finally {
    $archive.Dispose()
  }
  foreach ($relative in $hashes.Keys) {
    if ((Get-FileHash -LiteralPath (Join-Path $stage $relative)).Hash -cne $hashes[$relative]) {
      throw "Staged source changed during export: $relative"
    }
  }
  $manifest = [ordered]@{
    package = $packageName; versionCode = $VersionCode; versionName = $VersionName
    apkSha256 = (Get-FileHash -LiteralPath $signed).Hash; apkBytes = (Get-Item -LiteralPath $signed).Length
    gitBase = $base; includesWorkingChanges = $true; signerSha256 = $signer
    godot = ((& $godot --version) -join ' ').Trim()
    androidTemplateSha256 = (Get-FileHash -LiteralPath (Join-Path $profile 'Godot\export_templates\4.7.1.stable\android_debug.apk')).Hash
    stagedSourceSha256 = $hashes
  }
  $manifest | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $metadata -Encoding UTF8
  [IO.File]::Move($signed, $output)
  try {
    [IO.File]::Move($metadata, $manifestPath)
  } catch {
    [IO.File]::Move($output, $signed)
    throw
  }
  Write-Output $output
  Write-Output $manifestPath
  Write-Output $manifest.apkSha256
} finally {
  $env:APPDATA = $oldProfile
  foreach ($file in @($unsigned, $signed, $metadata)) {
    if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file }
  }
  if ((Get-ChildItem -LiteralPath $scratch -Force | Measure-Object).Count -eq 0) {
    Remove-Item -LiteralPath $scratch
  }
}
