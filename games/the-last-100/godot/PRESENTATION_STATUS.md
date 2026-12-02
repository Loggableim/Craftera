# The Last 100 — presentation status

Status date: 2026-12-02. This folder is **not a finished playable bunker**. A **desktop-only sidecar demo** can drive the JS host on localhost; **Android cannot**. The Godot 4 editor/runtime **may be missing** on CI and on a developer machine. `tests/theLast100Presentation.test.js` checks file structure only and does **not** spawn `godot`.

Nothing in this project embeds `simulation/kernel`. Godot does not spawn Node. Desktop can (1) run `node scripts/last100-sidecar.js` and talk HTTP to `127.0.0.1:8765`, or (2) read JSON that `node scripts/export-last100-host.js` already wrote under `data/live/`. If the sidecar is down and that folder is empty, the screens use the checked-in files. Android does not run Node, so a phone APK keeps the stub packed at export and Pause/1x stay disabled. See `DESKTOP_SIDECAR.md`.

## Scene loop

Boot scene is `scenes/main_menu.tscn`. `go_next()` and `go_back()` only change packed scenes: main menu, crew builder, bunker cutaway, attack interstitial. Authority stays in the JavaScript host and kernel. This is not a playable vertical slice.

| Screen | What it does now |
| --- | --- |
| Main menu | Next opens the crew builder. Intro opens `scenes/intro.tscn` through `open_intro()`. Back stays disabled. |
| Intro | `VideoStreamPlayer` for `intro-bunker.ogv` (Theora). Opening the scene calls `play_intro()`. `autoplay` stays false. Skip stays disabled. `play_attack()` is not called. Back returns to the main menu. The intro scene is not the main scene. Editor decode is unverified. |
| Crew builder | Prefers `data/live/intro_flow.json` when the Node helper has written it. Otherwise the checked-in intro-flow stub (mixed template, 8 people, 2 creation points left). Add generalist and Add expert stay disabled. It does not call founding-crew rules. The shell is **not** instanced by the cutaway. |
| Bunker cutaway | Desktop prefers the localhost sidecar when `last100-sidecar.js` is up (Pause / Adv enabled). Otherwise prefers `data/live/slice_a_host_report.json`, then the checked-in report. Android never gets the sidecar. **Attack** opens `scenes/attack_interstitial.tscn`. **Scavenge** opens the presentation Scavenge Sweep demo. |
| Attack interstitial | `scenes/attack_interstitial.tscn`. Still plus Theora `ASSET_CINEMATIC_ATTACK.ogv`. Opening the scene calls `play_attack()`. Skip stays disabled. Back and clip `finished` return to the bunker. **Victory** / **Game over** open presentation stubs. Not playable combat. Editor decode is unverified. |
| Victory | `scenes/victory.tscn` with `ASSET_CINEMATIC_VICTORY.jpg`. Continue opens the main menu. Retry opens the bunker. Not a kernel outcome. |
| Game over | `scenes/game_over.tscn` with `ASSET_CINEMATIC_GAME_OVER.jpg`. Continue opens the main menu. Retry opens the bunker. Not a kernel outcome. |
| Scavenge Sweep demo | `scenes/scavenge_sweep.tscn`. Offline GDScript port of `minigames/scavengeSweep.js`. Eight sweep/pass steps, then reward text. Food HUD bumps are local presentation only (`appliedToKernel` false). Writes `user://scavenge_input_log.json` for `node scripts/score-last100-minigame.js`. Not a kernel grant and not a full vertical slice. |

## Wired in the cutaway

`scenes/bunker_cutaway.tscn` is the bunker screen, not the boot scene.

| Piece | What it does now |
| --- | --- |
| Orthographic camera | `pan_by` / `zoom_by`. Keyboard, wheel, and middle-drag. |
| HUD host | `scripts/hud.gd` calls `layout_profile` and instances the compact shell (phone landscape or portrait) or the comfortable shell (tablet and desktop). The default 1280×720 window is the tablet profile, not a locked layout. |
| HUD binder | `HUD.apply_snapshot(snapshot: Dictionary)` copies chip and alert text. The cutaway root forwards that call. Missing keys stay `—`. |
| Network overlay | `apply_network_overlay(graph: Dictionary)` draws `from` / `to` / `network` / `broken` ghost lines. Power, water, and air layers start **hidden**. Toggles only show lines. This is not a routing UI. |
| Scene flow | `go_back()` opens the crew builder scene. `go_next()` / Attack opens the attack interstitial. Victory and Game over open presentation stubs. |
| Scavenge entry | `ScavengeDemo` / **Scavenge** button opens `scenes/scavenge_sweep.tscn`. Close returns here and may bump the food chip locally. |

Shell scenes under `ui/`: `adaptive_hud_shell_compact.tscn`, `adaptive_hud_shell_comfortable.tscn`, `resource_row_compact.tscn`, `resource_row_labeled.tscn`, `time_controls_compact.tscn`, `time_controls_labeled.tscn`, `alert_strip.tscn`.

## Unbound

- Food, water, air, power, and gold labels in the shell scenes are `—` until a dictionary is applied.
- The alert strip message is `—` until `snapshot.alerts` (or `hud.strip.mini-alerts`) is applied. Severity themes exist for info, caution, and critical.
- Pause and 1x stay disabled until the desktop sidecar connects; then Pause toggles pause and Adv steps one tick. There is no 2x, 5x, store, trade, tower defense, or leaderboard screen.
- The status line starts as “kernel snapshot not connected”. After a file snapshot it says a dictionary was applied. With the sidecar it labels an incomplete desktop demo.
- Overlay meshes stay empty and invisible until both a graph dictionary is applied and a layer toggle is turned on.
- The crew shell's own default text is still creation points `—` and crew size `—` until the stub script copies the checked-in intro-flow dictionary. Add generalist and Add expert stay disabled. The shell is **not** instanced by the cutaway and does **not** call founding-crew rules.
- `scenes/intro.tscn` is a cinematic hook, not the main scene. The cutaway does not instance it. The main menu scene file does not instance it either; `open_intro()` changes to that scene. `VideoStreamPlayer` points at `assets/cinematics/intro-bunker.ogv` (`VideoStreamTheora`) with autoplay off. Opening the intro scene calls `play_intro()`. `AttackVideo` on that scene stays hidden. Skip is disabled. Catalog: `games/the-last-100/design/CINEMATICS.md`. MP4 masters stay in `design/cinematics/`. Structure tests do not spawn `godot`, so decode is unverified.
- `scenes/attack_interstitial.tscn` is a presentation beat from the bunker **Attack** button. It is not instanced by the cutaway. It is not playable combat and does not call tower-defense rules.
- `scenes/victory.tscn` and `scenes/game_over.tscn` are presentation stubs from the bunker chrome and the attack interstitial. Continue opens the main menu. Retry opens the bunker. They do not record a kernel win or loss.
- `scenes/scavenge_sweep.tscn` is a presentation mini-loop from the bunker **Scavenge** button. Scrap/food rewards do not write the kernel. Gold is unchanged (scavenge table grants none). The unbound TEMPORARY shells under `minigames/godot/` stay unbound.
- If `data/intro_flow_stub.json` or `data/slice_a_host_report.json` is missing, the labels stay on "JS bridge missing" and the shells keep their dashes. That is not a live host.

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

Replace CSG rooms with reusable meshes. The file bridge is still static. The desktop sidecar is the live host path; Android cannot use it. Touch pan and pinch are not implemented. Do not treat the APK or unbound shells as a finished vertical slice.
