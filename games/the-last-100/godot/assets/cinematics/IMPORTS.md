# Cinematic copies — import notes

Stills and unused MP4 copies here come from `games/the-last-100/design/cinematics/`. Edit the design masters, then recopy. They are mood plates and interstitial clips, not simulation data.

Godot writes `.import` sidecars when the editor opens this project. Those sidecars are gitignored and are **not** required on CI. Structure tests do not spawn `godot`.

## Intro

Live intro is **hand-animated** (`res://scenes/intro.tscn` + `scripts/intro_story.gd`) with plates under `intro/`:

- `ashfall_skyline.jpg`, `compact_runners.jpg`, `hatch_seal.jpg`, `shaft_descent.jpg`

Default path stays plates (`USE_REVIEW_VIDEO=false`). Lore: `design/LORE.md`.

Archived AI masters left unused on disk (**exclude-from-ship** — see `assets/SHIP_EXCLUDE.md`):

- `intro-bunker.ogv` / `intro-bunker.mp4` — do not wire into scenes
- `intro-sealing-review.mp4` / `intro-sealing.ogv` — AI review candidate; `USE_REVIEW_VIDEO=false`
- All `*.mp4` under this folder — export-excluded on Android preset; prefer Theora/stills only when cleared for CC0 commercial ship

## Attack playback

Core Godot 4 video is Theora. The attack interstitial loads:

- `ASSET_CINEMATIC_ATTACK.ogv` — Theora, 736×400, ~6s, from `design/cinematics/ASSET_CINEMATIC_ATTACK.mp4` (`libtheora`, `-q:v 7`, no audio)

MP4 files in this folder are unused copies of the design masters. Do not point `VideoStreamPlayer` at them. Editor decode is unverified.

## Hook

`res://scenes/intro.tscn` has no `VideoStreamPlayer`. Catalog: `games/the-last-100/design/CINEMATICS.md`.
