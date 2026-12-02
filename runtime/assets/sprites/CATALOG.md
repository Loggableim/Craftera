# Shared sprite catalog (props / UI / effects)

Engine-shared **non-character** packs under `runtime/assets/sprites/`. All vendored packs are **CC0-1.0** (see each `License.txt` + `SOURCE.md`). Attribution is welcome, not required.

Character packs remain in [`characters/CATALOG.md`](characters/CATALOG.md).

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

Recorded download URLs: `tools/fetch-sprite-packs.ps1` (character + prop/UI/effect sections).
