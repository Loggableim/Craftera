# THE LAST 100 — Release readiness

Status date: 2026-12-04. Internal QA builds are available. Store release requires the open gates below.

## Current acceptance status

| Area | Evidence | Still to verify |
| --- | --- | --- |
| Android offline | Redmi Field QA installed through the phone's package installer. A fresh run confirmed crew selection, air and water shifts, earned workshop construction, extinguisher crafting, fire response, defense and reload. The Redmi update to Field QA v16 retained the Day 17 save. The installed v16 verified the bilingual story return to the menu, the crew-help clarification, and an unfinished Pipe Patch without a supply change. In the same run, eight correct Power Balance inputs yielded two fuel. The generator spent one fuel to raise power from 1 to 25, and all three supply shifts ran on Day 20. The Day 20 save survived an app restart. Earlier Redmi runs covered offline radio, the paid third floor, defense and staffed hydroponics. Godot tests cover failed-save recovery. | Repeat the full current run on Nothing. Verify hearing, balance, late-game flow and Round 3 visual quality. The new station illustrations, low-power guidance and toast placement still need an updated device build. |
| Desktop authority | An isolated rendered Godot run with a real sidecar covered crew, work, teaching, construction, generator repair, radio, trade, arrivals, save/restore and defense. All 119 commands reproduced the recorded tick and hash. A separate rendered continuation proved the daily supply outcome from a copy of the final checkpoint, including 800 × 450 captures. | Manual desktop playtest, release-build reproduction, and review of the remaining art and interface gaps. |
| Growth and survival | A seed-975 command and minigame replay reached 100 living residents at tick 792. A worker evaluated its frozen checkpoint at 96 survival ticks. Repeated submission and restart preserved the result and local rank. | Human playthrough to 100, roster management and longer-term balance. |
| Platform and distribution | A local standalone game checkout uses a pinned Craftera kernel package. Debug APK signature and hashes are recorded. | Release signature, rights and store materials, macOS/Xcode build and iOS device evidence. |

The [execution goal and current evidence](../../docs/THE_LAST_100_EXECUTION_GOAL.md) retain the device, build-hash, and scenario details.

## Android rights-audit QA candidate v7

Package `com.craftera.thelast100.assetaudit`, versionCode 7, ARM64, minimum SDK 24 and target SDK 36. APK SHA-256 `3e387aeeee0e2b108da00620b4f32bd408dac6deaf2da75de2d690af40eaa830`. QA certificate SHA-256 `b1f636d4fe3fc7cf29ed051a98f45fbf282b83c41345f909dc0c8a86a87b15db`. APK signature v2/v3, the optional Vulkan manifest, 16 KiB ELF and ZIP checks, and the asset hold passed. The hold checks both the compact stage and the full source inventory so that staged imports of omitted review assets can be identified.

Two exports from the same isolated imported stage recorded the same 3,122 build inputs and identical bytes for all 1,815 raw APK entries. The raw archive hashes differ. Timestamp normalization and QA signing reproduced the complete 68,206,700-byte signed APK. The manifest, signing receipt and `v7-reproduction-proof.json` are in `%TEMP%/last100-android-qa-v7-0k5ysks0`.

Windows Godot headless ran against 1,693 byte-checked resources from the exact signed APK. Fresh founding, earned workshop and extinguisher, cold Continue, quiet radio delivery, pump fire, defense, imported crew walk frames, and the headless mobile crew geometry and input checks passed. The cold process reported shutdown resource warnings. See `packed-v7-proof.json` and `packed-mobile-touch.log`. The [v7 device checklist](godot/DEVICE_TEST.md#v7-candidate-for-physical-testing) covers installation and physical acceptance.

## Android rights-audit QA candidate v6

Package `com.craftera.thelast100.assetaudit`, versionCode 6, ARM64, minimum SDK 24, target SDK 36. APK SHA-256 `12a7a65775d388e2ef98a701a59fd0c00c3df762ca54806a1ebe38d587bd448e`. The QA package is debuggable, uses the QA certificate and disables Android backup. The asset hold and 16 KiB native-alignment checks passed.

The regular export recorded 3,115 staged input hashes. After restoring 1,286 hash-identical import cache files, a second Godot export used the same inputs and reproduced all 1,815 APK payloads. The unsigned archives differed only in ZIP timestamp fields. After optional Vulkan repair and ZIP timestamp normalization, the two signing inputs had the same SHA-256. Android SDK `apksig` reproduced the signed v6 SHA-256 and exact size in memory. The original signed APK, second raw APK, both build-input manifests and `v6-reproduced-e669941f.proof.json` are under `%TEMP%/last100-device-qa-v5-8lxzro9t`. This reproduces the frozen QA build. The current source and the release-signing pipeline are separate build targets.

A two-process Godot probe used 1,693 byte-checked resources from the exact signed APK. It completed the offline survival route through the pump fire and defense, including cold Continue. See `packed-v6-survival-proof.json`. This is Windows headless evidence with Android feature flags. The older physical tests in this document apply to their own installed packages.

The current [Android source route](godot/tools/test_android_fresh_survival_route.gd) also completes a day-4 quiet radio trade, receives food once on day 5 and shows the saved receipt again after the fire and defense. The two Windows headless source processes exited successfully with shutdown resource warnings. Their logs are in `%TEMP%/last100-radio-survival-38623b60d0b045dc8546cc28693f8d11`.

## Desktop SIM-10 evidence

Godot 4.7.1 rendered the source project with OpenGL on an isolated Windows desktop. The QA script used game controls through Godot button signals. The host command tape and confirmed screenshots are in `%TEMP%/last100-visible-sim10-HTQAz9`. After work and teaching restores, the same choices reproduced the saved reference hashes. The 119-command tape ended at tick 144 with canonical hash `31d7578c4d5dabf8360462d3386f8afd62978a15f3a56814c8179864af5967fe`. Both `run.json` and `replay/run.json` have SHA-256 `13427e8d8cc45793d1093ffcff4568ba9258a69fb1f693c97374ea8592163a2f`. The `defense-confirmed.json` receipt binds the defense image to command 27, wave w1 and tick 56. Confirmed arrival and trade images are in the same directory.

The separate continuation at `%TEMP%/last100-render-supplies-5conwO/supplies` enabled shifts and advanced from tick 144 to 168. At the day boundary the host confirmed 12 water and 12 food produced, 11 consumed of each, and 4 power spent. Its `supplies-confirmed.json` binds the snapshots to three real 800 × 450 captures: the HUD at tick 167, the HUD at tick 168, and the confirmed daily supplies dialog. The original tick-144 checkpoint remained byte-identical. The [QA runner](tools/replay-visible-sim10.js) supports `--replay-only` for the main tape and `--supplies-only` for this continuation. A manual playtest remains open.

## Android Field QA export

Use `tools/export-field-qa.ps1` from the game directory with an isolated Godot 4.7.1 project that already has an import cache. Pass the test keystore used for the previous Field QA APK. The old APK establishes the signing certificate and version from which the test app can update.

```powershell
./tools/export-field-qa.ps1 -StageProject $stage -EditorProfile $profile `
  -GodotBin $godot -BuildTools $androidBuildTools -DebugKeystore $fieldQaKeystore `
  -ReferenceApk $previousFieldQaApk -VersionCode 7 -VersionName '0.1.0-bunker-qa'
```

The script synchronizes the staged project from the checkout. It writes the verified, versioned APK and its source manifest to `godot/build/android/` by default. The manifest records the base revision, staged file hashes, Godot version, Android template, APK hash and signing certificate. APK hashes identify the binaries used for device evidence. Repeated export has no byte-for-byte guarantee. On Redmi, copy the APK to Downloads and open it through the device's package installer.

### First Windows import

With Godot 4.7.1, the isolated game project imported from an empty project cache using a local editor override. In the isolated staging directory, create `override.cfg` with these settings. If the file exists, add this setting to its existing `[editor]` section.

```ini
[editor]
import/use_multiple_threads=false
```

```powershell
& $godot --headless --path $stage --import
& $godot --headless --path $stage --script res://tools/test_voice_story.gd
```

The import and story probe passed on Windows. The main menu also booted after import. Godot reported four objects and two resources at shutdown. The earlier native crash with the default importer has no confirmed cause.

## Runde 3 · Qualitätsvergleich

| Referenz | Was damit im Spiel geprüft wird |
| --- | --- |
| [Fallout Shelter von Bethesda](https://fallout.bethesda.net/en/games/fallout-shelter) und [Bethesdas Beschreibung der mobilen Fassung](https://apps.apple.com/us/app/fallout-shelter/id991153141) | Crew, Raum und Aufgabe sind sichtbar verbunden. Eine Zuweisung hat eine verständliche Folge im Bunker. Die erste Runde führt von der Crew über versorgte Räume zu einer eigenen Ausbauentscheidung. |
| [Two Point Hospital von Two Point Studios](https://www.youtube.com/watch?v=FynT_JxBozA) und [SEGAs Einstieg](https://support.sega.com/hc/en-us/articles/360000328457-Getting-Started) | Die erste sinnvolle Handlung ist leicht zu finden. Vor dem Bestätigen sind Bedarf und Preis sichtbar. Die Benutzeroberfläche führt beim Bauen und Einstellen und lässt den Schauplatz lesbar. |
| [Oxygen Not Included von Klei](https://store.steampowered.com/app/457140/Oxygen_Not_Included/) | Luft, Wasser und Energie erklären Ursache, verfügbare Gegenmaßnahme und die beobachtete Folge. Komplexe Versorgung bleibt in der Spielwelt nachvollziehbar. |

Runde 3 setzt voraus, dass alle gespeicherten Runde-2-Kommentare überprüft sind und die überarbeiteten Abläufe im Spiel überzeugend wirken. Prüfpunkte sind Lesbarkeit und Kontrast, erreichbare primäre Aktionen und Rückwege, nachvollziehbare Zustandsänderungen, eine zusammenhängende erste Spielrunde und konsistente Art-Direction. Die Prüfung umfasst kleine gerenderte Ansichten und echte Handbedienung auf den Testgeräten. Sind diese Abläufe im direkten Vergleich noch merklich schwächer, bleibt die Runde geschlossen. Neue Screenshots dokumentieren die geprüfte Fassung.

## Original Slice A demo scope · 2026-12-02

| In | Out |
| --- | --- |
| Main menu → Intro (The Sealing) → Crew → Bunker cutaway | Full economy / trade / refugees |
| HUD chips from embedded/file host snapshot (phone) or desktop sidecar | Live kernel on Android |
| Pause / 1x / Advance (sidecar or presentation clock) | Paid 2x/5x (SIM-13) |
| Scavenge / Pipe Patch / Power Balance demos | Kernel-applied mini-game rewards |
| Attack interstitial + Victory / Game over stubs | Playable tower defense |
| Modular textured rooms + lighting | Final art pass / DCC meshes |

Version string: Godot `config/version` = `0.1.0-slice-a`.

## How to run

### Desktop (authoritative tick)

```powershell
# Terminal 1 — repo root
node scripts/last100-sidecar.js

# Terminal 2
& "$env:USERPROFILE\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe" --path games/the-last-100/godot
```

Flow: **Intro** (optional) → **Next — Crew** → **Accept crew (sidecar)** → **Next — Bunker** → **Advance** / mini-games.

Smoke: `npm run last100:smoke-bridge`

### Android (Nothing Phone verified)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File games/the-last-100/tools/android-deploy.ps1 -DeviceSerial 00166157Q000249
```

Package: `com.craftera.thelast100`. Phone uses embedded host JSON + presentation clock (no Node sidecar). Product stance for Slice A marketing: **scoped offline demo** — see `godot/docs/ANDROID_AUTHORITY.md` (do not claim live kernel on APK).

## Controls

| Input | Action |
| --- | --- |
| Touch drag / WASD / arrows | Pan cutaway |
| Pinch / mouse wheel / `=` `-` | Zoom |
| Pause / 1x | Sidecar or presentation clock |
| Advance / Accept crew | Desktop sidecar only when connected |
| Scavenge / Pipe Patch / Power Balance | Offline presentation mini-loops |
| Attack / Victory / Game over | Presentation stubs |
| Power / Water / Air toggles | Ghost overlay lines |

## Original Slice A verification snapshot · 2026-12-02

| Check | Result |
| --- | --- |
| Focused Node suite (presentation + harness + day cycle + sidecar + export + bridge smoke) | **39 pass / 0 fail** (`duration_ms` ~7.3s, 2026-12-02) |
| 365-day harness gate | Passes with host-side consume/age/strike (`9cd0892`) |
| Device RC playtest | All 6 screens PASS — `godot/device-captures/release/PLAYTEST.md` (`a05c9b2`) |
| Device HUD | Food 16 / Water 16 / Air 1 / Power 72 / Gold 60 |
| Intro | Still plates + Tween by default; AI video gated (`USE_REVIEW_VIDEO`, see `design/cinematics/INTRO_REVIEW.md`) |

## Original Slice A limitations · 2026-12-02

1. Godot never spawns Node; Android never runs the sidecar.
2. SIM-10 playable vertical slice (jobs/trade/defense loop) unfinished — checkbox open.
3. SIM-11 iOS/Xcode not verified (Windows + Android device only here).
4. SIM-13–15 monetization / leaderboard / long-run escalation not started.
5. Seeded `sim_accept_report.json` still reports `meets365DaySurvivalGate: false` (not a survival run file).

## Release checklist

- [x] Debug APK export + install path documented
- [x] Device serial playtest path documented
- [x] Desktop sidecar path documented
- [x] Android and desktop authority documented
- [ ] Same identified Android release candidate installed and played through on both devices
- [x] Continuous automated desktop SIM-10 playthrough through the rendered UI, with matching hashes after intermediate save and restore
- [ ] Manual desktop SIM-10 playtest on the release candidate
- [x] Asset hold verified against an exported Android audit APK, with captions and tutorial text present
- [ ] Release signature, final included-asset provenance and audio review
- [ ] Finalize the [store listing and privacy draft](STORE_DRAFT.md) against the release build and confirmed publisher details
- [ ] iOS build on macOS/Xcode and device playthrough (SIM-11)

For the ARM64 release, audit the APK set produced for the target configuration and require both shipped libraries:

```powershell
python -B games/the-last-100/tools/audit-android-native.py path/to/target.apks --require-library lib/arm64-v8a/libgodot_android.so --require-library lib/arm64-v8a/libc++_shared.so
```

Repeat for each target configuration under review. Library presence is checked across the APK set, including ABI splits. Verify signing and 16 KiB runtime behavior separately.

**Local Android Gradle inputs.** Godot 4.7.1 template SHA-256 `ebbc49f2964cd6d1fdfe253ef7394631e7ca5ca471b87683bf69c446a53ac598`; the archive expands to 216,135,832 bytes before Gradle, SDK or game staging. Its wrapper and configuration require Gradle 8.11.1, AGP 8.6.1 and Kotlin 2.1.21; none were found in the local Gradle caches. Java 17, Android SDK 36 and Build Tools 36.1.0 were present. The configured NDK 29.0.14206865 was absent. Its use during this export remains untested.

The precompiled release AAR inside the template has SHA-256 `9c4bc60f915095a4f75f306340023c4519a1975e7886ffd5cdccb9a594fadd81`. Both ARM64 libraries passed the ELF check in memory with three 16,384-byte-aligned load segments each. This verifies the precompiled inputs. The APKs generated from the final bundle still need the ZIP alignment, signature and device checks above.

## Architecture pointers

- Kernel: `simulation/kernel/` (ADR-SIM-001)
- Host: `games/the-last-100/host/`
- Godot presentation: `games/the-last-100/godot/`
- Goal checkboxes: `docs/SIMULATION_GOAL.md`
- Quality gate: `games/the-last-100/design/QUALITY_GATE.md`
- iOS prerequisites: `games/the-last-100/godot/docs/IOS_EXPORT.md`
- Binding open-point list: [`../../docs/PERSISTENT_GOAL.md`](../../docs/PERSISTENT_GOAL.md)

### Local Windows release candidate (separate from Android)

The current internal x86-64 candidate is under `%TEMP%/last100-windows-product-7ekmbqv8/release`. Its rights-audited product EXE and PCK started the main menu with OpenGL on an isolated Windows desktop. The same release EXE then ran SIM-10 with the separate `qa` PCK. All common product payloads matched except the project settings and UID cache needed by the QA autoload. The QA PCK adds only that script and its remap. The Godot run reached tick 144 and recorded 119 commands. Low disk space interrupted the first replay process after the visual run, so an independent tape replay compared every recorded tick and hash, reopened successfully, and reproduced the final checkpoint byte for byte. The package hashes, screenshot binding and evidence paths are in `windows-packaged-sim10-proof.json`. These binaries predate the optional new crew art preview.

This path is for an internal, offline Windows x86-64 candidate; it does not publish or sign a release. It needs Node.js 18+, the game host and kernel from the same revision, Godot 4.7.1 stable, its matching Windows release template, and an **already imported isolated project**. A PCK is game data, not a host or standalone executable. The client does not start Node. Keep the executable and its same-named PCK together, and keep the host source/dependencies available alongside the distribution separately.

Create separate existing directories outside the checkout for the isolated project, Godot profile and output. Prepare and verify the project and imports separately. The helper verifies the local 4.7.1 release template SHA-256, requires at least 1 GiB free before exporting, temporarily adds a Windows preset to the isolated project and restores that preset afterwards. It uses the shared asset holds and audits the candidate PCK against the stage and checkout before moving the EXE/PCK pair to the requested output names. It refuses to overwrite an existing EXE or PCK. First run without `-Export` for preflight. Add `-Export` when enough space and the isolated inputs are ready.

```powershell
$tool = 'games/the-last-100/tools/export-windows-local.ps1'
& $tool -StageProject 'C:/path/to/imported-project' -EditorProfile 'C:/path/to/isolated-profile' -GodotBin "$env:USERPROFILE/craftera-tools/godot/Godot_v4.7.1-stable_win64_console.exe" -OutputDirectory 'C:/path/to/empty-output'
# Repeat the same command with -Export to create TheLast100.exe and TheLast100.pck.
```

The default template is `C:/Users/proki/craftera-tools/godot/templates_extract/templates/windows_release_x86_64.exe` for this workstation; use `-Template` for the same verified bytes elsewhere. No download is performed. Preflight does not certify the isolated project's revision or imports: verify those against the intended source and preserve hashes before treating the output as a candidate. Export excludes live report data and development tools; inspect the final package and review rights before release.

For a small local smoke after export, start the matching sidecar from its repository root in one terminal with an isolated checkpoint: `node scripts/last100-sidecar.js --checkpoint-file C:/path/to/smoke/run.json`. In another terminal, with an isolated APPDATA profile, run `TheLast100.exe --headless --quit` from the output directory and require exit code zero; query `http://127.0.0.1:8765/health` separately. Restore APPDATA afterwards. This only proves packaged startup and host health separately, not GUI interaction or their connection. Then launch the EXE normally with that sidecar and manually verify crew acceptance, an advance and checkpoint restore; `LAST100_SIDECAR_URL` overrides the default localhost URL. Never use a live checkpoint for the smoke. Record hashes, output, revision and any failures; release-build playthrough remains an open gate until actually performed.

## Desktop council, records, speed entitlements & Winterpaw integration

- Desktop sidecar covers live kernel ticks, council panel (trade, refugee, defense, save/load, plus read-only 11-room upgrade overview), named checkpoints, crew jobs/teaching, local survival records (`tests/theLast100Records.test.js`), offline 1x/2x/5x speed entitlements (`tests/theLast100SpeedSidecar.test.js`), 20-seed 365-day difficulty report (`scripts/sim-difficulty-report.js`), and **3-tier upgrades across all 11 bunker rooms** (`upgrade-room` + `Expand` BayMap + 3D `SupportUpgradeVisuals` overlays).
- Android/offline includes the Winterpaw studio credit in the intro, new bunker room artwork, transparent upgrade layers (3 tiers across 11 rooms), and loading optimizations.
- First-load performance pass (2026-12-06): incremental threaded extinguisher/CSG/prop dressing, 3-frame staged scene transitions, 219 decorative `CSGShape3D` / all 12 `CSGCombiner3D` BSP unions converted to deduplicated `MeshInstance3D`s (351 → 132 CSG), lazy-loaded desktop dialogs + `event_decision.gd`, and 128×128 3-octave rock NoiseTexture. Full Node suite: **905 pass / 0 fail**.
- Engine kernel keeps deterministic journal compaction, versioned N->N+1 save migrations, freeze/hash caching, and the Godot QuickJS host bundler/contract from `main`.
