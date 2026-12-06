# Windows package QA entry

This is a test-only scene excluded by the Windows exporter `tools/*` filter. It connects only to the explicitly supplied `LAST100_SIDECAR_URL`, requires a fresh persistent host with zero commands, performs exactly one `assign-job` and rejects missing identity, epoch, confirmation, hash change or resulting job. It exits after confirmation or a bounded timeout. It is not a production main scene and is not included in the product payload.

From the repository root, exercise it against the real host in an isolated temporary checkpoint and APPDATA, without an export:

```powershell
node games/the-last-100/tools/run-windows-package-qa.js --godot "$env:USERPROFILE/craftera-tools/godot/Godot_v4.7.1-stable_win64_console.exe"
```

The runner checks the actual host independently, including exactly one command, identity, epoch, before/after hashes and resulting job. It prints the temporary output directory and proof. This source-project run is not proof of a packaged executable.

For a separately authorized QA package, copy this scene and script into an isolated project's `res://tools/windows_package_qa/`, set only that isolated project's main scene to this scene, and use a QA-only preset that includes these files. The normal Windows preset excludes `tools/*`, so do not claim the standard product PCK contains the probe. Record source/import/template and QA-PCK hashes, keep the normal product main scene unchanged, and do not distribute the QA PCK as the product. Once built, `node games/the-last-100/tools/run-windows-package-qa.js --exe C:/absolute/path/TheLast100.exe` requires the matching same-named PCK and validates the package entry marker and independent host state. The success JSON names the EXE and PCK and records their SHA-256 digests, checked before and after the run. The QA PCK is a separate artifact and does not prove that the unmodified product PCK can perform a host action.

## Reproduce the minimal QA package on Windows

Run from the repository root in PowerShell with Node.js, Godot 4.7.1 and the verified local Windows release template already installed. This creates a fresh, separate temporary project containing only the QA scene, QA script and host client. It imports that small project, creates a separate PCK, hardlinks the release EXE, prints the input and artifact hashes, and runs the QA runner against its own localhost host and checkpoint. It does not import or alter the game project. The hardlink requires the temporary directory and template to be on the same NTFS volume. Preserve the printed hashes and temporary path as evidence. Reserve enough space for Godot profile/cache growth; this is not the standard Windows export helper or its capacity check.

```powershell
$ErrorActionPreference = 'Stop'
$godot = Join-Path $env:USERPROFILE 'craftera-tools/godot/Godot_v4.7.1-stable_win64_console.exe'
$template = Join-Path $env:USERPROFILE 'craftera-tools/godot/templates_extract/templates/windows_release_x86_64.exe'
if ((Get-FileHash -LiteralPath $template -Algorithm SHA256).Hash -cne '76269A403BB832599EDEEE4432A5B7A7E88C018EB5C9C798DFD8289359B0EC07') { throw 'Unexpected release template.' }
$qaRoot = Join-Path $env:TEMP ('last100-windows-qa-repro-' + [guid]::NewGuid().ToString('N'))
$project = Join-Path $qaRoot 'project'
$out = Join-Path $qaRoot 'out'
$profile = Join-Path $qaRoot 'profile'
New-Item -ItemType Directory -Force -Path (Join-Path $project 'tools/windows_package_qa'), (Join-Path $project 'scripts'), $out, $profile | Out-Null
$inputs = @(
  @('games/the-last-100/godot/tools/windows_package_qa/qa_entry.gd', 'tools/windows_package_qa/qa_entry.gd'),
  @('games/the-last-100/godot/tools/windows_package_qa/qa_entry.tscn', 'tools/windows_package_qa/qa_entry.tscn'),
  @('games/the-last-100/godot/scripts/host_sidecar_client.gd', 'scripts/host_sidecar_client.gd')
)
foreach ($pair in $inputs) { Copy-Item -LiteralPath $pair[0] -Destination (Join-Path $project $pair[1]) }
# Stabilize the QA scene's serialized node ID in the isolated stage only.
$scenePath = Join-Path $project 'tools/windows_package_qa/qa_entry.tscn'
$sceneText = [IO.File]::ReadAllText($scenePath)
$nodeHeader = '[node name="WindowsPackageQa" type="Node"]'
if (!$sceneText.Contains($nodeHeader)) { throw 'QA node header changed.' }
$sceneText = $sceneText.Replace($nodeHeader, '[node name="WindowsPackageQa" type="Node" unique_id=172901234]')
[IO.File]::WriteAllText($scenePath, $sceneText, [Text.UTF8Encoding]::new($false))
$config = "config_version=5`n[application]`nconfig/name=`"The Last 100 Windows QA`"`nrun/main_scene=`"res://tools/windows_package_qa/qa_entry.tscn`"`nconfig/features=PackedStringArray(`"4.7`", `"GL Compatibility`")`n[rendering]`nrenderer/rendering_method=`"gl_compatibility`"`n"
$preset = "[preset.0]`nname=`"Windows QA`"`nplatform=`"Windows Desktop`"`nrunnable=true`nexport_filter=`"all_resources`"`ninclude_filter=`"`"`nexclude_filter=`"`"`nexport_path=`"`"`nscript_export_mode=2`n[preset.0.options]`ncustom_template/release=`"$($template.Replace('\','/'))`"`nbinary_format/embed_pck=false`nbinary_format/architecture=`"x86_64`"`n"
[IO.File]::WriteAllText((Join-Path $project 'project.godot'), $config, [Text.UTF8Encoding]::new($false))
[IO.File]::WriteAllText((Join-Path $project 'export_presets.cfg'), $preset, [Text.UTF8Encoding]::new($false))
New-Item -ItemType HardLink -Path (Join-Path $out 'TheLast100.exe') -Target $template | Out-Null
$oldAppData = $env:APPDATA
try {
  $env:APPDATA = $profile
  $import = Start-Process -FilePath $godot -ArgumentList @('--headless', '--editor', '--path', ('"' + $project + '"'), '--import') -NoNewWindow -Wait -PassThru -RedirectStandardOutput (Join-Path $qaRoot 'import.log') -RedirectStandardError (Join-Path $qaRoot 'import.err')
  if ($import.ExitCode -ne 0) { throw 'QA import failed; inspect import.log and import.err.' }
  $pack = Start-Process -FilePath $godot -ArgumentList @('--headless', '--path', ('"' + $project + '"'), '--export-pack', '"Windows QA"', ('"' + (Join-Path $out 'TheLast100.pck') + '"')) -NoNewWindow -Wait -PassThru -RedirectStandardOutput (Join-Path $qaRoot 'pack.log') -RedirectStandardError (Join-Path $qaRoot 'pack.err')
  if ($pack.ExitCode -ne 0 -or !(Test-Path -LiteralPath (Join-Path $out 'TheLast100.pck') -PathType Leaf)) { throw 'QA pack failed; inspect pack.log and pack.err.' }
} finally { $env:APPDATA = $oldAppData }
foreach ($pair in $inputs) {
  $sourceHash = (Get-FileHash -LiteralPath $pair[0] -Algorithm SHA256).Hash
  $stageHash = (Get-FileHash -LiteralPath (Join-Path $project $pair[1]) -Algorithm SHA256).Hash
  if ($pair[0] -notlike '*qa_entry.tscn' -and $sourceHash -cne $stageHash) { throw "Stage input changed: $($pair[0])" }
  if ($pair[0] -like '*qa_entry.tscn') { Write-Host ("QA SCENE STAGE {0} (intentional stable node ID)" -f $stageHash) }
  Write-Host ("SOURCE {0} {1}" -f $sourceHash, $pair[0])
}
Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $project 'project.godot'), (Join-Path $project 'export_presets.cfg'), (Join-Path $out 'TheLast100.exe'), (Join-Path $out 'TheLast100.pck') | ForEach-Object { Write-Host ("ARTIFACT {0} {1}" -f $_.Hash, $_.Path) }
Write-Host "QA artifacts: $qaRoot"
node games/the-last-100/tools/run-windows-package-qa.js --exe (Join-Path $out 'TheLast100.exe')
if ($LASTEXITCODE -ne 0) { throw 'QA host mutation smoke failed.' }
```

The isolated QA scene is intentionally rewritten with a fixed node ID; its stage hash differs from the original scene. This produces a minimal QA PCK with a QA main scene. It does not validate the product PCK, product UI, distribution contents or signing. `--exe` remains headless and the runner uses a separate fresh checkpoint.
