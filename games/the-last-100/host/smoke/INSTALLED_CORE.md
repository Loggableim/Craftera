# Offline host check against the local 0.2.3 kernel tarball

This focused check uses a fresh temporary Node-only stage and the current game source. It does not change the product, the older split or the source tarball; it neither installs into the product nor accesses the network. The verifier uses a fresh localhost sidecar and named checkpoint, proves stale-epoch rejection without mutation, restore, one repeated assignment with identical hash and bunker identity after restart. It is not the 119-command full replay or a Godot test.

Inputs: the current checkout's `games/the-last-100/{benchmark,content,host,minigames,presentation,rules,slice-a}` directories; the verifier `games/the-last-100/host/smoke/verify-installed-host.js`; and an existing `@craftera/simulation@0.2.3` tarball whose SHA-256 is `0c41cbe1133797d2525a8e8a39cbffe72132fcb06a5a15af811fc896f7712ccd`. Use Node 18+, PowerShell and Windows `tar.exe`. The temporary host copy redirects only relative simulation imports to the package's public subpaths; it does not rebuild or publish the package.

Run from the checkout root, changing `$tarball` to the existing verified file if needed:

```powershell
$ErrorActionPreference = 'Stop'
$tarball = Join-Path $env:TEMP 'last100-installed-core-2YiRtJ/craftera-simulation-0.2.3.tgz'
if ((Get-FileHash -LiteralPath $tarball -Algorithm SHA256).Hash -cne '0C41CBE1133797D2525A8E8A39CBFFE72132FCB06A5A15AF811FC896F7712CCD') { throw 'Unexpected kernel tarball hash.' }
$stage = Join-Path $env:TEMP ('last100-offline-host-' + [guid]::NewGuid().ToString('N'))
$game = Join-Path $stage 'game'
$package = Join-Path $stage 'node_modules/@craftera/simulation'
New-Item -ItemType Directory -Force -Path $game, $package | Out-Null
$folders = 'benchmark', 'content', 'host', 'minigames', 'presentation', 'rules', 'slice-a'
foreach ($folder in $folders) { Copy-Item -LiteralPath "games/the-last-100/$folder" -Destination (Join-Path $game $folder) -Recurse }
$pattern = "require\('(?:\.\./)+simulation/(kernel(?:/ids|/persistence)?|contract(?:\.js)?|harness)'\)"
foreach ($file in Get-ChildItem -LiteralPath $game -Filter '*.js' -File -Recurse) {
  $text = [IO.File]::ReadAllText($file.FullName)
  $rewritten = [regex]::Replace($text, $pattern, { param($m)
    $name = $m.Groups[1].Value
    if ($name -eq 'contract.js') { $name = 'contract' }
    if ($name -eq 'harness') { $name = 'harness/liveReport' }
    "require('@craftera/simulation/$name')"
  })
  if ($rewritten -cne $text) { [IO.File]::WriteAllText($file.FullName, $rewritten, [Text.UTF8Encoding]::new($false)) }
}
& tar.exe -xzf $tarball -C $package --strip-components=1
if ($LASTEXITCODE -ne 0) { throw 'Could not extract the verified tarball.' }
Copy-Item -LiteralPath 'games/the-last-100/host/smoke/verify-installed-host.js' -Destination (Join-Path $stage 'verify.js')
Write-Host "Isolated stage: $stage"
Write-Host "Current host SHA-256: $((Get-FileHash 'games/the-last-100/host/sidecar/session.js').Hash)"
Write-Host "Staged host SHA-256: $((Get-FileHash (Join-Path $game 'host/sidecar/session.js')).Hash)"
node (Join-Path $stage 'verify.js')
if ($LASTEXITCODE -ne 0) { throw 'Offline host check failed.' }
```

The result and checkpoint are written only under the printed temporary stage. `evidence.json` identifies the bunker, epochs and state hashes. The stage host hash differs because the kernel import path is deliberately translated. Preserve source, tarball and stage hashes when comparing runs; the isolated proof does not establish compatibility of a separately published or older game package.

## Replay an existing rendered tape with the checkout host

Run `node games/the-last-100/tools/replay-visible-sim10.js --replay-only <artifact-directory>` against a directory containing the original `initial.json` and `commands.json`. This opens a fresh localhost sidecar, checks every command's tick and canonical hash, and opens the resulting checkpoint again under a fresh session epoch. It writes the output and `replay-evidence.json` to a new temporary directory and prints the evidence as JSON. It uses the checkout's host and kernel without launching Godot. Use the separate installed-package proof below when testing the public package boundary.

## Existing 119-command tape replay

The focused check above is separate from the existing 119-command proof. The following **local artifact-specific** command reruns the previously adapted existing harness in its already prepared offline stage. It requires that stage and the original tape to remain at the paths below; it does not recreate them. The harness writes a new `replay-*` directory inside that stage and leaves the original tape unchanged. Its path adjustments and replacement of npm-lock assertions with the explicit tarball hash are described in the proof; it is not a new tape generator. Verify the input hashes before invoking it:

```powershell
$stage = Join-Path $env:TEMP 'last100-offline-host-de7f0f7732dc4d3a97c23896b46b7548'
$harness = Join-Path $stage 'replay-packed-023.cjs'
$tarball = Join-Path $env:TEMP 'last100-installed-core-2YiRtJ/craftera-simulation-0.2.3.tgz'
$tape = Join-Path $env:TEMP 'last100-visible-sim10-lS1Adv'
$expected = [ordered]@{
  $harness = '7D211B19943D0CA775DF785CA2B86F3DC759317E68659B74FB8FBB7895AAD127'
  $tarball = '0C41CBE1133797D2525A8E8A39CBFFE72132FCB06A5A15AF811FC896F7712CCD'
  (Join-Path $tape 'initial.json') = '245E803DC5D259A737EA78E31D63C6955F35C2297DB089BC0FC9ABA1F14C27F6'
  (Join-Path $tape 'commands.json') = '5ABDE5845694F5823EC6977F6D93E04060844F196704AF857436861CCF11B632'
  (Join-Path $tape 'run.json') = '3921D4124C1FDA881BC978F98CD7C0E81A1ABC5642D10186F52D2C074D8999AB'
}
foreach ($entry in $expected.GetEnumerator()) {
  if ((Get-FileHash -LiteralPath $entry.Key -Algorithm SHA256).Hash -cne $entry.Value) { throw "Input hash mismatch: $($entry.Key)" }
}
node $harness
if ($LASTEXITCODE -ne 0) { throw '119-command replay failed.' }
```

The completed proof at `replay-PT6ZNF/evidence.json` reports 119 commands, per-step tick/hash checks, two named restores and three stale-epoch rejections including restart. Its canonical **kernel state hash** is `c833e8632e3146e151f57e10bc4fbad8aa1b1c1db90c28e241f9253d32035028`. Its replay output **checkpoint file SHA-256** is `3921d4124c1fda881bc978f98cd7c0e81a1abc5642d10186f52d2c074d8999ab`, byte-identical to the input `run.json`; the separate completed **evidence JSON file SHA-256** is `e0f6c05da54357eac7a894778e5f4da4526863b0b8fe5c1003c62f77c8923ec6`. These identify different things and must not be interchanged; a new evidence JSON contains new epochs and paths and need not have the same file hash.

Two local tarballs are both labelled `0.2.3` but have different bytes. This replay used `0c41cbe1133797d2525a8e8a39cbffe72132fcb06a5a15af811fc896f7712ccd`. The older packed-tape consumer's archive is `f9279ce11c28b74280f349825cfd2a6c8cc3c395ca1a0ebab211d3d7a40db648` and its original harness checks that other hash. The two archives contain the same 33 regular files. Only package/README.md differs: the newer archive adds an independent game example. All JavaScript and package.json bytes are equal. Keep the exact archive SHA-256 for each evidence path. This is local evidence, not proof of a published package.
## Earned growth and benchmark against the installed package

On 2026-12-04 the current [growth route](../../tools/replay-growth-to-100.js) was rerun from seed 975 with the installed `@craftera/simulation@0.2.3` in `%TEMP%/last100-offline-host-de7f0f7732dc4d3a97c23896b46b7548`. The receipt verifier first matched all 33 installed files to the pinned tarball above. For the growth run, a process-local loader redirected the checkout game's relative simulation imports to the installed public `contract`, `kernel` and `kernel/ids` exports. The existing route returned its earned checkpoint in memory for comparison. No checkout kernel was loaded, and the original checkpoint and worker record stayed byte-identical.

The route executed 148 host commands and 136 evaluated minigame inputs. All 100 residents were alive at tick 792. The earned kernel save matched the full canonical save in `%TEMP%/last100-earned-benchmark-current-ehokLX/earned.json`, file SHA-256 `df45887a6fbcaf4f7081d7e827cf3789b43d31ac5fb5695e38279b3d6b5d1967`. Its canonical state hash was `f2effa81f7c4cad8f0d646f1742a98f061722383cc1ad0fdbe36e79bd9751066`.

The benchmark evaluator then ran against that earned copy using the same installed kernel. Its entire V2 result matched the existing worker result, including 96 survival ticks and final hash `7381f6dc50322634ed77d6a05861dda6482189cd7cc78845e59602fc6708464f`. The reference ledger file SHA-256 was `ded76e63c1845522ac7423d6089d8436e92f66e9877e027d47b0c433329e3290`. The growth route source SHA-256 was `5e1a3838b38771894ff3f0bf1ff2c498e58bb25b534493d5341f3fe273d03886`; the sidecar session source SHA-256 was `79f2df8f7a35dee4eefe7d64877eb0bb26cbd2ff4849a9fb833e0ee7320141b8`. This run proves installed-kernel behavior through the executable game rules and benchmark evaluator. Asynchronous worker, queue persistence and ranking are covered by the separate original worker evidence.

## Existing legacy checkpoint evidence

A historical anonymous version-1 sidecar checkpoint from `%TEMP%/last100-checkpoint-qa-D6aZqR/checkpoint.json` had no `bunkerId` (SHA-256 `7e0b950d848bddd73eb1185ec1fa506448971252876348b3108071f170226d05`). Its existing named `morning` slot also had no ID (SHA-256 `8fb21c2e907203119c33a54965b193d72eba3fa91dc203ec43397fcdcead7680`). Both source files were unchanged by the isolated probes.

In `%TEMP%/last100-legacy-artifact-iP2M6T`, the current game host loaded an isolated copy, bound a legacy family ID, advanced tick 42 to 43, restored and repeated the advance with the same kernel hash `0f07970899ba5ff95f094634ec692f4b91a6bddfa75ac56b162c84c74888fd2e`. Reopening retained that hash and family ID. The resulting autosave is version 1 with a valid state digest, that family ID in `state.bunkerId`, and checkpoint-file SHA-256 `d0b30e728a8e739a36669c35dc988efa6ed0ca7cf5f35b8cf0abf705a39ffd70`. Its ID and kernel hash match the saved evidence. Separate copies can receive different IDs because the original had none.

A second isolated copy at `%TEMP%/last100-legacy-slot-VcY5Km` preserved the original `morning` slot byte for byte while restoring it and repeating a following advance. The current autosave carries the family ID, while the named legacy slot still has no ID and keeps its original SHA-256. These artifacts are local compatibility evidence, not a general guarantee for every old save. The host implementation writes an autosave to a new temporary file, flushes it and renames it over the target; this is a source-code observation, not a simulated crash or power-loss durability test.

## Offline receipt consumer against the existing 0.2.3 install

This focused, read-only check needs the existing installed stage and an existing completed worker job/ledger. It does not create a stage, start a worker, write the evidence, or use the network. The script verifies tarball SHA-256 `0c41cbe1133797d2525a8e8a39cbffe72132fcb06a5a15af811fc896f7712ccd`, compares every archived regular file with the installed package, and checks that staged game dependencies match the current checkout after the documented import rewrite. It loads the current `benchmark/receipt.js` as a virtual CommonJS module using Node `Module._compile` in the installed consumer's resolution context; only the existing relative kernel import is rewritten. The resolved public `@craftera/simulation/kernel` must expose `canonicalJson` and `loadKernel`.

From the checkout root, with the original local artifacts still available:

```powershell
$stage = Join-Path $env:TEMP 'last100-offline-host-de7f0f7732dc4d3a97c23896b46b7548'
$tarball = Join-Path $env:TEMP 'last100-installed-core-2YiRtJ/craftera-simulation-0.2.3.tgz'
$queue = Join-Path $env:TEMP 'last100-benchmark-reopen-wtqk2F/run.json.benchmark'
node games/the-last-100/host/smoke/verify-installed-receipt.js $stage $tarball $queue 'cfd7c16d-d262-41f3-9bf6-6419e8f4bde4'
if ($LASTEXITCODE -ne 0) { throw 'Installed receipt consumer check failed.' }
```

The local worker fixture is an existing earned 100-resident run: version `last100-survival-v2`, 96 survival ticks, checkpoint hash `f2effa81f7c4cad8f0d646f1742a98f061722383cc1ad0fdbe36e79bd9751066`, final hash `7381f6dc50322634ed77d6a05861dda6482189cd7cc78845e59602fc6708464f`. Its job and ledger remain byte-identical. The probe creates ephemeral in-memory test credentials, checks successful signing/verification and rejection of a wrong key and altered signature, and prints the source and rewritten receipt hashes. It verifies the virtual consumer against the existing installed package, not a new game package or a production signature. The command is artifact-specific and requires those paths; use a different explicit queue and bunker ID only when independently verified.
