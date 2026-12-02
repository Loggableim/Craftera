# Godot Asset Store scout — updated_desc (2026-12-02)

Source browse: [store.godotengine.org/search/?sort=updated_desc](https://store.godotengine.org/search/?sort=updated_desc)  
Follow-up: CC0 zip downloads unstable (process crash / exit `4294967295`); **loot-now deferred**. This pass = shortlist + decisions only. No new vendored packs; `LICENSE_INDEX` unchanged.

**Ship policy reminder:** commercial runtime art/audio ⇒ **CC0 only**. MIT plugins ⇒ adopt-dev-only with NOTE. Skip AI-restricted / unclear / non-CC0 for ship.

---

## Already covered (do not re-loot)

| Asset / topic | Status |
| --- | --- |
| Patient Bus | already covered → `tools/patient-bus-NOTE.md` (skip) |
| CrossIndie Ads | already covered → `tools/crossindie-ads-NOTE.md` |
| APOLLO Modular Space Station | already covered → `tools/apollo-collection-01-NOTE.md`, `tools/SPACE_SPINOFF.md` |
| Character creators / pipeline | already covered → `tools/character-creator-NOTE.md`, Last100 pipeline note |
| FrameGauge / CrabbyConsole / Phantom Console | already covered → `tools/*-NOTE.md` |
| Free Pixel Effects, Mechanized Magic UI, Ability Icons, Space Worm GUI, Playful Inputs | already covered → vendored under `runtime/assets/sprites/` (see `GODOT_ASSET_STORE_NOTES.md`) |
| Quaternius / Kenney / KayKit bunker+space 3D | already covered → `runtime/assets/models/` |
| 3D props salvage (fire extinguisher, desk, bedroom, modern interior) | already covered → other agent / `_tmp_gas_props` + models loot |
| #audio engine+game / fire maintenance / kernel / cinematics unhook | already covered by other agents — do not thrash |

---

## Shortlist (~15)

| # | Title | URL | License | Godot | Fit | Decision |
| --- | ---: | --- | --- | --- | --- | --- |
| 1 | Free Menu Sound Pack (Noah) | https://store.godotengine.org/asset/noah/menu-sound-pack/ | **CC0 1.0** | any (audio pack; no min listed) | Last100 + engine UI SFX | **loot-now** (deferred — download crash; ~3.8 MB) |
| 2 | Free Pixel Loops (cs5475) | https://store.godotengine.org/asset/cs5475/free-pixel-loops/ | **CC0 1.0** | ≥4.3 | Last100 fire/smoke/steam loops | **loot-now** (deferred). Store “Uses AI” = procedural code assist, same family as already-shipped Free Pixel Effects |
| 3 | Universal Transition Shader (Cashew OldDew) | https://store.godotengine.org/asset/cashew-olddew/universal-transition-shader/ | **CC0 1.0** | ≥4.4 | Engine + Last100 scene wipes | **loot-now** (deferred — tiny ~2 KB zip) |
| 4 | Pixel Planet Shader (Francisco Cidade) | https://store.godotengine.org/asset/fcidade/pixel-planet-godot-shader/ | **CC0 1.0** | ≥4.6 | Space / APOLLO path menus | **loot-now** (deferred — ~11.5 KB) |
| 5 | Pixel Dither Shader (Francisco Cidade) | https://store.godotengine.org/asset/fcidade/pixel-dither-godot-shader/ | **CC0 1.0** | ≥4.6 | Engine retro look / Last100 juice | **adopt-later** |
| 6 | Dockable Container (gilzoide) | https://store.godotengine.org/asset/gilzoide/dockable-container/ | **CC0 1.0** | ≥4.1 | Engine / studio tooling UI | **adopt-later** |
| 7 | Frequency Static Sound Effects (Bret Bernhoft) | https://store.godotengine.org/asset/bret-bernhoft/frequency-static-sound-effects/ | **CC0 1.0** | any | Last100 radio + space static | **adopt-later** — full zip **~452 MB**; curated subset only if needed |
| 8 | Lit — 2D Lighting Engine | https://store.godotengine.org/asset/fading-lantern-games/lit/ *(confirm slug)* | **MIT** | 4.x | Engine 2D light scale | **adopt-later** (dev-only NOTE if adopted) |
| 9 | Godot Asset Placer | https://store.godotengine.org/asset/roman-levinzon/godot-asset-placer/ *(confirm)* | **MIT** | 4.x | Engine level dress | **adopt-later** (dev-only) |
| 10 | Swift Inventory | https://store.godotengine.org/asset/blodyx/swift-inventory/ | **MIT** | 4.x | Overlaps Last100 inventory work | **skip** |
| 11 | Casual UI Pack (dobo) | https://store.godotengine.org/asset/dobo/casual-ui-pack/ | **CC0 1.0** | — | Low bunker fit (cartoony) | **skip** (prior notes) |
| 12 | Alstra Infinite low-poly starters (Appliances, Urban Man, Drones, …) | many under Alstra Infinite | **FAL** (not CC0) | 4.x | Props / chars | **skip** for ship — unclear vs CC0 policy |
| 13 | SHADOWS — Horror Music Pack | https://store.godotengine.org/asset/ozone-interactive/shadows-horror-music-pack/ | **CC BY 4.0** | — | Atmosphere | **skip** (attribution) |
| 14 | Kipper Falcon Isometric Space / Cave 32×32 | space + cave listings | Listed CC0 but text forbids redistribute | — | Space / cave tiles | **skip** — license conflict / unclear |
| 15 | FrameGauge / Patient Bus / APOLLO / CrossIndie / Playful Inputs / Mechanized Magic / Space Worm / Free Pixel Effects | (see already covered) | MIT / CC BY / CC0 | — | — | **already covered** |

---

## Loot-now queue (deferred — do not vendor this commit)

When downloads are reliable again (prefer `curl -L` to a fresh `_tmp_gas_scout*` dir; avoid overlapping writers):

1. **noah/menu-sound-pack** → `runtime/assets/audio/noah-menu-sound-pack/` (+ `SOURCE.md`, LICENSE_INDEX row). Prefer WAV subset if zip duplicates mp3+wav.
2. **cs5475/free-pixel-loops** → `runtime/assets/sprites/effects/cs5475-free-pixel-loops/` (mirror Effects vendoring). High value for Slice A fire/smoke presentation.
3. **cashew-olddew/universal-transition-shader** → `runtime/assets/shaders/universal-transition/` (or `sprites/shaders/…` if that convention wins).
4. Optional 4th if still tiny: **fcidade/pixel-planet-godot-shader** → `runtime/assets/shaders/pixel-planet/` for space spin-off menus.

Partial local artifact observed (not committed): `_tmp_gas_scout2/noah-menu-sound-pack.zip` (~3.8 MB) — treat as disposable temp until a clean loot pass.

---

## Updated feed noise (skim)

Top of `updated_desc` was dominated by **MIT tools** (horizOn SDK, BBString, Lit, FrameGauge, Stele, InkForGodot, Asset Placer, PostgreSQL, Scalable Vector Shapes) and **Alstra FAL** free 3D starters — low ship value under CC0-only art/audio policy. Filter by license checkbox on the store UI was unreliable in automation; CC0 candidates were confirmed via individual listing pages + search.

---

## Vendored this pass

**None** (loot deferred after download crashes).

## Commits expected

- This report only: `tools/ASSET_STORE_SCOUT_UPDATED.md`
- No push
