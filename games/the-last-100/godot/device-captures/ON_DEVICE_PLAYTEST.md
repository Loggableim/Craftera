# On-device playtest — Slice A flow

Date: 2026-12-02 ~20:51 CET. Device: Nothing Phone A059P (`00166157Q000249`).
Package: `com.craftera.thelast100`. Orientation: `user_rotation=1` locked → logical `2392×1080` (`ROTATION_90`).

## Deploy (swarm redeploy)

| Step | Result | Notes |
| --- | --- | --- |
| Device online | **PASS** | `adb devices` → `device` |
| Full export+install | **PASS** | `tools/android-deploy.ps1` (no SkipExport) @ 20:47 — includes `52470d0` phone 2-col HUD + `7749ec1` props |
| APK | **PASS** | `godot/build/android/the-last-100-debug.apk` · **92 539 535** bytes · SHA256 `FCCD48B409987455519A5199718F34CAAD1C8EE282639C258921EA40BD75C711` |
| Launch | **PASS** | force-stop + monkey launcher |

## Flow results (calibrated swarm @ 20:51)

| # | Step | Result | Capture |
| --- | --- | --- | --- |
| 1 | Main menu | **PASS** | Menu → Next — Crew builder |
| 2 | Crew builder | **PASS** | Next — Bunker cutaway |
| 3 | Bunker HUD | **PASS** | `playtest/pass_bunker_hud.png` / `swarm_final_00_bunker.png` — **2-col** Scavenge/Pipe/Power/Ruin \| Cache/Incident/**Inventory**/**Expand** all visible |
| 4 | Scavenge | **PASS** | Prior sibling `flow_05_scavenge_*_20261202-204852.png` (and earlier calibrated Scavenge) |
| 5 | Inventory | **PASS** | `playtest/pass_inventory.png` — Loot inventory, 5 conditioned items; closed via **Close — Bunker cutaway** (no KEYCODE_BACK) |
| 6 | Expand | **PASS** | `playtest/pass_expand.png` — Expand bay bag + Build rows; closed via **Continue — Bunker** (no KEYCODE_BACK) |
| 7 | Attack | **PASS** | `playtest/pass_attack.png` — RAID APPROACH interstitial, clean (no loot overlay); Back / Hold / Victory / Game over / Skip |
| 8 | Incident | **PASS** (visible) | Button present in right column; not deeply exercised this pass |

Presentation tests: `node --test tests/theLast100Presentation.test.js` → **30/30 PASS**.

## Logcat / crashes

| Check | Result |
| --- | --- |
| `FATAL EXCEPTION` / `Fatal signal` | **None** observed for package during this pass |
| Stay in-app on leave | **PASS** — always used in-UI Close/Continue/Back (never KEYCODE_BACK) |

## Tap coords (landscape 2392×1080) — calibrated

Godot stretch `canvas_items` + `expand` → logical ≈ **1595×720**, scale **1.5** to screen.

Phone 2-col (Godot layout → screen):

| Control | Screen tap |
| --- | --- |
| Menu Next | `1800,900` |
| Crew Next | `1388,936` |
| Scavenge (L0) | `149,224` (alt prior `177,288` also worked) |
| Inventory (R2) | **`413,374`** |
| Expand (R3) | **`413,449`** |
| Inventory Close | `1200,1000` |
| Expand Continue | `1196,926` (not `1200,1000` — that misses below the button) |
| Attack | `400,960` |

**Do not use KEYCODE_BACK** — leaves the app (YouTube/launcher). Right-column Inventory/Expand were previously mis-hit as Pipe/Power when tapping left column.

Godot `SurfaceView` — uiautomator has no button bounds.
