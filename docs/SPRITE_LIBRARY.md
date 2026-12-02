# Shared sprite library

Sprites live under [`runtime/assets/sprites/`](../runtime/assets/sprites/README.md) as an **engine-shared** asset library.

- **Root catalog (props / UI / effects):** [`runtime/assets/sprites/CATALOG.md`](../runtime/assets/sprites/CATALOG.md)
- **Characters (CC0):** [`runtime/assets/sprites/characters/CATALOG.md`](../runtime/assets/sprites/characters/CATALOG.md)
- **Loot items (generated):** [`runtime/assets/sprites/loot-items/`](../runtime/assets/sprites/loot-items/) — 64×64 conditioned icons; Godot copy under `games/the-last-100/godot/assets/loot/items/`
- **UI (CC0):** Kenney Game Icons, food/scrap icon packs, optional [`ui/kenney-pixel-ui/`](../runtime/assets/sprites/ui/kenney-pixel-ui/) panels — see root `CATALOG.md` + each pack `SOURCE.md`
- **Props / effects (CC0):** crates, barrels, smoke/spark/fire under `props/` and `effects/`
- **Godot helper:** [`runtime/assets/sprites/godot/sprite_library.gd`](../runtime/assets/sprites/godot/sprite_library.gd)
- **Re-fetch script:** [`tools/fetch-sprite-packs.ps1`](../tools/fetch-sprite-packs.ps1)
- **Licenses:** [`runtime/assets/sprites/LICENSE/`](../runtime/assets/sprites/LICENSE/)

Games reference packs by id (folder path) via relative repo paths or by copying into `res://`. The Last 100 remains stylized 3D cutaway — this library targets 2D/UGC/other games, plus optional HUD / particle textures.

## Categories

| Path | Contents |
| --- | --- |
| `characters/` | Side-view + top-down character packs |
| `props/` | Crates, barrels, industrial obstacles |
| `ui/` | Food/water/power/scrap-style icons + Kenney chrome / pixel UI |
| `effects/` | Smoke, spark, fire, flash particle textures |
| `loot-items/` | Separate loot/icon atlases (if present) |

All vendored packs here are free **CC0 / public-domain / clearly permissive**. No paid downloads.
