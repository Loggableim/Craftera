#Requires -Version 5.1
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$StageProject,
  [Parameter(Mandatory)][string]$EditorProfile,
  [Parameter(Mandatory)][string]$GodotBin,
  [Parameter(Mandatory)][string]$OutputDirectory,
  [string]$Template = (Join-Path $env:USERPROFILE 'craftera-tools/godot/templates_extract/templates/windows_release_x86_64.exe'),
  [switch]$Export
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$stage = (Resolve-Path -LiteralPath $StageProject).Path
$profile = (Resolve-Path -LiteralPath $EditorProfile).Path
$godot = (Resolve-Path -LiteralPath $GodotBin).Path
$template = (Resolve-Path -LiteralPath $Template).Path
$out = (Resolve-Path -LiteralPath $OutputDirectory).Path
$sep = [IO.Path]::DirectorySeparatorChar
foreach ($path in @($stage, $profile, $out)) {
  if ($path -ieq $repo -or $path.StartsWith($repo + $sep, [StringComparison]::OrdinalIgnoreCase) -or $repo.StartsWith($path + $sep, [StringComparison]::OrdinalIgnoreCase)) { throw 'Stage, profile and output must be outside the checkout.' }
}
if (!(Test-Path (Join-Path $stage 'project.godot') -PathType Leaf) -or !(Test-Path (Join-Path $stage '.godot/imported') -PathType Container)) { throw 'Stage must be an already imported Godot project.' }
$expected = '76269A403BB832599EDEEE4432A5B7A7E88C018EB5C9C798DFD8289359B0EC07'
if ((Get-FileHash -LiteralPath $template -Algorithm SHA256).Hash -cne $expected) { throw 'Unexpected Godot 4.7.1 Windows release template hash.' }
$version = (& $godot --version | Select-Object -First 1)
if ($version -notmatch '^4\.7\.1\.stable') { throw 'Godot 4.7.1 stable is required.' }
$presetPath = Join-Path $stage 'export_presets.cfg'
$original = [IO.File]::ReadAllBytes($presetPath)
$preset = [Text.Encoding]::UTF8.GetString($original)
if ($preset -match '(?m)^\[preset\.1(?:\.options)?\]' -or $preset -match 'name="Windows Local Release"') { throw 'Preset 1 or Windows Local Release already exists in stage.' }
$exe = Join-Path $out 'TheLast100.exe'
$pck = Join-Path $out 'TheLast100.pck'
if ((Test-Path -LiteralPath $exe) -or (Test-Path -LiteralPath $pck)) { throw 'Output already exists; choose an empty output directory.' }
# Diagnostic only: this does not change the existing export threshold. Volumes
# are identified from opened directory handles, including mount points/subst.
if (-not ('Last100DiskDiagnostic' -as [type])) {
  Add-Type -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Win32.SafeHandles;
public static class Last100DiskDiagnostic {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern uint GetFinalPathNameByHandle(SafeFileHandle file, StringBuilder path, uint length, uint flags);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern bool GetDiskFreeSpaceEx(string path, out ulong available, out ulong total, out ulong free);
  public static string VolumeId(string directory) {
    using (var h = CreateFile(directory, 0, 7, IntPtr.Zero, 3, 0x02000000, IntPtr.Zero)) {
      if (h.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
      var b = new StringBuilder(32768);
      uint n = GetFinalPathNameByHandle(h, b, (uint)b.Capacity, 1);
      if (n == 0 || n >= b.Capacity) throw new Win32Exception(Marshal.GetLastWin32Error());
      string value = b.ToString();
      int end = value.IndexOf('}');
      if (!value.StartsWith(@"\\?\Volume{", StringComparison.OrdinalIgnoreCase) || end < 0)
        throw new InvalidOperationException("Not a local volume GUID path: " + value);
      return value.Substring(0, end + 1).ToUpperInvariant();
    }
  }
  public static ulong Available(string directory) {
    ulong available, total, free;
    if (!GetDiskFreeSpaceEx(directory, out available, out total, out free))
      throw new Win32Exception(Marshal.GetLastWin32Error());
    return available;
  }
}
"@
}
$diagnosticPaths = [ordered]@{
  Stage = $stage
  Output = $out
  EditorProfile = $profile
  Temp = [IO.Path]::GetTempPath()
  LocalAppData = $env:LOCALAPPDATA
}
$groups = [ordered]@{}
foreach ($entry in $diagnosticPaths.GetEnumerator()) {
  try {
    if ([string]::IsNullOrWhiteSpace($entry.Value)) { throw 'Path is empty' }
    $resolved = (Resolve-Path -LiteralPath $entry.Value -ErrorAction Stop).Path
    $volume = [Last100DiskDiagnostic]::VolumeId($resolved)
    $available = [Last100DiskDiagnostic]::Available($resolved)
    Write-Host ("Space path: {0}={1}; volume={2}; available={3} bytes" -f $entry.Key, $resolved, $volume, $available)
    if (!$groups.Contains($volume)) { $groups[$volume] = @() }
    $groups[$volume] += $entry.Key
  } catch {
    Write-Warning ("Space path unresolved: {0}; {1}. Do not assume its capacity or volume." -f $entry.Key, $_.Exception.Message)
  }
}
foreach ($group in $groups.GetEnumerator()) {
  Write-Host ("Shared space: {0}: {1}" -f $group.Key, ($group.Value -join ', '))
}
try {
  $files = @(Get-ChildItem -LiteralPath $stage -File -Recurse -Force -ErrorAction Stop)
  $stageBytes = [long](($files | Measure-Object -Property Length -Sum).Sum)
  $importRoot = Join-Path $stage '.godot/imported'
  $importFiles = @(Get-ChildItem -LiteralPath $importRoot -File -Recurse -Force -ErrorAction Stop)
  $importBytes = [long](($importFiles | Measure-Object -Property Length -Sum).Sum)
  Write-Host ("Existing stage: {0} files, {1} logical bytes; included imported cache: {2} files, {3} logical bytes" -f $files.Count, $stageBytes, $importFiles.Count, $importBytes)
} catch {
  Write-Warning ("Stage size incomplete: {0}" -f $_.Exception.Message)
}
Write-Host ("Known output inputs: template={0} bytes; existing preset={1} bytes; separate EXE and PCK are requested." -f (Get-Item -LiteralPath $template).Length, $original.Length)
Write-Host 'Budget unknown: PCK size, export overhead, rewritten imports, profile/TEMP/LOCALAPPDATA growth and concurrent use. Existing stage bytes are already allocated; do not add them again as future output.'
Write-Host 'Diagnostic only: no capacity sufficiency claim. The existing 1 GiB output-drive export gate is unchanged and does not cover other volumes.'
Write-Host "Input preflight: $version; verified Windows template; isolated stage $stage"
if (!$Export) { Write-Host 'No export requested.'; return }
$drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($out))
if ($drive.AvailableFreeSpace -lt 1GB) { throw 'At least 1 GiB free is required on the output drive.' }
$audit = Join-Path $PSScriptRoot 'audit-android-assets.py'
$sourceProject = Join-Path $PSScriptRoot '../godot'
$holds = & python -B $audit --print-exclusions
if ($LASTEXITCODE -ne 0 -or !$holds) { throw 'Could not load the asset holds.' }
$exclusions = (@('build/*', 'device-captures/*', 'data/live/*', 'tools/*') + ($holds -split ',')) -join ','
$templateValue = $template.Replace('\', '/').Replace('"', '\"')
$extra = @"

[preset.1]
name="Windows Local Release"
platform="Windows Desktop"
runnable=false
export_filter="all_resources"
include_filter="*.json, data/*.json"
exclude_filter="$exclusions"
export_path=""
script_export_mode=2

[preset.1.options]
custom_template/release="$templateValue"
binary_format/embed_pck=false
binary_format/architecture="x86_64"
debug/export_console_wrapper=0
"@
$modified = [Text.UTF8Encoding]::new($false).GetBytes($preset + $extra)
$temp = "$presetPath.codex-$([guid]::NewGuid().ToString('N'))"
$scratch = Join-Path $out ('.windows-review-' + [guid]::NewGuid().ToString('N'))
[IO.Directory]::CreateDirectory($scratch) | Out-Null
$candidateExe = Join-Path $scratch 'TheLast100.exe'
$candidatePck = Join-Path $scratch 'TheLast100.pck'
$oldProfile = $env:APPDATA
try {
  [IO.File]::WriteAllBytes($temp, $modified)
  if ([Convert]::ToBase64String([IO.File]::ReadAllBytes($presetPath)) -cne [Convert]::ToBase64String($original)) { throw 'Stage preset changed during preflight.' }
  Move-Item -LiteralPath $temp -Destination $presetPath -Force
  $env:APPDATA = $profile
  $arguments = @('--headless', '--path', ('"' + $stage + '"'), '--export-release', '"Windows Local Release"', ('"' + $candidateExe + '"'))
  $process = Start-Process -FilePath $godot -ArgumentList $arguments -NoNewWindow -Wait -PassThru
  if ($process.ExitCode -ne 0 -or !(Test-Path -LiteralPath $candidateExe -PathType Leaf) -or !(Test-Path -LiteralPath $candidatePck -PathType Leaf)) { throw "Windows export failed or produced no separate PCK. Scratch: $scratch" }
  & python -B $audit $candidatePck --project $stage --reference-project $sourceProject
  if ($LASTEXITCODE -ne 0) { throw "Windows PCK failed the asset hold. Scratch: $scratch" }
  [IO.File]::Move($candidatePck, $pck)
  try { [IO.File]::Move($candidateExe, $exe) }
  catch { [IO.File]::Move($pck, $candidatePck); throw }
  [IO.Directory]::Delete($scratch)
  Write-Host "Exported $exe and $pck. Run the separate documented smoke before use."
} finally {
  $env:APPDATA = $oldProfile
  if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
  if (Test-Path -LiteralPath $presetPath) {
    $current = [IO.File]::ReadAllBytes($presetPath)
    if ([Convert]::ToBase64String($current) -ceq [Convert]::ToBase64String($modified)) {
      [IO.File]::WriteAllBytes($temp, $original)
      Move-Item -LiteralPath $temp -Destination $presetPath -Force
    } else { Write-Warning 'Stage preset changed concurrently; it was not overwritten. Restore it manually.' }
  }
}
