# The Last 100 — presentation status

Status date: 2026-12-02. This folder is **not a finished playable bunker**. A **desktop-only sidecar demo** can drive the JS host on localhost; **Android cannot**. The Godot 4 editor/runtime **may be missing** on CI and on a developer machine. `tests/theLast100Presentation.test.js` checks file structure only and does **not** spawn `godot`.

Nothing in this project embeds `simulation/kernel`. Godot does not spawn Node. Desktop can (1) run `node scripts/last100-sidecar.js` and talk HTTP to `127.0.0.1:8765`, or (2) read JSON under `data/live/`. The bunker prefers `sim_accept_report.json` from `node scripts/sim-accept.js --write` (also written by `node scripts/export-last100-host.js`), then `slice_a_host_report.json`. That file is not a 365-day survival pass. If the sidecar is down and that folder is empty, the screens use the checked-in / embedded files and a **presentation clock** (Pause / 1x reload the snapshot and advance a display tick). Android does not run Node, so a phone APK keeps the stub packed at export and uses the same presentation clock. See `DESKTOP_SIDECAR.md`.

## Scene loop

Boot scene is `scenes/main_menu.tscn`. `go_next()` and `go_back()` only change packed scenes: main menu, crew builder, bunker cutaway, attack interstitial. Authority stays in the JavaScript host and kernel. This is not a playable vertical slice.

| Screen | What it does now |
| --- | --- |
| Main menu | Next opens the crew builder. Intro opens `scenes/intro.tscn` through `open_intro()`. Back stays disabled. |
| Intro | Hand-animated **The Sealing** (`intro_story.gd`): Ashfall skyline, Compact runners, shaft descent, capacity plate, title. Opening calls `play_intro()`. Skip / Continue return to the main menu and inset to the display safe area. Continue stays hidden until the beats finish. No AI video. Lore in `design/LORE.md`. Not the main scene. `play_attack()` is unused here (attack interstitial owns that). |
| Crew builder | Prefers `data/live/intro_flow.json` when the Node helper has written it. Otherwise the checked-in / embedded intro-flow stub (mixed template, 8 people, 2 creation points left). **Add generalist** / **Add expert** are presentation-only counters (honest labels). **Accept crew** enables only while the desktop sidecar is connected and disables again if that link drops. It does not call founding-crew rules unless the sidecar is up. The shell is **not** instanced by the cutaway. |
| Bunker cutaway | Orthographic cutaway with modular open-front rooms under `scenes/rooms/` (concrete shells, props, soft room lights). Desktop prefers the localhost sidecar when `last100-sidecar.js` is up (Pause / 1x / Advance). Otherwise a presentation clock enables Pause / 1x / Advance against `data/live/sim_accept_report.json` when that file is present, then the Slice A host file, then embedded JSON. That report is not a 365-day survival pass. Android never gets the sidecar. **Attack** opens `scenes/attack_interstitial.tscn`. **Scavenge** / **Pipe Patch** / **Power Balance** open presentation mini-game demos (`auto_translate` off for literal labels). Authority stays in the JS host/kernel. |
| Attack interstitial | `scenes/attack_interstitial.tscn`. Still plus Theora `ASSET_CINEMATIC_ATTACK.ogv`. Opening the scene calls `play_attack()`. Skip stays disabled. Back and clip `finished` return to the bunker. **Victory** / **Game over** open presentation stubs. Not playable combat. Editor decode is unverified. |
| Victory | `scenes/victory.tscn` with `ASSET_CINEMATIC_VICTORY.jpg`. Continue opens the main menu. Retry opens the bunker. Not a kernel outcome. |
| Game over | `scenes/game_over.tscn` with `ASSET_CINEMATIC_GAME_OVER.jpg`. Continue opens the main menu. Retry opens the bunker. Not a kernel outcome. |
| Scavenge Sweep demo | `scenes/scavenge_sweep.tscn`. Offline GDScript port of `minigames/scavengeSweep.js`. Eight sweep/pass steps with landscape action row, suggested-lane highlight, hit/miss colors, then reward text. Food HUD bumps are local presentation only (`appliedToKernel` false). Writes `user://scavenge_input_log.json` for `node scripts/score-last100-minigame.js`. Not a kernel grant and not a full vertical slice. |
| Pipe Patch demo | `scenes/pipe_patch.tscn`. Offline GDScript port of `minigames/pipePatch.js`. Connect inlet→outlet links in 6 attempts; UI shows connected vs remaining candidates. Infra-damage rewards are presentation text only (`appliedToKernel` false). |
| Power Balance demo | `scenes/power_balance.tscn`. Offline GDScript port of `minigames/powerBalance.js`. Eight nudge steps with needle ProgressBar + drift labels; fuel grant is presentation text only (`appliedToKernel` false). |

## Wired in the cutaway

`scenes/bunker_cutaway.tscn` is the bunker screen, not the boot scene.

| Piece | What it does now |
| --- | --- |
| Orthographic camera | `pan_by` / `zoom_by`. Keyboard, wheel, middle/right-drag, one-finger drag pan, and pinch zoom. |
| HUD host | `scripts/hud.gd` calls `layout_profile` and instances the compact shell (phone landscape or portrait) or the comfortable shell (tablet and desktop). The default 1280×720 window is the tablet profile, not a locked layout. |
| HUD binder | `HUD.apply_snapshot(snapshot: Dictionary)` copies chip and alert text. The cutaway root forwards that call. Missing keys stay `—`. |
| Network overlay | `apply_network_overlay(graph: Dictionary)` draws `from` / `to` / `network` / `broken` ghost lines. Power, water, and air layers start **hidden**. Toggles only show lines. This is not a routing UI. |
| Scene flow | `go_back()` opens the crew builder scene. `go_next()` / Attack opens the attack interstitial. Victory and Game over open presentation stubs. |
| Mini-game entry | `ScavengeDemo` buttons: **Scavenge**, **Pipe Patch**, **Power Balance**. Close from each demo returns here. Scavenge may bump the food chip locally; pipe/power rewards stay text-only. |

Shell scenes under `ui/`: `adaptive_hud_shell_compact.tscn`, `adaptive_hud_shell_comfortable.tscn`, `resource_row_compact.tscn`, `resource_row_labeled.tscn`, `time_controls_compact.tscn`, `time_controls_labeled.tscn`, `alert_strip.tscn`.

## Unbound

- Food, water, air, power, and gold labels in the shell scenes are `—` until a dictionary is applied.
- The alert strip message is `—` until `snapshot.alerts` (or `hud.strip.mini-alerts`) is applied. Severity themes exist for info, caution, and critical.
- Pause and 1x enable for the desktop sidecar **or** the local presentation clock (file/embedded reload + display tick). There is no 2x, 5x, store, trade, tower defense, or leaderboard screen.
- The status line starts as “kernel snapshot not connected”. After a file snapshot the presentation clock labels the tick. With the sidecar it labels an incomplete desktop demo.
- Overlay meshes stay empty and invisible until both a graph dictionary is applied and a layer toggle is turned on. Power/Water/Air toggles sit below the mini-game buttons so they stay clickable.
- The crew shell's own default text is still creation points `—` and crew size `—` until the stub script copies the checked-in intro-flow dictionary. Add generalist and Add expert are presentation-only counters. The shell is **not** instanced by the cutaway and does **not** call founding-crew rules unless Accept uses the sidecar.
- `scenes/intro.tscn` is a hand-animated cinematic hook (**The Sealing**), not the main scene. The cutaway does not instance it. The main menu scene file does not instance it either; `open_intro()` changes to that scene. Opening the intro scene calls `play_intro()` on Tween beats (no `VideoStreamPlayer`). Skip / Continue return to the main menu. Lore: `design/LORE.md`. Catalog: `design/CINEMATICS.md`.
- `scenes/attack_interstitial.tscn` is a presentation beat from the bunker **Attack** button. It is not instanced by the cutaway. It is not playable combat and does not call tower-defense rules.
- `scenes/victory.tscn` and `scenes/game_over.tscn` are presentation stubs from the bunker chrome and the attack interstitial. Continue opens the main menu. Retry opens the bunker. They do not record a kernel win or loss.
- `scenes/scavenge_sweep.tscn`, `scenes/pipe_patch.tscn`, and `scenes/power_balance.tscn` are presentation mini-loops from the bunker mini-game buttons. Scrap/food/fuel/infra rewards do not write the kernel. Gold is unchanged. The unbound TEMPORARY shells under `minigames/godot/` stay unbound.
- If `data/intro_flow_stub.json` or `data/slice_a_host_report.json` is missing, the labels stay on "JS bridge missing" and the shells keep their dashes. That is not a live host.

JavaScript projectors in `games/the-last-100/presentation/` and the harness field `hudSnapshot` are outside this folder. Godot does not import them.

## Cutaway presentation

Modular rooms in `scenes/rooms/` replace the old labeled stub boxes. Node ids match overlay anchors (`room.generator`, …). No floating `Label3D` PLACEHOLDER captions. Shell rock, corridor decks, cable tray, water pipe, and air duct remain CSG/mesh presentation geometry.

Materials under `materials/` (`concrete_dark`, `steel`, `rock_dark`, `plant_grow` / accents) sample authored albedos from `assets/bunker/rooms/` (`tex_concrete_dark.jpg`, `tex_steel.jpg`, `tex_rock_dark.jpg`, `tex_hydroponics_green.jpg`). Overlay ghost meshes are `PowerGhost`, `WaterGhost`, `AirGhost` (hidden until toggled). Room endpoints for those lines are fixed presentation anchors at the room centers. Unknown ids are skipped.

UI frames and icons are listed in `assets/ASSET_INDEX.md`. They are art, not a running economy.

## Still open

Authored DCC meshes can still replace CSG props later. The file bridge is still static. The desktop sidecar is the live host path; Android cannot use it. Node bridge smoke: `node scripts/smoke-last100-bridge.js` (no Godot required; optional headless load). JS kernel remains authority. Do not treat the APK or unbound shells as a finished vertical slice.
