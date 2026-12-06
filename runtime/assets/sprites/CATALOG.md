# Shared sprite catalog (props / UI / effects / tiles)

Engine-shared **non-character** packs under `runtime/assets/sprites/`. Prefer **CC0** packs (see each `License.txt` + `SOURCE.md`). Attribution is welcome, not required.

**RESTRICTED** packs live only under `restricted/<pack-id>/` with a clear `LICENSE.md` — do **not** mix them into CC0 catalogs without the RESTRICTED flag.

Character packs: [`characters/CATALOG.md`](characters/CATALOG.md).  
3D kits (Kenney + Quaternius + KayKit + RGS): [`../models/CATALOG.md`](../models/CATALOG.md).

## Props

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `props/kenney-topdown-obstacles` | Barrels, oil, sandbags | CC0 | Curated from Kenney Top-down Tanks ([OGA](https://opengameart.org/content/topdown-tanks)) |
| `props/kenney-platformer-boxes` | Crate/box tiles | CC0 | Curated from Kenney Platformer Art Complete Pack ([OGA](https://opengameart.org/content/platformer-art-complete-pack-often-updated)) |

## Tiles (industrial / bunker / sci-fi)

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `tiles/gimicko-industrial-punk` | 16×16 industrial cityscape | CC0 | [GiMiCkO Industrial Punk](https://gimicko.itch.io/industrial-punk) |
| `tiles/omniclause-1bit-scifi` | 1-bit sci-fi tiles + anims | CC0 | [Omniclause 1-Bit Sci-Fi](https://omniclause.itch.io/1-bit-sci-fi) |
| `tiles/0x72-industrial` | 16×16 industrial / robots | CC0 | [0x72 Industrial](https://0x72.itch.io/16x16-industrial-tileset) (v1 + v2) |
| `tiles/kenney-platformer-industrial` | Industrial platformer tiles | CC0 | [OGA Platformer Pack Industrial](https://opengameart.org/content/platformer-pack-industrial-100) |
| `tiles/rubberduck-factory` | Factory / pipe tilesheet | CC0 | [OGA factory tileset](https://opengameart.org/content/factory-tileset) |
| `tiles/tebruno-industrial` | 64×64 concrete + boxes | CC0 | [Industrial TilePack](https://opengameart.org/content/industrial-tilepack) |
| `tiles/coldcoffee-factory` | Large factory tiles (150px) | CC0 | [Factory tileset](https://opengameart.org/content/factory-tileset-0) |
| `tiles/fuzzywuzzie-bunker-office` | Bunker office tiles | CC0 | [Bunker Office Tiles](https://opengameart.org/content/bunker-office-tiles) |
| `tiles/spring-industrial-mine` | 32×32 mine / industrial | CC0 | [Industrial Mine Tileset](https://opengameart.org/content/industrial-mine-tileset) |
| `tiles/kenney-roguelike-cave` | Underground cave/mine | CC0 | Roguelike Caves & Dungeons (OGA / TEMP) |
| `tiles/industrial` | Index / browse mirrors | CC0 | Points at dedicated packs above |

## Restricted (not CC0)

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `restricted/atomic-realm-industrial-free` | FREE collectibles sample | Attribution + **no redistribute** | **RESTRICTED** — see pack `LICENSE.md`. [Atomic Realm](https://atomicrealm.itch.io/industrial-assets) |

3D bunker kits: [`../models/CATALOG.md`](../models/CATALOG.md).

## UI icons

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `ui/kenney-game-icons` | HUD chrome (power, gear, warning, coin, …) | CC0 | Kenney Game Icons + Expansion ([OGA](https://opengameart.org/content/game-icons)) |
| `ui/kenney-pixel-ui` | Pixel UI panels / buttons / bars | CC0 | Kenney Pixel UI pack (see pack `SOURCE.md`) |
| `ui/oga-food-icons` | Food / drink / element icons | CC0 | CC0 Food Icons + Jetrel + Airos + Aldschutze elements |
| `ui/idylwild-inventory` | Scrap / metal / tools / food | CC0 | [Idylwild's Inventory](https://opengameart.org/content/idylwilds-inventory) (curated) |
| `ui/last100-hud-png` | 64×64 HUD-ready food/water/power/scrap | CC0 | Derived from packs above for The Last 100 |

## Kenney 2D packs (`kenney/`)

Fuller Kenney drops (not the small curated subsets under `ui/` / `props/` / `effects/`).

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `kenney/ui-pack` | Colorful buttons / panels / sliders | CC0 | PNG sprites from [UI Pack](https://opengameart.org/content/ui-pack) ([kenney.nl](https://kenney.nl/assets/ui-pack)) |
| `kenney/input-prompts` | Controller / KB-mouse glyphs | CC0 | Curated Keyboard & Mouse, Xbox Series, Generic, Touch, Flairs ([OGA](https://opengameart.org/content/input-prompts)) |
| `kenney/prototype-textures` | Greybox / grid prototype textures | CC0 | All PNG colors from [Prototype Textures](https://opengameart.org/content/prototype-textures) |
| `kenney/impact-sounds` | Impact SFX index | CC0 | **Metadata only** (no audio). Source: [kenney.nl/impact-sounds](https://kenney.nl/assets/impact-sounds) |

Particle Pack is already curated under `effects/kenney-particles` — not re-vendored here.

## Kenney 3D kits (`runtime/assets/models/kenney/`)

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `models/kenney/factory-kit` | Industrial / conveyor / machines | CC0 | All GLB + Previews ([OGA](https://opengameart.org/content/factory-kit)) |
| `models/kenney/modular-space-kit` | Sci-fi station modules | CC0 | All GLB + Previews ([OGA](https://opengameart.org/content/modular-space-kit)) |
| `models/kenney/nature-kit` | Trees / rocks / plants subset | CC0 | ~90 priority GLB + Side PNGs ([OGA](https://opengameart.org/content/nature-kit)) |

## Effects / VFX

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `effects/kenney-particles` | Smoke, spark, fire, star, slash | CC0 | Curated from Kenney Particle Pack ([OGA](https://opengameart.org/content/particle-pack-80-sprites)) |
| `effects/kenney-smoke-flash` | Dense smoke + flash frames | CC0 | Curated from Kenney Smoke Particle Assets + tank smoke |

## OpenGameArt CC0 loot (`oga/`)

Bulk free CC0 packs for engine reuse (UI, fonts, effects, items, dungeon tiles, craft icons). Each folder has `SOURCE.md` + `License.txt`. (Kenney UI Pack lives under `kenney/ui-pack` — not duplicated here.)

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `oga/kenney-tiny-dungeon` | Dungeon tiles, items, characters | CC0 | [Tiny Dungeon](https://opengameart.org/content/tiny-dungeon) |
| `oga/owlish-rpg-ui` | RPG status/element/item UI icons | CC0 | [RPG UI Icons](https://opengameart.org/content/rpg-ui-icons) |
| `oga/buch-ui-pieces` | Pixel HUD bars / UI pieces | CC0 | [UI pieces](https://opengameart.org/content/ui-pieces) |
| `oga/tinyrpg-font-kit` | Pixel RPG fonts (TTF + PNG) | CC0 | [Tiny RPG Font Kit II](https://opengameart.org/content/tiny-rpg-font-kit-ii) |
| `oga/codemanu-pixel-fx` | Pixel VFX (100×100 frames) | CC0 | [Free Pixel Effects Pack](https://opengameart.org/content/free-pixel-effects-pack) |
| `oga/rubberduck-2d-fx` | Magic/fire/glow/spark effects | CC0 | [5x special effects](https://opengameart.org/content/5x-special-effects-2d) |
| `oga/kit-rpg-items` | RPG items, potions, crafting | CC0 | [2D RPG Item Icons](https://opengameart.org/content/2d-rpg-item-icons) |
| `oga/sevensoul-496-icons` | Medieval/fantasy craft & item icons | CC0 | [496 RPG icons](https://opengameart.org/content/496-pixel-art-icons-for-medievalfantasy-rpg) |
| `oga/stealthix-16x16-icons` | 16×16 RPG item/craft sheet | CC0 | [16x16 RPG Icon Pack](https://opengameart.org/content/16x16-rpg-icon-pack) |
| `oga/blarumyrran-chests` | Treasure chests 16/32 | CC0 | [Treasure chests](https://opengameart.org/content/treasure-chests-32x32-and-16x16) |
| `oga/bonsai-gold-treasure` | Gold/treasure 16×16 icons | CC0 | [Gold treasure icons](https://opengameart.org/content/gold-treasure-icons-16x16) |
| `oga/enyph-dungeon-32` | 32×32 dungeon tileset | CC0 | [Dungeon Tileset 32x32](https://opengameart.org/content/dungeon-tileset-32x32) |
| `oga/puny-dungeon` | 16×16 dungeon tiles + traps | CC0 | [Puny Dungeon](https://opengameart.org/content/16x16-puny-dungeon-tileset) |

## The Last 100 mirrors

Presentation subset copied into the Godot project:

- `games/the-last-100/godot/assets/ui/icons/icon_{food,water,power,scrap}.png`
- `games/the-last-100/godot/assets/effects/` (smoke/spark/fire textures)
- `games/the-last-100/godot/assets/props/` (crate + barrel samples)
- `games/the-last-100/godot/assets/tiles/` (factory + mine + industrial sheets)

HUD scenes prefer the PNG food/water/power icons; original SVGs remain beside them.

## Re-fetch

Recorded download URLs: `tools/fetch-sprite-packs.ps1` (character + prop/UI/effect + Kenney + industrial + `oga/` sections).  
Itch free-download notes: `runtime/assets/sprites/tiles/SOURCE.md` and `runtime/assets/models/ITCH_DOWNLOAD_NOTES.md`.

## Rewards and achievements

| Pack id | Role | License | Notes |
| --- | --- | --- | --- |
| `kenney/medals` | Nine flat medal icons | CC0 | [Kenney Medals](https://kenney.nl/assets/medals), curated PNG subset |
