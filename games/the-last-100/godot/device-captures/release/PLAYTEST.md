# Release-candidate playtest — Slice A demo

Date: 2026-12-02. Device: Nothing Phone A059P (`00166157Q000249`).
Package: `com.craftera.thelast100` (fresh `--export-debug` via `tools/android-deploy.ps1`).
Orientation: `settings user_rotation=1` + `wm user-rotation lock 1` → logical `2392×1080` (`ROTATION_90`).

Deployed from repo HEAD at export time (pre-playtest). Captures + this note committed after the run.

## Screen results

| # | File | Result | Notes |
| --- | --- | --- | --- |
| 01 | `01_boot_menu.png` | **PASS** | Slice A demo menu; Intro / Next — Crew builder visible; landscape OK |
| 02 | `02_intro.png` | **PASS** | The Sealing ashfall plate + caption; Skip bottom-right; waited ~2s |
| 03 | `03_crew.png` | **PASS** | Crew stub loads (size 8, CP 2); Accept crew disabled on Android |
| 04 | `04_bunker.png` | **PASS** | HUD numbers present (not dashes); cutaway renders |
| 05 | `05_scavenge_or_minigame.png` | **PASS** | Scavenge Sweep reachable from bunker Scavenge button |
| 06 | `06_attack_or_flow.png` | **PASS** | Attack interstitial art + Back / Victory / Game over / Skip |

No hard crash observed in this pass. Early post-install screencap can be black if taken before first frame (deploy script race); relaunch + wait cleared it.

## HUD values

From on-device `user://hud_probe.json` via `run-as` (also saved as `hud_probe.json`):

```json
{"air":1.0,"food":16.0,"gold":60.0,"power":72.0,"source":"host_report_stub","water":16.0}
```

On-screen bunker chips matched: **Food 16 / Water 16 / Air 1 / Power 72 / Gold 60**.

## Top defects (RC pass) → follow-up

1. **Bunker z-fighting** — decks nudged further forward/out of floor planes (post-RC cutaway tweak).
2. **Bottom UI overlap** — HostReportStub/Advance moved to **top-right**; flow chrome keeps the bottom bar.
3. **Scavenge Sweep tooltip mismatch** — lane tooltips re-bound in `_ready` to match button text.
4. **System status bar** — `scene_flow` requests `Window.MODE_FULLSCREEN` (export already `immersive_mode=true`).
5. **No live kernel on phone** — expected Slice A limit; Advance / Accept stay desktop-sidecar only.

## Capture notes

- Godot `SurfaceView` — uiautomator has no button bounds; taps used landscape screen coords (menu Next ≈ `1370,640`; crew Next ≈ `1388,936`; Scavenge ≈ `177,288`; Attack ≈ `400,960`).
- Intro Skip ≈ `2230,1020`.
