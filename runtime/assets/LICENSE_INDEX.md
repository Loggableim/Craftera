# Engine asset license index

Canonical license/attribution table for packs under `runtime/assets/`.
Games must check this index before shipping art; do not vendor packs that are missing from here.

> **Note for maintainers / sibling loot agents:** Re-scan `runtime/assets/**/SOURCE.md` and amend this index (and commit) when new packs land. This snapshot was generated while sibling agents were still looting — treat row count as provisional until looting settles.

Per-pack detail lives in each pack’s `SOURCE.md` + `License.txt`. Shared legal text: `sprites/LICENSE/`, `models/LICENSE/`.

| Pack path | License | Attribution required? | Source URL | Usable commercially? | Notes |
| --- | --- | --- | --- | --- | --- |
| `sprites/characters/fry-hero` | CC0 1.0 | No (welcome) | https://opengameart.org/content/hero-character-sprite-sheet | Yes | Author: Fry. Top-down 4-dir hero sheets. |
| `sprites/characters/kenney-platformer` | CC0 1.0 | No (welcome) | https://opengameart.org/content/platformer-characters-1-5-characters | Yes | Author: Kenney. Player / Adventurer / Soldier poses only. |
| `sprites/characters/kenney-toon` | CC0 1.0 | No (welcome) | https://opengameart.org/content/toon-characters-1 | Yes | Author: Kenney. Male/Female adventurer poses + tilesheets. |
| `sprites/characters/rgsdev-square` | CC0 1.0 | No (welcome) | https://opengameart.org/content/hand-drawn-square-characters-animated-8-directions-top-down-free-cc0 | Yes | Author: rgsdev. Hero + Base, 128×128, 8 directions. |
| `sprites/characters/tbbk-hero-swordsman` | CC0 1.0 | No (welcome) | https://opengameart.org/content/hero-swordsman | Yes | Author: tbbk. Attribution optional: “Hero Swordsman by tbbk (opengameart.org)”. |
| `sprites/effects/kenney-particles` | CC0 1.0 | No (welcome) | https://opengameart.org/content/particle-pack-80-sprites | Yes | Author: Kenney. Curated smoke/spark/fire subset; full pack not vendored. |
| `sprites/effects/kenney-smoke-flash` | CC0 1.0 | No (welcome) | https://opengameart.org/content/smoke-particle-assets | Yes | Author: Kenney. Also uses top-down tank smoke frames; sparse subset only. |
| `sprites/loot-items` | Original (repo) | No | (generated for Craftera; catalog `games/the-last-100/content/loot-items.json`) | Yes | Industrial-miniature loot icons for Craftera games; use freely in-repo. |
| `sprites/props/kenney-platformer-boxes` | CC0 1.0 | No (welcome) | https://opengameart.org/content/platformer-art-complete-pack-often-updated | Yes | Author: Kenney. Curated crate/box tiles only. |
| `sprites/props/kenney-topdown-obstacles` | CC0 1.0 | No (welcome) | https://opengameart.org/content/topdown-tanks | Yes | Author: Kenney. Curated barrels/oil/sandbags; tanks/roads omitted. |
| `sprites/ui/idylwild-inventory` | CC0 1.0 | No (welcome) | https://opengameart.org/content/idylwilds-inventory | Yes | Author: Idylwild. Curated 32×32 scrap/metal/food/tools icons. |
| `sprites/ui/kenney-game-icons` | CC0 1.0 | No (welcome) | https://opengameart.org/content/game-icons | Yes | Author: Kenney. Also expansion pack; small HUD chrome subset. |
| `sprites/ui/kenney-pixel-ui` | CC0 1.0 | No (welcome) | https://kenney.nl/assets/pixel-ui-pack | Yes | Author: Kenney. OGA mirror: https://opengameart.org/content/pixel-ui-pack-750-assets. See `sprites/LICENSE/kenney-pixel-ui.txt`. |
| `sprites/ui/last100-hud-png` | CC0 1.0 (derived) | No (welcome) | (derived from `oga-food-icons`, `kenney-game-icons`, `idylwild-inventory`) | Yes | 64×64 HUD PNGs for The Last 100; upstream packs are CC0. |
| `sprites/ui/oga-food-icons` | CC0 1.0 | No (welcome) | https://opengameart.org/content/cc0-food-icons | Yes | Aggregated CC0 food/drink/element icons (AntumDeluge / Jetrel / Airos / Aldschutze). Curated handful only. |

**Row count:** 15 packs (from `sprites/**/SOURCE.md` at index time).

## Restricted / non-CC0 policy

Do **not** add packs that require mandatory attribution, share-alike, non-commercial clauses, or paid licenses into `runtime/assets/` unless:

1. The pack is listed here with `Attribution required? = Yes` (or clearer restriction notes), and
2. Shipping games that use it keep credits/attribution in their own credits screen / README.

Prefer **CC0** for the shared engine library so every Craftera game can ship commercially without per-title credit plumbing.

## Empty / reserved trees

| Path | Status |
| --- | --- |
| `models/` | Reserved for 3D packs; `models/LICENSE/` ready. No vendored models yet. |
| `sprites/LICENSE/` | Shared CC0 text (`CC0-1.0.txt`) + pack-specific excerpts. |
