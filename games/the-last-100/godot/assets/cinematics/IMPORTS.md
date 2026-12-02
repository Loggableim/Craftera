# Cinematic copies — import notes

Stills and unused MP4 copies here come from `games/the-last-100/design/cinematics/`. Edit the design masters, then recopy. They are mood plates and interstitial clips, not simulation data.

Godot writes `.import` sidecars when the editor opens this project. Those sidecars are gitignored and are **not** required on CI. Structure tests do not spawn `godot`.

## Playback

Core Godot 4 video is Theora. `VideoStreamPlayer` nodes load:

- `intro-bunker.ogv` — Theora, 1280×720, ~8s, transcoded from `design/cinematics/intro-bunker.mp4` with ffmpeg `libtheora` (`-q:v 7`, no audio)
- `ASSET_CINEMATIC_ATTACK.ogv` — Theora, 736×400, ~6s, transcoded from `design/cinematics/ASSET_CINEMATIC_ATTACK.mp4` the same way

MP4 files in this folder are unused copies of the design masters. Do not point `VideoStreamPlayer` at them. The editor/runtime was not spawned to prove the `.ogv` files decode.

## Hook

`res://scenes/intro.tscn` references the `.ogv` streams as `VideoStreamTheora`. Autoplay is off. The scene is not the main scene and is not instanced by the cutaway. Catalog: `games/the-last-100/design/CINEMATICS.md`.
