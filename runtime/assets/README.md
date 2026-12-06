# Craftera engine assets

Shared art under `runtime/assets/` so any Craftera game can reuse packs without burying them under a single title.

| Tree | Role |
| --- | --- |
| `sprites/` | 2D characters, props, UI icons, effects, loot icons. See `sprites/README.md` + catalogs. |
| `sprites/LICENSE/` | Shared CC0 legal text and pack license excerpts. |
| `models/` | 3D model packs. License texts go in `models/LICENSE/`. |
| `textures/` | Shared material maps; see `textures/CATALOG.md` and each pack’s license. |
| `audio/` | CC0 SFX/UI sample packs for the shared Godot audio layer (`runtime/audio/`). |
| `audio/LICENSE/` | Shared CC0 legal text for audio packs. |
| `LICENSE_INDEX.md` | **Canonical** pack path → license → attribution → commercial-use table. |
| `../audio/` | Engine Godot audio facade + bus layout (`CrafteraAudio`). |

## How games consume assets

1. **Prefer paths from this tree** (or a copy/symlink into the Godot project), e.g.  
   `runtime/assets/sprites/characters/fry-hero/player.png` → `res://vendor/sprites/fry-hero/player.png`.
2. Read each pack’s `SOURCE.md` / `meta.json` for frame sizes and animations.
3. Use `sprites/godot/sprite_library.gd` (`CrafteraSpriteLibrary`) for grid-sheet `SpriteFrames` helpers.
4. **Before shipping**, confirm every used pack appears in [`LICENSE_INDEX.md`](LICENSE_INDEX.md) and respects its attribution / commercial columns.

Do not reference raw download ZIPs or OpenGameArt pages at runtime — only vendored files under this tree.

## CC0 vs restricted policy

| Class | Engine policy |
| --- | --- |
| **CC0 1.0** | Preferred for the shared library. Commercial use OK. Attribution welcome, **not required**. |
| **Original / in-repo** (e.g. `sprites/loot-items`) | Freely usable in Craftera games; keep generation notes in `SOURCE.md`. |
| **Restricted** (mandatory attribution, NC, SA, paid-only) | Avoid in the shared engine tree. If a pack must be vendored, list it in `LICENSE_INDEX.md` with clear restrictions; each shipping game must carry credits. |

When looting new packs: add `SOURCE.md` + `License.txt` in the pack folder, drop shared text into `sprites/LICENSE/` or `models/LICENSE/` as needed, then **amend `LICENSE_INDEX.md`** (sibling agents may still be adding packs — re-run the index when looting settles).

## Official asset discovery

[Kenney asset catalog](https://kenney.nl/assets) lists 2D, 3D, UI and other packs. Check each original asset page, included license, version, contents and duplicates before vendoring; the catalog is not a local copy of all assets. [GodotLab assets](https://godotlab.org/en/assets) lists additional sources; verify terms at each original provider. Do not install tools or vendor audio as part of graphics intake.
