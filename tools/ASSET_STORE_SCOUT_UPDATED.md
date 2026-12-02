# Godot Asset Store scout — updated_desc (2026-12-02)

Source browse: [store search `sort=updated_desc`](https://store.godotengine.org/search/?sort=updated_desc) + CC0-focused follow-ups (UI / audio / shaders / 2D effects / tools).

**Policy reminder:** commercial ship ⇒ **CC0-only** art/audio in runtime; MIT plugins = adopt-dev-only with NOTE. Prefer small packs; no login downloads; skip AI-restricted / unclear / conflicting licenses.

## Already covered (other agents / prior loot) — do not re-vendor

| Asset | Note path / location |
| --- | --- |
| Patient Bus | `tools/patient-bus-NOTE.md` |
| CrossIndie Ads | `tools/crossindie-ads-NOTE.md` |
| APOLLO Modular Space Station | `tools/apollo-collection-01-NOTE.md`, `tools/SPACE_SPINOFF.md` |
| Character creators | `tools/character-creator-NOTE.md` |
| FrameGauge / CrabbyConsole / Phantom Console | `tools/*-NOTE.md` |
| Free Pixel Effects, Mechanized Magic UI, Ability Icons, Space Worm GUI, Playful Inputs | `runtime/assets/sprites/…` + `GODOT_ASSET_STORE_NOTES.md` |
| KayKit / Kenney / Quaternius 3D + industrial tiles | `LICENSE_INDEX.md` |
| Fire-extinguisher / bedroom / desk / modern-interior GAS props | `_tmp_gas_props/` + models loot (3D props agent) |

## Shortlist (~15)

| # | Title | URL | License | Godot | Fit | Decision |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Free Pixel Loops (cs5475) | https://store.godotengine.org/asset/cs5475/free-pixel-loops/ | **CC0** (zip LICENSE OK); store “Uses AI” = procedural code assist | 4.3+ | Last100 fire/smoke/aura loops | **loot-now** → `sprites/effects/cs5475-free-pixel-loops/` |
| 2 | Universal Transition Shader (Cashew OldDew) | https://store.godotengine.org/asset/cashew-olddew/universal-transition-shader/ | **CC0** (store) | 4.4+ | Engine / Last100 scene transitions | **loot-now** → `shaders/cashew-universal-transition/` |
| 3 | Pixel Planet Shader (fcidade) | https://store.godotengine.org/asset/fcidade/pixel-planet-godot-shader/ | **CC0** (zip LICENSE OK) | 4.6+ | Space-future menus/maps | **loot-now** → `shaders/fcidade-pixel-planet/` |
| 4 | Free Menu Sound Pack (Noah) | https://store.godotengine.org/asset/noah/menu-sound-pack/ | Store lists CC0; **zip `License.txt` = CC BY 4.0** | (audio) | Last100 / engine UI SFX | **skip** — license conflict; do not ship |
| 5 | Frequency Static Sound Effects (Bret Bernhoft) | https://store.godotengine.org/asset/bret-bernhoft/frequency-static-sound-effects/ | CC0 | (audio) | Last100 radio / space static | **adopt-later** — pack **~452 MB**; curated subset only if needed |
| 6 | Pixel Dither Shader (fcidade) | https://store.godotengine.org/asset/fcidade/pixel-dither-godot-shader/ | CC0 | 4.6+ | Engine retro post | **adopt-later** |
| 7 | Dockable Container (gilzoide) | https://store.godotengine.org/asset/gilzoide/dockable-container/ | CC0 | 4.1+ | Engine / studio UI tools | **adopt-later** |
| 8 | Lit – 2D Lighting Engine | https://store.godotengine.org/asset/fading-lantern-games/lit-2d-lighting-engine/ *(slug may vary)* | MIT | 4.x | Engine 2D light juice | **adopt-dev-only** (MIT) |
| 9 | Godot Asset Placer | https://store.godotengine.org/asset/roman-levinzon/godot-asset-placer/ | MIT | 4.x | Level-design tooling | **adopt-dev-only** (MIT) |
| 10 | Swift Inventory | https://store.godotengine.org/asset/blodyx/swift-inventory/ | MIT | 4.x | Prototype inventory | **adopt-dev-only** / likely overlap Last100 systems — low priority |
| 11 | FrameGauge | https://store.godotengine.org/asset/pft-studio/framegauge/ | MIT | 4.x | Perf HUD | **already covered** |
| 12 | Alstra Infinite low-poly starters (Appliances, Urban Man, Drones, …) | many under Alstra | **FAL** (not CC0) | 4.x | Props / chars | **skip** — not CC0 ship-safe |
| 13 | SHADOWS Horror Music Pack | https://store.godotengine.org/asset/ozone-interactive/shadows-horror-music-pack/ | CC BY 4.0 | (audio) | Mood | **skip** — attribution |
| 14 | Kipper Falcon Isometric Space / Cave 32×32 | kipper-falcon listings | Store CC0 but page forbids redistribute/resell | 2D | Space / bunker-ish | **skip** — unclear / conflicting terms |
| 15 | Casual UI Pack (dobo) | https://store.godotengine.org/asset/dobo/casual-ui-pack/ | CC0 | — | UI | **skip** — cartoony; already noted low bunker fit |
| — | Playful Inputs / Mechanized Magic / Space Worm / Ability Icons / Free Pixel Effects | (see GAS notes) | CC0 | — | UI/VFX | **already covered** |
| — | APOLLO Collection 01 | RBGamedesign | CC BY + AI flag | — | Space | **already covered** (adopt-later) |

## Vendored this pass

| Pack | Path | Size / notes |
| --- | --- | --- |
| Free Pixel Loops | `runtime/assets/sprites/effects/cs5475-free-pixel-loops/` | ~96 KB zip; 62 files (flames/smoke/auras) |
| Universal Transition Shader | `runtime/assets/shaders/cashew-universal-transition/` | `transition.gdshader` only |
| Pixel Planet Shader | `runtime/assets/shaders/fcidade-pixel-planet/` | shader + LICENSE + README (demo scenes omitted) |

Temp downloads (not for commit): `_tmp_gas_scout/` (may include skipped Noah zip for license audit).

## LICENSE_INDEX

Rows added for the three loot paths above. Noah menu pack intentionally **not** indexed as shippable.

## Next passes (optional)

1. Curate a tiny CC0 static/radio subset if Frequency Static is needed (do not dump 452 MB).
2. Pixel Dither + Dockable Container when engine chrome needs them.
3. Re-check Noah menu pack only if author republishes with matching CC0 in-zip.
