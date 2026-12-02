# The Last 100 — Godot 4 presentation

This folder is the **Slice A demo** Godot 4.7 presentation: orthographic bunker cutaway with modular open-front rooms, camera pan/zoom, intro, mini-games, and dark industrial UI. It is **not a finished playable bunker** and **not** a store-final 1.0. Start sparse (few rooms, small crew), loot to expand, grow toward capacity 100 later — size attracts threats. Desktop can run a localhost sidecar (`DESKTOP_SIDECAR.md`); **Android cannot**. Authority stays in the JS host/kernel. Ship notes: `../RELEASE.md`.

## Authority

Simulation authority stays in the host-agnostic **JavaScript kernel** (`simulation/kernel/`, SIM-02). Godot is `godot-presentation`: it may later render snapshots and submit command envelopes. GDScript here must not tick the world, keep inventories, or invent residents, gold balances, scores, or store state.

ADR-SIM-001 lists this role as `games/<game-id>/presentation/`. This workstream keeps a self-contained Godot project at `games/the-last-100/godot/` so `project.godot` is the editor root. Do not route bunker rules through `runtime/godot/` (that tree is the UGC compiler).

## Godot binary

The Godot 4 editor/runtime **may be missing on CI and on this machine**. Valid project files are still committed. Node tests under `tests/theLast100Presentation.test.js` check file presence and structure only; they do not spawn `godot`. Honest inventory: `PRESENTATION_STATUS.md`.

If a Godot 4.7+ binary is installed:

```text
godot --path games/the-last-100/godot --quit
```

Headless import is optional. Opening the project in the editor generates `.godot/` locally (gitignored).

## Layout

| Path | Role |
| --- | --- |
| `project.godot` | Godot 4.7, editor window 1280×720, stretch aspect expand, main scene |
| `scenes/main_menu.tscn` | Boot scene. Next opens the crew builder. Intro opens the cinematic hook |
| `scenes/crew_builder.tscn` | Founding-crew accept screen. Checked-in intro-flow stub. Buttons stay disabled |
| `scenes/bunker_cutaway.tscn` | Orthographic cutaway; modular rooms under `scenes/rooms/`; checked-in Slice A host report; mini-game demo entry |
| `scenes/scavenge_sweep.tscn` | Offline Scavenge Sweep presentation demo (GDScript scoring stub). Not kernel authority |
| `scenes/pipe_patch.tscn` | Offline Pipe Patch presentation demo (GDScript scoring stub). Not kernel authority |
| `scenes/power_balance.tscn` | Offline Power Balance presentation demo (GDScript scoring stub). Not kernel authority |
| `data/intro_flow_stub.json`, `data/slice_a_host_report.json` | Display-only JSON. Godot does not spawn Node. JS bridge missing |
| `scripts/scene_flow.gd` | `go_next()`, `go_back()`, and `open_intro()` change scenes only |
| `scenes/network_overlay.tscn`, `scripts/network_overlay.gd` | Temporary power/water/air ghost lines, default off |
| `scenes/intro.tscn`, `scripts/intro_story.gd` | Hand-animated intro (The Sealing). Skip / Continue → menu |
| `scenes/attack_interstitial.tscn` | Attack mood clip from bunker **Attack**; **Hold the ridge** → Raid Hold demo |
| `scenes/raid_hold.tscn` | Offline Raid Hold presentation combat stub (GDScript). Not kernel authority |
| `scenes/event_decision.tscn` | Consequential event choice panel (display-only). Bunker **Incident** entry |
| `scenes/expand_bay.tscn` | Spend looted materials to expand dim bays (display-only). Bunker **Expand** entry |
| `data/event_decision_stub.json` | Display-only event payload stub for the choice panel |
| `scenes/victory.tscn`, `scenes/game_over.tscn` | Outcome stubs. Continue → menu, Retry → bunker |
| `scenes/hud.tscn`, `scripts/hud.gd` | Host calls `layout_profile` and instances the compact or comfortable shell |
| `ui/adaptive_hud_shell_*.tscn` | Slice A chrome: five resources, Pause, 1x, permanent alert strip |
| `scripts/bunker_camera.gd` | `pan_by` / `zoom_by` plus WASD, arrows, wheel, middle/right-drag, one-finger pan, pinch zoom |
| `scripts/hud_binder.gd` | `apply_snapshot(shell, snapshot)` display copy only |
| `scripts/presentation_root.gd` | Forwards `apply_snapshot(snapshot: Dictionary)` to the HUD; `apply_bay_progress` lights expandable bays from the host or `Last100RunState` |
| `scripts/run_state.gd` | Presentation-only continuous run bag (`user://last100_run_state.json`): materials, `itemInstances`, built bays, attraction/morale/day/flags. Not kernel authority |
| `scripts/bunker_bay_state.gd` | Starter vs expandable bay visuals under `BunkerShell/Rooms` (no Label3D captions) |
| `themes/tokens.gd`, `themes/bunker_ui.tres` | Charcoal, gold, utility colors, 48px touch minimum, layout profile |
| `assets/PLACEHOLDERS.md` | Cutaway room inventory + remaining overlay stubs |
| `assets/ASSET_INDEX.md` | 9-slice frames and flat icons |
| `assets/cinematics/` | Copies of intro/attack clips and mood stills; see `IMPORTS.md` |

`hud.gd` mounts `ui/adaptive_hud_shell_comfortable.tscn` for tablet and desktop profiles, and `ui/adaptive_hud_shell_compact.tscn` for phone landscape and portrait. The default 1280×720 window is the tablet profile, not a locked layout. `HUD.apply_snapshot(snapshot: Dictionary)` accepts a dictionary and does not embed the JavaScript kernel. Chip keys follow `content/hud.json`: `hud.chip.food` / `food`, `hud.chip.water` / `water`, `hud.chip.air` / `oxygen`, `hud.chip.power` / `power`, and `hud.chip.gold` / `gold`. A missing key stays an em dash. `snapshot.alerts` (or `hud.strip.mini-alerts`) can set the strip text and severity `info`, `caution`, or `critical`. Pause and 1x enable for the desktop sidecar (Node on `127.0.0.1`) or a local presentation clock that advances a display tick and reloads the file/embedded snapshot. There is no store, speed purchase, monetization, or leaderboard screen. `apply_network_overlay(graph: Dictionary)` draws edges with `from`, `to`, `network`, and `broken` (or `brokenEdgeIds`). Power, water, and air layers start hidden. The toggles only show those ghost lines. This is not a playable routing UI.

## Desktop sidecar demo

```text
node scripts/last100-sidecar.js
godot --path games/the-last-100/godot
```

Details: `DESKTOP_SIDECAR.md`. Android APKs cannot use the sidecar.

## Next presentation task

Keep Godot non-authoritative, deepen the sidecar command surface, and replace CSG stubs with reusable room meshes. Do not mark the phone APK as a finished vertical slice.
