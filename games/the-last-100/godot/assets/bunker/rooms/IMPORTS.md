# Bunker room art copies — import notes

Reference panels and albedo textures here are copies of `games/the-last-100/design/bunker/rooms/`. Edit the design masters, then recopy. Catalog: `games/the-last-100/design/BUNKER_ROOMS.md`.

Godot writes `.import` sidecars when the editor opens this project. Those sidecars are gitignored and are **not** required on CI.

## Files

| Kind | Pattern | Intended use |
| --- | --- | --- |
| Room panel | `room_*_panel.jpg` | Visual target only — **not** scene-wired; export-excluded (`SHIP_EXCLUDE.md`) |
| Albedo | `tex_concrete_dark.jpg`, `tex_steel.jpg`, `tex_rock_dark.jpg`, `tex_hydroponics_green.jpg` | `StandardMaterial3D` albedo under `res://materials/` |

These assets do not change simulation values. Binding them into `scenes/bunker_cutaway.tscn` is owned by the geometry pass.
