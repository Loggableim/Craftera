# Intro cinematic — review gate (anti-slop)

Status: **pending your OK**. Default in-game path stays **still plates + Tween** (`USE_REVIEW_VIDEO = false` in `godot/scripts/intro_story.gd`).

## Review files

| File | Role |
| --- | --- |
| `design/cinematics/intro-sealing-review.mp4` | AI image-to-video candidate (Ashfall → Compact runners). Watch this. |
| `godot/assets/cinematics/intro-sealing-review.mp4` | Same bytes for Godot folder. |
| `godot/assets/cinematics/intro-sealing.ogv` | Theora copy for `VideoStreamPlayer` (if ffmpeg finished). |
| `godot/assets/cinematics/intro/ashfall_skyline.jpg` | Still plate (default intro). |
| `godot/assets/cinematics/intro/compact_runners.jpg` | Still plate (default intro). |

## How to approve

1. Open the MP4. Reject if it feels generic slop (wrong style, text artifacts, mushy faces).
2. If OK: set `USE_REVIEW_VIDEO := true` in `intro_story.gd` and ensure `intro-sealing.ogv` exists.
3. Skip always returns to the main menu either way.

Lore captions still come from `design/LORE.md` / the plate sequence when video is off.
