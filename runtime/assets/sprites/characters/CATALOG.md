# Character sprite catalog

Engine-shared **Spielerfiguren** packs under `runtime/assets/sprites/characters/`. All vendored packs are **CC0-1.0** (see each `License.txt` + `SOURCE.md`). Attribution is welcome, not required.

## Vendored packs

| Pack id | View | Style | Anims (min) | Notes |
| --- | --- | --- | --- | --- |
| `kenney-toon` | side | vector toon | idle / walk / run | Male + Female adventurer poses + tilesheets. [OGA](https://opengameart.org/content/toon-characters-1) / [Kenney](https://kenney.nl/assets/toon-characters) |
| `kenney-platformer` | side | vector toon | idle / walk | Player / Adventurer / Soldier poses + tilesheets. [OGA](https://opengameart.org/content/platformer-characters-1-5-characters) |
| `rgsdev-square` | top-down 8-dir | hand-drawn pixel | idle (+bob as walk) / jump | Hero + Base, 128×128 frames. [OGA](https://opengameart.org/content/hand-drawn-square-characters-animated-8-directions-top-down-free-cc0) |
| `fry-hero` | top-down 4-dir | pixel | idle / walk | Compact RPG hero sheet. [OGA](https://opengameart.org/content/hero-character-sprite-sheet) |
| `tbbk-hero-swordsman` | side | pixel | idle / run / attack | Small side-view combat sheets. [OGA](https://opengameart.org/content/hero-swordsman) |

Each pack folder contains:

- `SOURCE.md` — author, URL, license, attribution text
- `meta.json` — machine-readable style / view / frame size / animations
- `License.txt` — pack license excerpt
- one or more `.png` sheets or frame folders

## How games consume this

1. **Filesystem / Node tools:** relative path from repo root, e.g. `runtime/assets/sprites/characters/fry-hero/player.png`.
2. **Godot:** copy or symlink a pack into your project (e.g. `res://sprites/characters/fry-hero/`), or map the shared tree via a custom export. Helper: `runtime/assets/sprites/godot/sprite_library.gd` (`CrafteraSpriteLibrary`).
3. **The Last 100:** stays stylized **3D miniature cutaway** — do **not** convert the bunker presentation to pixel art. This library is for **2D / UGC / other games**, plus optional HUD / minimap icons if useful.

Re-download / refresh from recorded URLs: `tools/fetch-sprite-packs.ps1`.

## Buy if budget allows

Documented only — **not required** for this library. Prefer free CC0 above; these are cheap upgrades if someone has ~€/$15:

| Pack | Why it upgrades the library | Ballpark |
| --- | --- | --- |
| [Craftpix 2D Support Hero](https://free-game-assets.itch.io/2d-support-hero-character-sprites) | Clean side-view cast with idle/walk/run/jump/attack sheets | ~$0.50–$2 (often on sale) |
| [Craftpix Elemental 2D Sprites](https://free-game-assets.itch.io/elemental-2d-sprites) | Fire/water/earth heroes, consistent anim set for fantasy UGC | ~$0.60+ |
| [Craftpix 3 Character Pixel Sheets](https://free-game-assets.itch.io/3-character-sprite-sheets-pixel-art) | Tiny side-scroller sheets, many emotes | ~$0.60, ~378 KB |
| [SpriteCanvas Moss Swordsman / Moss Knight](https://spritecanvas.com/free-sprite-sheets/) | High-res painted side heroes + Godot SpriteFrames packs | Free CC0 pages; full character packs / itch bundle if download friction — paid credits only if generating more |

SpriteCanvas free ZIPs were **not** vendored here (no stable card-free direct URL from automation; itch may require account). Prefer Craftpix itch free/low-cost or Kenney/OGA when adding more.
