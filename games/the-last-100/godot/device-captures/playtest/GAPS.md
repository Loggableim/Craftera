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

### Smoke (no KEYCODE_BACK)

Captures under `playtest/redmi_smoke_*` / `redmi_r3_*`.

| Step | Result | Notes |
| --- | --- | --- |
| Menu | **PASS** | Brand crest + **Next — Crew builder** (`redmi_smoke_01_menu.png`) |
| Crew | **PASS** | Founding crew; **Next — Bunker cutaway** on-screen. Nav tap ~`1476,990` |
| Bunker | **PASS** | HUD **Food 16 / Water 16 / Air 1 / Power 72 / Gold 60**; 2-col rail shows Inventory + Expand (`redmi_r3_00` / `redmi_smoke_04_*`) |
| Expand | **PASS** | **Expand bay** panel + Bag line + Build rows (`redmi_r3_03_inv` / `redmi_r3_04_exp` / `redmi_r3_14_expand`) — Expand rail ~`500,500` |
| Inventory | **PARTIAL** | Button visible on bunker rail; dedicated Loot inventory panel not cleanly captured this pass (Nothing `413,374` hits **Incident** / event on Redmi; Expand Bag line still proves bag data). Recalibrate Inventory Y above Expand |

### Still gaps (unchanged)

No live kernel/sidecar on phone; MIUI USB install remains restricted (Files tap remains the deploy path on this Redmi).
