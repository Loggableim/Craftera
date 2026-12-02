# Cinematic copies — import notes

These files are **copies** of `games/the-last-100/design/cinematics/`. Edit the design masters, then recopy. They are mood plates and interstitial clips, not simulation data.

Godot writes `.import` sidecars when the editor opens this project. Those sidecars are gitignored and are **not** required on CI. Structure tests do not spawn `godot`.

## Playback

Core Godot 4 video is Theora. `intro-bunker.mp4` and `ASSET_CINEMATIC_ATTACK.mp4` may not decode until an importer exists or the clips are transcoded to `.ogv`. Do not treat the `VideoStreamPlayer` nodes as a verified player.

## Hook

`res://scenes/intro.tscn` references `intro-bunker.mp4` and `ASSET_CINEMATIC_ATTACK.mp4`. Autoplay is off. The scene is not the main scene and is not instanced by the cutaway. Catalog: `games/the-last-100/design/CINEMATICS.md`.
