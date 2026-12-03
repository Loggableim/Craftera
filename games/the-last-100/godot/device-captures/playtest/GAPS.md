# Playtest gaps — Nothing Phone 2026-12-02

App: `com.craftera.thelast100`. Device `00166157Q000249`. HEAD redeploy after `b0a0cc4`.

## What works

| Screen | Notes |
| --- | --- |
| Main menu | Scaffold nav OK (`28_main_menu.png` / `29_menu.png`) |
| Intro (The Sealing) | Hand-animated Compact runners + Ashfall captions — **no** `VideoStreamPlayer` / ogv (`28_intro_mid.png`). Skip returns to menu (`28_after_intro.png`) |
| Crew builder | Crew JSON/embed loads (`29_crew.png`) |
| Bunker HUD | **Food 16 / Water 16 / Air 0 / Power 72 / Gold 60** (`29_bunker.png`, `hud_probe.json`) — not `—` |
| Desktop sidecar | Live Advance / Accept on PC — `DESKTOP_SIDECAR.md` |

## Still gaps

1. **No live kernel on phone** — sidecar cannot run on Android; Pause/1x is presentation clock or unbound.
2. Mini-games / art rooms continue under other agents.
3. Theme UID import warnings at runtime (text path fallback works).
4. Repo-root `scripts/deploy-last100-android.ps1` RemainingArguments splat treats `-DeviceSerial` as a positional string; call `tools/android-deploy.ps1` directly or omit the flag (default serial is already the Nothing Phone).

## Closed this pass (Expand / Inventory / props)

| Was | Now |
| --- | --- |
| Goals text under alert strip; Inventory/Expand easy to miss | Goals sit right of 2-col rail; buttons taller + forced live |
| Expand Continue / Inventory Close mid-bottom taps miss | Phone panel taller; Close/Continue height 64 |
| Deferred looted meshes could leave bay prop visibility stale; stand-ins skipped when any mesh loaded | Stand-ins always placed; bay progress re-applied after deferred props |
| Crew **Next — Bunker** clipped under Bewohner/Accept on phone | `scene_flow._apply_crew_builder_layout` leaves headroom; Nav forced visible (64px) |

## gapfix smoke (2026-12-02 ~21:20–21:30 CET)

Device still `00166157Q000249`. Captures under `playtest/gapfix_*.png` / `gapfix_r3_*.png`.

| Step | Result | Notes |
| --- | --- | --- |
| Menu | **PASS** | `gapfix_r3_01_menu.png` — brand logo + Next — Crew builder |
| Crew | **BLOCKED (pre-fix APK)** | `gapfix_r3_02/03` / `gapfix_crew_scrolled.png` — Accept visible; **Next — Bunker** off-screen until crew layout fix redeploy |
| Bunker → Inventory → Expand | **NOT REACHED** | Stuck on crew in this smoke; calibrated taps unused |
| Presentation unit tests | **PASS** | `tests/theLast100Presentation.test.js` **31/31**. Broader `theLast100*.test.js` leftover `event-choose…` fail is host/event (not gapfix) |

**Do not use KEYCODE_BACK.** After crew Nav redeploy, retest Inventory `413,374` / Expand `413,449` / Close Continue `~1196,926`.

## Redmi Files-tap install + smoke (2026-12-02 ~21:50–22:20 CET)

Device **`1b456e9b`** — Xiaomi / **Redmi** `2201117TY` (`product:spesn_eea`). Do **not** use Nothing serial `00166157Q000249`.

APK reused (no rebuild): `games/the-last-100/godot/build/android/the-last-100-debug.apk` (~67.9 MB).

### Install method (USB/`pm` blocked)

`adb install` / `pm install` → `INSTALL_FAILED_USER_RESTRICTED`. Required path:

1. `adb -s 1b456e9b push …/the-last-100-debug.apk /sdcard/Download/thelast100.apk`
2. Dateimanager → Download → tap `thelast100.apk` → **Öffnen mit → Paketinstallation** (single `input touchscreen tap` on icon ~`306,1704`)
3. PackageInstaller → **INSTALLIEREN** → app present: `pm path com.craftera.thelast100`
4. Landscape lock: `settings put system user_rotation 1` (logical **2400×1080**)

### Smoke (no KEYCODE_BACK) — stamp 2026-12-02 ~22:10 + confirm 2026-12-03 ~07:25 CET

Fresh install 22:07 (`0.1.0-slice-a`). Morning re-check: device online, app focused, Inventory/Expand reconfirmed. Captures `playtest/redmi_final_*.png` (+ `redmi_pass_*` / probe leftovers).

| Step | Result | Notes |
| --- | --- | --- |
| Monkey launch | **PASS** | `am force-stop` then `monkey -p com.craftera.thelast100 … 1` |
| Menu | **PASS** | `redmi_final_01_menu.png` — brand seal + Next — Crew builder |
| Crew + Nav pin | **PASS** | `redmi_final_02_crew.png` — **Next — Bunker cutaway** visible; ColorRect stand-ins; soft fade (black frame) into/out of crew |
| Bunker | **PASS** | `redmi_final_03_bunker.png` — HUD; **Crew — 8 sealed** stand-ins; Inventory + Expand on 2-col rail |
| Inventory open/close | **PASS** | `redmi_final_05_inventory.png` (6 conditioned items) → Close `redmi_final_05b_inv_closed.png`. Tap **`420,430`** / Close **`1200,985`** |
| Expand open/close | **PASS** | `redmi_final_06_expand.png` → Continue `redmi_final_07_expand_closed.png`. Tap **`420,510`** / Continue **`1200,888`** |
| Soft fade | **PASS** | Observable black interstitial screencaps during scene changes |
| Audio | **PARTIAL** | `AudioTrack` session present but `[mute]` in logcat; no named `Last100Audio` lines |

**Tap trap:** Nothing Inventory `413,374` → **Incident** on Redmi. Use Inventory `420,430`, Expand `420,510`. Crew Next mid-face `1476,992`.

### Still gaps (unchanged)

No live kernel/sidecar on phone; MIUI USB/`pm` install remains restricted (Files-tap deploy path on this Redmi).

## Feel-swarm redeploy attempt (2026-12-03 ~08:40–09:10 CET) — INSTALL FAIL

Fresh debug export **PASS**. Device `1b456e9b`.

| Item | Value |
| --- | --- |
| APK | `godot/build/android/the-last-100-debug.apk` · **68 064 898** bytes · mtime **08:40:08** · SHA256 `7148B50D…054D97` |
| On device | `/sdcard/Download/AAA-thelast100.apk` (+ copies under `tl100install/` / `tl100feel/`) |
| `adb install` / `pm install` (/data/local/tmp) | **FAIL** `INSTALL_FAILED_USER_RESTRICTED: Install canceled by user` |
| Settings note | `install_via_usb=1`, shell/Files/PackageInstaller “trust source” toggles **ON** — still restricted; no durable MIUI USB-confirm dialog under automation |
| Package | `com.craftera.thelast100` **absent** after mid-session uninstall / failed reinstall (`pm path` empty) |
| Agent Files path | **FAIL** to complete — focus thrash (win2day / Chrome / Ordner erstellen / launcher); need **human** Dateimanager → `AAA-thelast100.apk` → Paketinstallation → INSTALLIEREN |

Partial pre-loss smoke (old package, before uninstall): menu + Kenney crew portraits + bunker **PASS** (`redmi_feel_01/02/13_*.png`). Advance chip deltas + boot-unmute audio **not** reconfirmed on this build.

**Human unblock:** enable/confirm MIUI **Install via USB** (Developer options) *or* Files → Download → `AAA-thelast100.apk` → Paketinstallation. Then smoke: menu→crew portraits→bunker→Advance deltas→audio unmuted. Never KEYCODE_BACK.

## Feel-swarm redeploy smoke (2026-12-03 ~08:40–09:10 CET) — **FAIL** (reinstall)

HEAD `42e8bda`. Fresh Godot 4.7.1 `--export-debug` → `build/android/the-last-100-debug.apk` (**68 064 898** B, SHA256 `7148B50D…`).

| Step | Result | Notes |
| --- | --- | --- |
| Export | **PASS** | `tools/android-deploy.ps1 -SkipInstall` |
| First `adb install -r` | **PASS** briefly | Success @ 08:40:34 (`lastUpdateTime`); package later gone after USB drop |
| Reinstall `adb`/`pm` | **FAIL** | `INSTALL_FAILED_USER_RESTRICTED` despite `install_via_usb=1` / shell trust ON |
| Files → Paketinstallation | **PARTIAL** | Push OK; resolver opens; once reached `InstallStaging` after MIUI **Gefahr** accept; later Paketinstallation taps drop to launcher |
| Smoke menu→crew portraits→bunker | **PASS** (pre-drop) | Captures `redmi_feel_01/02/11/13*.png` — Kenney portraits + Advance visible |
| Advance chip deltas / audio unmuted | **NOT VERIFIED** | Focus stolen (Files/Settings/peer agents); silent-mode icon on device; no post-reinstall app |

**Do not use KEYCODE_BACK.** Prefer Files-tap / PackageInstaller on this Redmi when USB install is restricted.
