# Android offline device acceptance run

This is a repeatable player-facing acceptance run, not a release or store-signing approval. Record the device, Android version, installed package, APK SHA-256, date, viewport, screenshots, and before/after save snapshots for the actual candidate under test. Run in landscape with the network unavailable. Android uses its local offline state; do not describe it as a connected desktop host or Node simulation.

The cold-imported rights-audit APK `33030c9082e1aa5d2e08bd73c9c06893bb211b9937d1b681596a7d4712c811d2`, package `com.craftera.thelast100.assetaudit`, has a physical Redmi Quiet-call receipt and unchanged save. That is evidence for that candidate and device only. Check the installed candidate and its build-input manifest before expecting later source-only changes. Earlier Redmi evidence and saves are under `%TEMP%/last100-current-audit-candidate-adfbcbbf50804d94992a4891cbcda07d/redmi`; cold-import evidence is under `%TEMP%/last100-cold-audit-current-qmpy1va8`. Local temporary paths can expire. Historical Nothing Phone notes follow unchanged below and describe a different build.

## Source regression on Windows

Run the following from the repository root with the local Godot 4.7.1 console executable. Both processes use the same new profile. The second process verifies read-only Continue, assigns a water operator, plays five productive days until the pumps ignite, uses the crafted extinguisher, and checks the stored defense outcome. The probe dispatches game UI signals under Android editor features. Hardware input, rendering and audio are covered by the device run below.

```powershell
$godot = 'C:/path/to/Godot_v4.7.1-stable_win64_console.exe'
$oldProfile = $env:APPDATA
$oldFeatures = $env:GODOT_EDITOR_CUSTOM_FEATURES
$env:APPDATA = Join-Path $env:TEMP ('last100-fresh-route-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:APPDATA | Out-Null
$env:GODOT_EDITOR_CUSTOM_FEATURES = 'android,mobile'
try {
    foreach ($phase in '--fresh', '--resume-and-defend') {
        $log = & $godot --path games/the-last-100/godot --headless --script res://tools/test_android_fresh_survival_route.gd --quit-after 6000 -- $phase
        $status = $LASTEXITCODE
        $log
        if ($status -ne 0 -or -not ($log -match "^PASS")) { throw "Android source regression failed for $phase" }
    }
} finally {
    $env:APPDATA = $oldProfile
    $env:GODOT_EDITOR_CUSTOM_FEATURES = $oldFeatures
}
```

## Setup and first entry

1. Use a **fresh, separate test save** for the main run. Preserve any existing player or field-QA save; do not clear application data or overwrite it as part of this checklist. A completed radio contact cannot be repeated on the same save; use a fresh or otherwise unused radio state for that branch. Record the initial save and APK identity.
2. From the main menu choose **The story** or **Start · Choose crew**. On a first start, follow or skip the briefing to crew selection. With an already resumable bunker, leaving **The story** returns to the menu instead. Check the visible language, back/skip controls and touch targets.
3. In **Choose your crew**, recruit at least four people **in total, including the leader**, stay within crew points, choose a leader, and select **Enter bunker**. Generalist and Expert costs and the leader's one-time starting effect are shown on the screen. Record the chosen roster, leader, point balance and starting stocks: exact starting values depend on those choices. Five-person Sable/repair is the documented Redmi example, not a requirement for every start.
Expected comparison, not device evidence: only with separately isolated fresh profiles and the same four people, Repair starts food 14 / power 72 / one spare part and Scavenge starts food 18 / power 70 / no spare part; with only a functioning water shift, one confirmed day produces 8 water (net +4), leaving food 10 / power 68 versus food 14 / power 66. Never reset or overwrite an existing device save for this comparison.

4. Check the bunker HUD, crew, **More actions**, **Incident**, **Ruin Crawl**, **Expand**, **Inventory / Workshop**, and **Next day**. Pan and zoom without losing access to room and overlay controls. A critical fire must take precedence over ordinary maintenance guidance.

## Supply, loot and the first workshop

1. Open **More actions → Ventilation** and assign an available crew member; open **Water treatment** and assign a different available person. Record current stocks, crew count and the displayed projected output/cost before selecting **Next day**. With the documented five-person crew, both shifts staffed and working, sufficient power and no other production, a confirmed day produces +8 air and +8 water before consumption; the expected net changes are food −5, water +3, air +3 and power −7. Different crew size, condition, power, or enabled shifts changes the outcome. Reopen each station: the recorded day/operator and actual output must be separate from the next-shift projection.
2. Play **Ruin Crawl** through all six choices. The documented route is **Search, Search, Search, Bypass, Search, Search** on the default seed **11**; check the visible site and risk before each choice. That seed/route yielded score 80, 1 metal, 1 wood and 2 building material per run, plus medicine and gear; other seeds or choices may differ. Finish and return, then check the confirmed haul and inventory. Repeat this documented route three times when using this exact setup: total 3 metal, 3 wood and 6 building material. Do not equate replay hashes with a unique run ID.
3. Open **Expand**, select **Workshop**, inspect the displayed costs and confirm once. The Android starter price is 3 metal, 2 wood and 4 building material. Room construction can also change the power chip: compare any displayed conditional power preview with the actual before/after stock, including the zero clamp and the room's +1. The separate stairs project has its own costs and does not use this room power effect. A preview is expected only if the installed candidate includes that later UI change.
4. Earn the missing metal with a fourth successful documented Ruin Crawl if needed. Open **Inventory / Workshop**, inspect the recipe, and deliberately tap **Craft extinguisher** once: 1 metal and 1 building material. The existing material mapping also reduces the power chip by 1 when power is positive; at zero it stays zero and does not block crafting. If the candidate includes the newer preview, confirm it before tapping. Without a fire, the extinguisher is a reserve; with a real fire, use **Incident**. Check one extinguisher in **Tools**, then return to the bunker.
5. Open **More actions → Scavenge** and complete eight searches. Read each food, parts or hazard clue and the remaining expedition tool charges before choosing; the two tool charges are an expedition budget, not bunker inventory. On a confirmed score-80 seed-11 run, the documented haul was 2 spare parts and 2 food, with an additional actual +2 power from the existing local mapping. Check the confirmed haul and applied bunker change separately; a different score or seed can differ. The action and result must not award twice on return.
6. Confirm an actual action only once. Return to the main menu, cold-reopen the app and choose **Continue bunker**. Check day, stocks, built Workshop and the extinguisher; reopening or filtering must not grant or charge anything again. Record screenshots and save comparison if available.

## v4 candidate: water work, fire and device coverage

**Existing Redmi save.** The preserved `%TEMP%/last100-current-device-qa-ykokckfh/redmi-before-v3-run-state.json` has SHA-256 `db8bcfe5da009fcd55e1d985a76ec85840c753888e72d49a613a8f9869fab7bc` and is byte-identical to `%TEMP%/last100-cold-audit-current-qmpy1va8/redmi/after-radio-reopen.json`. At day 13, Rook is assigned to water, Ash to air and Holt to hydroponics; the pumps have condition 68 and no fire. Power is 28; the bag contains 11 spare parts and one extinguisher. This is a preserved local copy, not evidence of the device's current state. Preserve it and record a separate before/after test-save snapshot.

**Actual Redmi measurement.** First verify the installed v4 candidate's package and APK SHA-256 against its build-input manifest, including the v4-hashed water controller and v4-specific crew/audio scripts; v3 does not include that set. Later audio lifecycle fixes belong only to a newer candidate whose own build-input manifest and APK hash identify them. Offline, open **More actions → Water treatment**, confirm Rook and a functioning shift, then return and record an uninterrupted 5–7 second view of the water station. During a real work beat the filter is expected to change subtly; at rest it returns to its original material. Judge visibility from the recording rather than treating the effect as evidence of production. Check the air-to-water crew route with a free person and confirmed assignments; do not silently transfer an already assigned person.

For the fire branch, use a separately documented, prepared pump-fire save or advance actual productive days without servicing the pumps. From the preserved values, three uninterrupted productive days would take pump condition 68 → 52 → 36 → 20 and power 28 → 19 → 10 → 1 if all three existing shifts remain active; ignition is forced at condition 20 but can occur earlier, and the ventilation device can also ignite. Check the actual state and stocks after every day. During a confirmed pump fire, check that the water shift is blocked and the filter has returned to its original state. In **Incident**, confirm the selected device and displayed cost, then deliberately use the extinguisher or foam. After confirmed extinguishing, check a new active beat, cold-close the application, reopen **Continue bunker**, and verify the saved shift/fire state and that no old work effect remains before a new beat. Record the video, actual stocks and receipt. For the audio hearing check, record the initial mute value, device media-volume step, quiet surroundings and listening distance; keep the latter three fixed. Listen to the menu and bunker ambience before/after mute and unmute, cold-reopen while muted, and compare the bunker ambience before and after a confirmed fire-alarm end. Record audible results separately from UI screenshots and internal bus levels. If file access is available, separately record the saved mute value in `user://last100_audio_mute.json` before and after cold reopen; the run-state save does not contain it. Restore the initial mute value afterwards.

**Nothing Phone still open.** Earlier Nothing captures concern older builds. Repeat the main navigation, water assignment, visible beat/filter and fire/recovery checks on the actual v4 candidate when that device is available; record its identity, viewport and evidence separately. A Redmi pass does not establish Nothing layout, contrast or performance.

## v5 candidate and physical audio sequence

The signed Android QA candidate is `com.craftera.thelast100.assetaudit`, versionCode 5, APK SHA-256 `5c3bdb8e1336a8308ff795ebefefdc0c61e9fe9d9279496489dbc81c5c53fdb2`. Local APK and proof files are under `%TEMP%/last100-device-qa-v5-8lxzro9t`. The QA signature covers the recovered raw export. `export-recovery-evidence.json` is a post-export record because the export wrapper stopped before writing its regular build-input receipt.

The packed resources passed the offline survival route, imported crew animations, water work phase, and audio lifecycle in Godot on Windows with Android features enabled. A copy of the older Redmi day-13 save also passed Continue, paid stairs and a new process reopening the post-purchase save. These records cover the APK contents in that environment. Physical installation, touch, rendering, speaker audio and the Nothing Phone remain open.

On the authorized device, confirm the installed APK hash and keep the original save separate. On a disposable save with a confirmed active fire, turn on **Mute** in the main menu, fully close the app, and use **Continue bunker** after restart. Record the visible fire and the audible result at the fixed media volume. Return to the main menu, choose **Unmute**, continue the same burning bunker and listen for the alarm. Confirm the last extinguish action and listen for the return of bunker ambience, including after returning from **Incident**. If the save actually has two confirmed fires, record whether the alarm persists through the first extinguish and stops after the last. The Mute switch is in the main menu. Record both scene transitions and restore the original Mute setting afterwards.

## v7 candidate for physical testing

Use the signed rights-audit package `com.craftera.thelast100.assetaudit`, versionCode 7, SHA-256 `3e387aeeee0e2b108da00620b4f32bd408dac6deaf2da75de2d690af40eaa830`. It uses the same QA certificate as the Redmi reference below. Verify the actual installed base APK and record a new pre-update save hash on each device. Compare the save again after installation and after **Continue bunker**, before advancing the run. [Build and packed test evidence](../RELEASE.md#android-rights-audit-qa-candidate-v7)

On Redmi and Nothing, record the crew at rest, walking and working at a staffed station. Check the larger mobile figures against the floor, names, and crew controls. Reopen the air, water and hydroponics panels after a day to check the saved shift receipt on the device. Run the physical audio checks above. Installation, the save comparison, device layout and audio remain to be verified for v7.

## v6 candidate and Redmi reference

Use the signed rights-audit candidate `com.craftera.thelast100.assetaudit`, versionCode 6, SHA-256 `12a7a65775d388e2ef98a701a59fd0c00c3df762ca54806a1ebe38d587bd448e`. Its complete build-input receipt and APK identity are in the [release notes](../RELEASE.md#android-rights-audit-qa-candidate-v6). The review-only loot JPEG and its import are excluded from this candidate.

The v6 offline survival path passed against the actual packed resources in Windows Godot. Device installation and the physical audio sequence above remain to be verified on each phone. With permission to update, record the installed package and exact base APK hash and compare the preserved save before update and after **Continue bunker**, before advancing a day or taking another gameplay action.

**Redmi pre-update baseline, 2026-12-04.** Read-only ADB confirmed model `2201117TY`, 4096-byte pages and installed versionCode 2, base APK SHA-256 `33030c9082e1aa5d2e08bd73c9c06893bb211b9937d1b681596a7d4712c811d2`. The byte-matched local v2 APK and the signed local v6 APK both verified with signer certificate SHA-256 `b1f636d4fe3fc7cf29ed051a98f45fbf282b83c41345f909dc0c8a86a87b15db`. The untouched save was 22,938 bytes, SHA-256 `db8bcfe5da009fcd55e1d985a76ec85840c753888e72d49a613a8f9869fab7bc`. The separate preference recorded `muted=false`, SHA-256 `7812ffaf0ae5f899d2ff36731781e9026081ab751ef00f4c82f09e79f446cca9`. This establishes the update baseline. The v6 install, Continue comparison and 16 KiB runtime check are still open. Recheck the save just before an authorized update if there has been play since this baseline.

For the before/after comparison, run `tools/check-android-runtime.ps1 -Serial $serial -PackageName com.craftera.thelast100.assetaudit -ExpectedSha256 $apkHash -ExpectedSaveSha256 $saveHash` from the game directory. Use the expected installed APK hash at each step and keep the same pre-update save hash for the post-update and post-Continue checks. The JSON reports `actualSha256` for the APK and `save.matches` for the app-private save. The 4 KiB Redmi still returns `page_size_not_16384` even when both hashes match. This optional save check uses Android `run-as` and requires a debuggable build.

## Radio and optional defense checks

1. **Radio requires day 4 or later**, no active fire or desktop host, at least 1 power for **Quiet** and 4 water for **Trade**. Use a fresh or unused radio state. Choose **More actions → Radio → Quiet**: power decreases by 1 and morale does not gain the open-call bonus. Choose **Trade**: 4 water is paid immediately. Record both changes before leaving the view.
2. On the next **confirmed** offline day the trade delivers 4 food before that day's crew consumption. Compare the day receipt and net food separately; a net +4 is not guaranteed. Reopen Radio: the newer receipt reads **“Four food arrived on day 5. The exchange is complete. Paid earlier: 4 water. Quiet call.”** for the documented day-4 trade/day-5 delivery. The actual day follows the saved delivery. Close, reopen and cold-reopen without advancing a day; the saved choices and stocks must not change or pay again. The exact wording is physically confirmed only for the cold-imported Redmi candidate identified above.
3. **Optional, on a disposable test save:** select **Defend bunker → Hold the ridge**. With seed 11 and the documented pressure sequence 2/1/3/1/2, choose **Reinforce / Hold fire / Turret / Hold fire / Reinforce**. The documented result was 100, +2 spare parts, +2 ammunition, morale +2 when not clamped, and scar at least 1; transcript `3069ff70`, result `373d573a`. Check the confirmed result and cold-reopen without another payout. A changed seed or action sequence can yield a different result.
4. **Back — Bunker** before combat is a free return. **Abandon defense** is a separate, consequential choice: up to 25 morale lost subject to the zero clamp, attraction +0.12, scar at least 2, and up to two spare parts depending on stock. Exercise it only on a disposable save; confirm the actual displayed cost and persisted result. A failed save must not report a successful penalty.
5. **Optional Power Balance:** on the documented seed-11 route **Adjust −8 / Adjust −8 / Adjust −8 / Adjust +8 / Adjust +8 / Adjust +8 / Hold 0 / Adjust −8**, 8/8 produced 2 fuel with transcript `7b68df56` and result `9a3738ed`. Fuel is not an immediate Android power grant. In **Generator**, a successful manual run consumes 1 fuel, adds 24 power and applies 12 wear when the generator and reserve allow it. Record the actual action and blocker; do not infer generator output from a Power Balance reward alone.

For every issue, capture the candidate identity, starting save or fixture, exact tap sequence, visible result, expected result and whether the effect survived cold reopen. Save-error, duplicate-tap and alternate-seed cases require dedicated controlled fixtures; a successful device path alone does not prove them.

---

# Historical record — 2026-12-02

The following original Nothing Phone notes are retained as historical evidence. Their desktop-sidecar and early scaffold limitations describe that older build, not the current Android offline flow.

# Nothing Phone / ADB device test

Status date: 2026-12-02. Presentation shell only — **not** a live simulation.

## Device

| Field | Value |
| --- | --- |
| Model | Nothing Phone A059P (`AsteroidsProEEA`) |
| Serial | `00166157Q000249` |
| ABI | `arm64-v8a` |
| Android | 17 (API 37) |
| Logical landscape | `2392×1080` (`ROTATION_90`) |

ADB binary (not on PATH by default):

`C:\Users\proki\AppData\Local\Android\Sdk\platform-tools\adb.exe`

## Toolchain (local)

| Piece | Path |
| --- | --- |
| Godot 4.7.1 | `%USERPROFILE%\craftera-tools\godot\Godot_v4.7.1-stable_win64_console.exe` |
| Export templates | `%APPDATA%\Godot\export_templates\4.7.1.stable\` |
| Debug keystore | `%USERPROFILE%\craftera-tools\godot\debug.keystore` (alias `androiddebugkey` / pass `android`) |
| JDK | `C:\Program Files\Microsoft\jdk-17.0.21.102-hotspot\` |
| Android SDK | `C:\Users\proki\AppData\Local\Android\Sdk` |

Package id: `com.craftera.thelast100`. Launcher activity: `com.godot.game.GodotAppLauncher`.

## Deploy

From repo root (PowerShell):

```powershell
.\scripts\deploy-last100-android.ps1
```

What it does: headless Godot import → `--export-debug "Android"` → `adb install -r` → `monkey` launch → screencap into `device-captures/`.

Manual launch if install already done:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s 00166157Q000249 shell monkey -p com.craftera.thelast100 -c android.intent.category.LAUNCHER 1
```

Do **not** use `am start …/GodotApp` — that activity is not exported on this build.

## Verified on device (2026-12-02, post-embed APK)

Flow: **Main menu → Crew builder → Bunker cutaway** (landscape taps). Serial `00166157Q000249`.

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold card; Intro / Next — Crew builder |
| Crew builder | Host/crew file or embed; Accept crew disabled without desktop sidecar |
| Bunker cutaway | HUD chips **Food 16 / Water 16 / Air 0 / Power 72 / Gold 60** (not `—`); alert `room.ventilation power dark`; capture `device-captures/playtest/26_bunker.png` |

`user://hud_probe.json` after bunker open:

```text
{"air":0.0,"food":16.0,"gold":60.0,"power":72.0,"source":"host_report_stub","water":16.0}
```

Pause/1x on device = presentation clock only (not Node). Live Advance needs desktop sidecar.

## 2026-12-05 build attempt — Redmi 2201117TY (blocked by secure lock)

Device: `2201117TY` (Xiaomi/Redmi), Android 13, serial `1b456e9b`, arm64-v8a. The Nothing Phone was not connected.

| Check | Result |
| --- | --- |
| Export templates / JDK / keystore | Present |
| `android-deploy.ps1 -DeviceSerial 1b456e9b` export | **PASS** — APK 68,090,012 bytes, signed debug |
| `adb install -r` | **PASS** |
| Launch while device asleep/locked | **FAIL** — `Failed to create vulkan window`, `Unable to create DisplayServer`, then `SIGSEGV` in `VkThread` (pid died) |
| Relaunch with screen on | Process survives (`pid 19240`), Vulkan driver initializes, but the device stays on the secure keyguard (“Nur Notrufe”); no game screenshot is possible |
| Visual / layout / performance verification | **BLOCKED** — manual PIN unlock required |

The first launch crash is a real locked/sleeping-surface defect, not a missing asset. Before release, retest an unlocked launch and decide whether the Android export should fall back to `gl_compatibility` for resume/surface-loss safety. Do not claim SIM-11/device PASS from this run.

### Emulator attempts (2026-12-05, no usable visual)

| AVD | Result |
| --- | --- |
| `fictionforge-api35` (x86_64, 1080×2400, software GPU) | Booted. Temporary x86_64 APK (96,799,025 bytes) installed; Godot process stayed alive (`pid 5375`). System UI repeatedly ANR'd; game frame was black. |
| `craftera-api35` (x86_64, 1280×720, 4 cores, 2 GB) | Booted in 152 s. Vulkan/SwiftShader present failed (`VkResult error 5`) → black. Rebuilt with mobile `gl_compatibility`; Godot started and played audio, but `CanvasShaderGLES3` failed: `GL_MAX_FRAGMENT_UNIFORM_VECTORS (261)` exceeded, leaving a grey frame. |

The temporary x86_64 export flag, the `gl_compatibility` mobile renderer experiment, and all generated captures were reverted. This is not a device/emulator PASS and does not replace the locked Redmi run. A real unlocked device (or a host GPU with working Vulkan) is required for the visual flow capture.

## Honest limits

- No live kernel tick on device. The desktop sidecar cannot run on Android.
- The phone does not run Node. The APK shows the checked-in stub unless `data/live/` was written on the desktop and then packed by a new export. That packed file is still frozen. It is not a device-side host.
- Desktop live demo: `node scripts/last100-sidecar.js`, then open the Godot project (see `DESKTOP_SIDECAR.md`). Static file refresh only: `node scripts/export-last100-host.js`.
- Cutaway camera: one-finger drag pans; pinch zooms. Desktop keeps WASD/arrows, wheel, and middle/right-drag.
- Battery was ~24% during first probe; keep the phone charged for longer soak taps.
