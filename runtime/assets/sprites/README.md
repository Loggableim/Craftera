# Craftera shared sprite library

Engine-wide art under `runtime/assets/sprites/` so **any** Craftera game can reuse characters and icons — not buried under a single title.

| Folder | Role |
| --- | --- |
| `characters/` | CC0 character packs (side-view + top-down). See `characters/CATALOG.md`. |
| `props/` | Crates, barrels, obstacles. See root `CATALOG.md`. |
| `tiles/` | Industrial / bunker / sci-fi 2D tilesets. |
| `restricted/` | Non-CC0 packs (attribution / no-redistribute). Keep separate. |
| `ui/` | Food / water / power / scrap-style icons + Kenney chrome. |
| `kenney/` | Fuller Kenney 2D packs (UI Pack, Input Prompts, Prototype Textures). |
| `oga/` | Bulk OpenGameArt CC0 loot (UI, fonts, effects, items, dungeon, craft). |
| `effects/` | Smoke, spark, fire, flash particle textures. |
| `LICENSE/` | Shared CC0 legal text. |
| `godot/` | `sprite_library.gd` helpers (`CrafteraSpriteLibrary`). |
| `loot-items/` | Separate loot/icon atlases (if present). |
| `CATALOG.md` | Props / tiles / UI / effects / Kenney / OGA index (**License** column). |
| `../models/` | 3D kits — Kenney factory/space, Quaternius sci-fi, KayKit, RGS (`models/CATALOG.md`). |

## Quick start (Godot)

1. Copy or symlink `characters/<pack-id>/` into your Godot project, e.g. `res://vendor/sprites/<pack-id>/`.
2. Read `meta.json` for `frameWidth` / `frameHeight` / `animations`.
3. Use `CrafteraSpriteLibrary` to list packs and build `SpriteFrames` from **regular grid** sheets (`gridLayout: "regular"`). Packs marked `per-frame` need manual `AtlasTexture` / folder import.

Example `res://` mapping note for a game `project.godot` living under `games/<id>/godot/`:

```text
# After copy:
res://vendor/sprites/fry-hero/player.png
# Corresponding repo path:
runtime/assets/sprites/characters/fry-hero/player.png
```

## Design note — The Last 100

The Last 100 presentation is a **stylized 3D miniature cutaway**. This shared library does **not** force that game into pixel art. Use these sprites for 2D/UGC experiences and only optionally for HUD/minimap chrome.

## Licenses

Only clearly licensed free packs are vendored. Each pack ships `License.txt` + `SOURCE.md`. Do not add assets without a clear permissive license.
