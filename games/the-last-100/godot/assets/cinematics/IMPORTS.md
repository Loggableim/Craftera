# Cinematic copies — import notes

Stills and unused MP4 copies here come from `games/the-last-100/design/cinematics/`. Edit the design masters, then recopy. They are mood plates and interstitial clips, not simulation data.

Godot writes `.import` sidecars when the editor opens this project. Those sidecars are gitignored and are **not** required on CI. Structure tests do not spawn `godot`.

**CC0 ship (2026-12-02):** Slice A scenes no longer load files from this folder. Masters stay on disk for review; Android `exclude_filter` drops `assets/cinematics/*`. See `SHIP_EXCLUDE.md`.

## Intro

Live intro is **hand-animated** (`res://scenes/intro.tscn` + `scripts/intro_story.gd`) with **solid ColorRect** beat panels. AI plates under `intro/` remain on disk, unhooked:

- `ashfall_skyline.jpg`, `compact_runners.jpg`, `hatch_seal.jpg`, `shaft_descent.jpg`

Default path stays solid panels (`USE_REVIEW_VIDEO=false`). Lore: `design/LORE.md`.

Archived AI masters left unused on disk (**exclude-from-ship** — see `assets/SHIP_EXCLUDE.md`):

- `intro-bunker.ogv` / `intro-bunker.mp4` — do not wire into scenes
- `intro-sealing-review.mp4` / `intro-sealing.ogv` — AI review candidate; `USE_REVIEW_VIDEO=false`
- All files under this folder — export-excluded on Android preset

## Attack playback

Attack interstitial uses a solid ColorRect (no Theora). On-disk review masters:

- `ASSET_CINEMATIC_ATTACK.ogv` — Theora, 736×400, ~6s, from `design/cinematics/ASSET_CINEMATIC_ATTACK.mp4` (`libtheora`, `-q:v 7`, no audio)
- `attack-approach.jpg` / `ASSET_CINEMATIC_ATTACK_STILL.jpg`

Do not re-point `VideoStreamPlayer` at these without CC0 clearance.

## Hook

`res://scenes/intro.tscn` keeps a gated `ReviewVideo` node (`USE_REVIEW_VIDEO=false`). Catalog: `games/the-last-100/design/CINEMATICS.md`.
