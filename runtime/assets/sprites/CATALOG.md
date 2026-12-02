# Shared sprite catalog (props / UI / effects)

Engine-shared **non-character** packs under `runtime/assets/sprites/`. All vendored packs are **CC0-1.0** (see each `License.txt` + `SOURCE.md`). Attribution is welcome, not required.

Character packs remain in [`characters/CATALOG.md`](characters/CATALOG.md).
3D Kenney kits live under [`runtime/assets/models/kenney/`](../models/kenney/).

## Props

| Pack id | Role | Notes |
| --- | --- | --- |
| `props/kenney-topdown-obstacles` | Barrels, oil, sandbags | Curated from Kenney Top-down Tanks ([OGA](https://opengameart.org/content/topdown-tanks)) |
| `props/kenney-platformer-boxes` | Crate/box tiles | Curated from Kenney Platformer Art Complete Pack ([OGA](https://opengameart.org/content/platformer-art-complete-pack-often-updated)) |

## UI icons

| Pack id | Role | Notes |
| --- | --- | --- |
| `ui/kenney-game-icons` | HUD chrome (power, gear, warning, coin, …) | Kenney Game Icons + Expansion ([OGA](https://opengameart.org/content/game-icons)) |
| `ui/kenney-pixel-ui` | Pixel UI panels / buttons / bars | Kenney Pixel UI pack (see pack `SOURCE.md`) |
| `ui/oga-food-icons` | Food / drink / element icons | CC0 Food Icons + Jetrel + Airos + Aldschutze elements |
| `ui/idylwild-inventory` | Scrap / metal / tools / food | [Idylwild's Inventory](https://opengameart.org/content/idylwilds-inventory) (curated) |
| `ui/last100-hud-png` | 64×64 HUD-ready food/water/power/scrap | Derived from packs above for The Last 100 |

## Kenney 2D packs (`kenney/`)

Fuller Kenney drops (not the small curated subsets under `ui/` / `props/` / `effects/`).

| Pack id | Role | Notes |
| --- | --- | --- |
| `kenney/ui-pack` | Colorful buttons / panels / sliders | PNG sprites from [UI Pack](https://opengameart.org/content/ui-pack) ([kenney.nl](https://kenney.nl/assets/ui-pack)) |
| `kenney/input-prompts` | Controller / KB-mouse glyphs | Curated Keyboard & Mouse, Xbox Series, Generic, Touch, Flairs ([OGA](https://opengameart.org/content/input-prompts)) |
| `kenney/prototype-textures` | Greybox / grid prototype textures | All PNG colors from [Prototype Textures](https://opengameart.org/content/prototype-textures) |
| `kenney/impact-sounds` | Impact SFX index | **Metadata only** (no audio). Source: [kenney.nl/impact-sounds](https://kenney.nl/assets/impact-sounds) |

Particle Pack is already curated under `effects/kenney-particles` — not re-vendored here.

## Kenney 3D kits (`runtime/assets/models/kenney/`)

| Pack id | Role | Notes |
| --- | --- | --- |
| `models/kenney/factory-kit` | Industrial / conveyor / machines | All GLB + Previews ([OGA](https://opengameart.org/content/factory-kit)) |
| `models/kenney/modular-space-kit` | Sci-fi station modules | All GLB + Previews ([OGA](https://opengameart.org/content/modular-space-kit)) |
| `models/kenney/nature-kit` | Trees / rocks / plants subset | ~90 priority GLB + Side PNGs ([OGA](https://opengameart.org/content/nature-kit)) |

## Effects / VFX

| Pack id | Role | Notes |
| --- | --- | --- |
| `effects/kenney-particles` | Smoke, spark, fire, star, slash | Curated from Kenney Particle Pack ([OGA](https://opengameart.org/content/particle-pack-80-sprites)) |
| `effects/kenney-smoke-flash` | Dense smoke + flash frames | Curated from Kenney Smoke Particle Assets + tank smoke |

## The Last 100 mirrors

Presentation subset copied into the Godot project:

- `games/the-last-100/godot/assets/ui/icons/icon_{food,water,power,scrap}.png`
- `games/the-last-100/godot/assets/effects/` (smoke/spark/fire textures)
- `games/the-last-100/godot/assets/props/` (crate + barrel samples)

HUD scenes prefer the PNG food/water/power icons; original SVGs remain beside them.

## Re-fetch

Recorded download URLs: `tools/fetch-sprite-packs.ps1` (character + prop/UI/effect + Kenney loot sections).
