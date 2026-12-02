# On-device playtest — Slice A flow

Date: 2026-12-02 ~20:00 CET. Device: Nothing Phone A059P (`00166157Q000249`).
Package: `com.craftera.thelast100` (already installed; relaunch via monkey).
Orientation: `user_rotation=1` + `wm user-rotation lock 1` → logical `2392×1080` (`ROTATION_90`).

## Deploy

| Step | Result | Notes |
| --- | --- | --- |
| Device online | **PASS** | `adb devices` → `device` |
| `-SkipExport` install | **SKIP / blocked** | Expected APK `godot/build/android/the-last-100-debug.apk` was **missing** at run time (only `.apk.idsig` left from 19:06). Deploy script threw. Older copy at `godot/builds/the-last-100-debug.apk` (18:0x, ~34 MB) not used. |
| Launch | **PASS** | Force-stop + `monkey -p com.craftera.thelast100` on existing install |

## Flow results

| # | Step | Result | Capture |
| --- | --- | --- | --- |
| 1 | Main menu visible | **PASS** | `playtest/flow_01_main_menu.png` — Slice A demo; Intro / Next — Crew builder |
| 2 | Next → crew | **PASS** | `playtest/flow_02_after_menu_next.png`, `flow_03_crew.png` — crew stub (size 8→9 after stray Add tap); Accept disabled on Android |
| 2b | Intro | **SKIP** | Menu **Next** went straight to Crew; Intro not exercised this pass |
| 3 | Next → bunker | **PASS** | `playtest/flow_04_bunker.png` (+ `flow_04b_bunker_retest.png`) — cutaway + HUD Food 16 / Water 16 / Air 1 / Power 72 / Gold 60; alert `e2 power dark` |
| 4 | Scavenge | **PASS** | `playtest/flow_05_scavenge.png` — Scavenge Sweep step 1/8 |
| 5 | Attack | **PASS** | `playtest/flow_06_attack.png` — Attack interstitial art + Back / Victory / Game over / Skip (retested after first pass left app via BACK) |
| 6 | Expand | **N/A** | Scenes/scripts exist (`expand_bay.gd`); left bunker rail this pass showed Scavenge / Pipe Patch only — no known Expand tap |
| 7 | Inventory | **N/A** | `loot_inventory.gd` present; no Inventory control visible on captured HUD |
| 8 | Incident | **N/A** | No Incident button; `e2 power dark` alert chip is HUD-only |

First-pass `flow_06`–`flow_09` after system BACK were contaminated (YouTube Music / launcher / Gallery) — superseded by retest Attack capture.

## Logcat / crashes

Filter summary: `playtest/flow_logcat_errors.txt` (full dump omitted from commit).

| Check | Result |
| --- | --- |
| `FATAL EXCEPTION` / `Fatal signal` | **None** for `com.craftera.thelast100` |
| Process stay-alive | **PASS** — pid remained; Attack stayed in-app |
| Godot `E godot` | Theme UID warnings only (`bunker_ui.tres` invalid UIDs → text path fallback); known Slice A noise, not a crash |

## Tap coords used (landscape 2392×1080)

- Menu Next ≈ `1370,640`
- Crew Next ≈ `1388,936`
- Scavenge ≈ `177,288`
- Attack ≈ `400,960`
- Intro Skip (unused this pass) ≈ `2230,1020`

Godot `SurfaceView` — uiautomator has no button bounds.
