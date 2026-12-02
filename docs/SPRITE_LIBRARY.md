# Shared sprite library

Sprites live under [`runtime/assets/sprites/`](../runtime/assets/sprites/README.md) as an **engine-shared** asset library.

- **Root catalog (props / tiles / UI / effects / Kenney):** [`runtime/assets/sprites/CATALOG.md`](../runtime/assets/sprites/CATALOG.md)
- **Characters (CC0):** [`runtime/assets/sprites/characters/CATALOG.md`](../runtime/assets/sprites/characters/CATALOG.md)
- **3D models (CC0):** [`runtime/assets/models/CATALOG.md`](../runtime/assets/models/CATALOG.md) — Quaternius modular sci-fi / stylized nature / animated characters; Kenney factory/space/nature; KayKit bits; RGS prototype
- **Loot items (generated):** [`runtime/assets/sprites/loot-items/`](../runtime/assets/sprites/loot-items/) — 64×64 conditioned icons; Godot copy under `games/the-last-100/godot/assets/loot/items/`
- **UI (CC0):** Kenney Game Icons, food/scrap icon packs, optional [`ui/kenney-pixel-ui/`](../runtime/assets/sprites/ui/kenney-pixel-ui/) panels — see root `CATALOG.md` + each pack `SOURCE.md`
- **Kenney 2D packs (CC0):** [`sprites/kenney/`](../runtime/assets/sprites/kenney/) — UI Pack, Input Prompts, Prototype Textures (+ Impact Sounds metadata)
- **Props / tiles / effects (CC0):** crates, barrels, industrial tilesheets, smoke/spark/fire under `props/`, `tiles/`, `effects/`
- **Godot helper:** [`runtime/assets/sprites/godot/sprite_library.gd`](../runtime/assets/sprites/godot/sprite_library.gd)
- **Re-fetch script:** [`tools/fetch-sprite-packs.ps1`](../tools/fetch-sprite-packs.ps1)
- **Licenses:** [`runtime/assets/sprites/LICENSE/`](../runtime/assets/sprites/LICENSE/)

Games reference packs by id (folder path) via relative repo paths or by copying into `res://`. The Last 100 remains stylized 3D cutaway — this library targets 2D/UGC/other games, plus optional HUD / particle / bunker tile textures and 3D kit pieces.

## Categories

| Path | Contents |
| --- | --- |
| `characters/` | Side-view + top-down character packs |
| `props/` | Crates, barrels, industrial obstacles |
| `tiles/` | Factory / mine / underground tilesheets |
| `ui/` | Food/water/power/scrap-style icons + Kenney chrome / pixel UI |
| `kenney/` | Fuller Kenney 2D packs (UI, input prompts, prototype textures) |
| `effects/` | Smoke, spark, fire, flash particle textures |
| `loot-items/` | Separate loot/icon atlases (if present) |
| `../models/` | 3D bunker / industrial / sci-fi kits (see models catalog) |

All vendored packs here are free **CC0 / public-domain / clearly permissive**. No paid downloads.
