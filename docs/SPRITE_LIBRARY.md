# Shared sprite library

Character (and related) sprites live under [`runtime/assets/sprites/`](../runtime/assets/sprites/README.md) as an **engine-shared** asset library.

- **Characters (CC0):** [`runtime/assets/sprites/characters/CATALOG.md`](../runtime/assets/sprites/characters/CATALOG.md)
- **Loot items (generated):** [`runtime/assets/sprites/loot-items/`](../runtime/assets/sprites/loot-items/) — 64×64 conditioned icons; Godot copy under `games/the-last-100/godot/assets/loot/items/`
- **UI (CC0 Kenney Pixel UI):** [`runtime/assets/sprites/ui/kenney-pixel-ui/`](../runtime/assets/sprites/ui/kenney-pixel-ui/) — panels/buttons/bars; see `SOURCE.md`
- **Godot helper:** [`runtime/assets/sprites/godot/sprite_library.gd`](../runtime/assets/sprites/godot/sprite_library.gd)
- **Re-fetch script:** [`tools/fetch-sprite-packs.ps1`](../tools/fetch-sprite-packs.ps1)
- **Licenses:** [`runtime/assets/sprites/LICENSE/`](../runtime/assets/sprites/LICENSE/)

Games reference packs by id (folder name) via relative repo paths or by copying into `res://`. The Last 100 remains stylized 3D cutaway — this library targets 2D/UGC/other games.
