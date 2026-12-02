# The Last 100 — presentation status

Status date: 2026-12-02. This folder is **not a playable game**. The Godot 4 editor/runtime **may be missing** on CI and on a developer machine. `tests/theLast100Presentation.test.js` checks file structure only and does **not** spawn `godot`.

Nothing in this project loads `simulation/kernel` or `games/the-last-100/host`. A host must call `apply_snapshot` and `apply_network_overlay` itself. Startup does not.

## Wired in the cutaway

`scenes/bunker_cutaway.tscn` is the main scene.

| Piece | What it does now |
| --- | --- |
| Orthographic camera | `pan_by` / `zoom_by`. Keyboard, wheel, and middle-drag. |
| HUD host | `scripts/hud.gd` calls `layout_profile` and instances the compact shell (phone landscape or portrait) or the comfortable shell (tablet and desktop). The default 1280×720 window is the tablet profile, not a locked layout. |
| HUD binder | `HUD.apply_snapshot(snapshot: Dictionary)` copies chip and alert text. The cutaway root forwards that call. Missing keys stay `—`. |
| Network overlay | `apply_network_overlay(graph: Dictionary)` draws `from` / `to` / `network` / `broken` ghost lines. Power, water, and air layers start **hidden**. Toggles only show lines. This is not a routing UI. |

Shell scenes under `ui/`: `adaptive_hud_shell_compact.tscn`, `adaptive_hud_shell_comfortable.tscn`, `resource_row_compact.tscn`, `resource_row_labeled.tscn`, `time_controls_compact.tscn`, `time_controls_labeled.tscn`, `alert_strip.tscn`.

## Unbound

- Food, water, air, power, and gold labels in the shell scenes are `—` until a dictionary is applied.
- The alert strip message is `—` until `snapshot.alerts` (or `hud.strip.mini-alerts`) is applied. Severity themes exist for info, caution, and critical.
- Pause and 1x stay disabled. There is no 2x, 5x, store, trade, tower defense, or leaderboard screen.
- The status line starts as “kernel snapshot not connected”. After `apply_snapshot`, it says a dictionary was applied and that this is not a live simulation.
- Overlay meshes stay empty and invisible until both a graph dictionary is applied and a layer toggle is turned on.
- `ui/crew_builder_shell.tscn` shows creation points `—` and crew size `—`. Add generalist and Add expert are disabled. It is **not** instanced by the cutaway and does **not** call founding-crew rules.
- `scenes/intro.tscn` is a cinematic hook, not the main scene and not instanced at startup. `VideoStreamPlayer` points at `assets/cinematics/intro-bunker.mp4` with autoplay off. `AttackVideo` points at `ASSET_CINEMATIC_ATTACK.mp4`, starts hidden, autoplay off. `play_intro()` and `play_attack()` are not called from the cutaway. Skip is disabled. `attack-approach.jpg` is a hidden still. Mood stills (main-menu hero, victory, game-over, refugee-at-door, hydroponics) sit in `assets/cinematics/` with no scene. Catalog: `games/the-last-100/design/CINEMATICS.md`. Core Godot playback is Theora, so these MP4s may not decode until an importer exists. The structure test does not spawn `godot`.

JavaScript projectors in `games/the-last-100/presentation/` and the harness field `hudSnapshot` are outside this folder. Godot does not import them.

## Placeholders

Labeled temporary geometry, not simulation layout:

- CSG rooms: Generator, Water treatment, Ventilation, Storage, Workshop, Dormitory, Canteen, Hydroponics, Clinic, Security
- Mesh stubs: generator core, cable tray, water pipe
- Materials: `materials/concrete_placeholder.tres`, `steel_placeholder.tres`, `rock_placeholder.tres`
- Overlay lines: `ImmediateMesh` segments named `PLACEHOLDER_PowerGhost`, `PLACEHOLDER_WaterGhost`, `PLACEHOLDER_AirGhost`
- Room endpoints for those lines are fixed presentation anchors for the CSG centers above. Unknown ids are skipped.

UI frames and icons are listed in `assets/ASSET_INDEX.md`. They are art, not a running economy.

## Still open

Replace CSG rooms with reusable meshes. Connect a host-supplied snapshot and overlay dictionary at runtime. Touch pan and pinch are not implemented. Do not treat this tree as a playable vertical slice.
