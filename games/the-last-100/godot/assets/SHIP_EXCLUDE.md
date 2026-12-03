# The Last 100 — exclude-from-ship (CC0 commercial)

Commercial ship binary / store APK may only include **CC0 1.0** (or public-domain equivalent / project-original dedicated CC0) presentation art. This file is the exclude-from-ship mechanism: do **not** delete large trees; keep them for adopt-dev / review, but keep them out of release exports.

Engine index: `runtime/assets/LICENSE_INDEX.md`. Presentation catalog: `ASSET_INDEX.md`.

## Export filter (Android release)

Debug preset may still pack everything for on-device playtests. Before a commercial / store export, set `exclude_filter` on the release preset (or tighten the Android preset) to at least:

```text
assets/cinematics/*,assets/bunker/rooms/room_*_panel.jpg,assets/bunker/rooms/tex_*.jpg
```

Narrower legacy filter (archives only) remains on the Android debug preset; prefer the full filter above for store builds once debug playtests no longer need on-disk review masters.

Current Android debug preset (`export_presets.cfg`) excludes unused AI archive globs **and** unhooked cinematic / unclear room JPG globs so Slice A no longer packs them by default:

```text
assets/cinematics/*,assets/bunker/rooms/room_*_panel.jpg,assets/bunker/rooms/tex_*.jpg
```

## Ship-safe (CC0 / project-original)

| Path | License | Notes |
| --- | --- | --- |
| `props/3d/{kaykit,kaykit-furniture,kenney-factory,quaternius-scifi,arishdev}/` | CC0 | Curated mirrors of runtime models |
| `bunker/rooms/industrial/` | CC0 | Kenney / 0x72 / tebruno / rubberduck — verified 2026-12-02 |
| `bunker/textures/tex_industrial_tiles.png` | CC0 | Byte-identical to tebruno `Industrial-TileSheet.png` |
| `bunker/textures/tex_factory_tileset.png` | CC0 | Byte-identical to rubberduck `factory_tileset.png` |
| `bunker/textures/kenney_factory_variation-a.png` | CC0 | Kenney Factory Kit |
| `tiles/` | CC0 | rubberduck / tebruno / spring-industrial-mine mirrors |
| `effects/` + `fx/particles/` + `effects/cs5475/` | CC0 | Kenney particles + GAS cs5475 |
| `ui/brand/` | Project original / CC0 | `_gen_logo.py` |
| `ui/icons/*.svg`, `ui/frames/` | Project original / CC0 | Flat HUD kit |
| `ui/loot-icons/`, `ui/hud-icons/` | CC0 | Idylwild + Kenney game icons |
| `characters/kenney/` | CC0 | Kenney toon + platformer poses for founding crew / bunker stand-ins |
| `loot/items/` | Project original / CC0 | Procedural PIL via `_gen_item_sprites.py` (not third-party / not generative-AI image packs) |

## EXCLUDE — confirmed AI / unused (do not ship)

| Path | Why | Runtime? |
| --- | --- | --- |
| `cinematics/intro-bunker.mp4` / `.ogv` | Archived AI intro masters | **Unhooked** — unused (`USE_REVIEW_VIDEO=false`) |
| `cinematics/intro-sealing-review.mp4` | AI image-to-video review candidate | **Unhooked** — gated off |
| `cinematics/intro-sealing.ogv` | Theora of AI review clip | **Unhooked** — gated off; path string only |
| `cinematics/*.mp4` (all MP4 masters under assets) | Design copies / AI clips | **Unhooked** — not scene-loaded |

## EXCLUDE — on disk, presentation-unhooked (2026-12-02)

Kept for adopt-dev / review; **not** referenced by Slice A scenes or materials. Safe to export-exclude.

| Path | Why | Was wired | Slice A now |
| --- | --- | --- | --- |
| `cinematics/ASSET_CINEMATIC_ATTACK.ogv` (+ `.mp4`) | Image-to-video from attack still | `attack_interstitial` Theora | **Unhooked** — solid ColorRect; no video play |
| `cinematics/attack-approach.jpg` / `ASSET_CINEMATIC_ATTACK_STILL.jpg` | Attack mood still | Attack interstitial | **Unhooked** — solid panel |
| `cinematics/ASSET_CINEMATIC_MAIN_MENU_HERO.jpg` | Main-menu hero still | `main_menu` | **Unhooked** — solid charcoal + CC0 logo |
| `cinematics/ASSET_CINEMATIC_VICTORY.jpg` | Victory mood | `victory` | **Unhooked** — solid panel |
| `cinematics/ASSET_CINEMATIC_GAME_OVER.jpg` | Game-over mood | `game_over` | **Unhooked** — solid panel |
| `cinematics/intro/*.jpg` | Intro still plates | `intro` Tween plates | **Unhooked** — solid ColorRect beats |
| `cinematics/ASSET_CINEMATIC_REFUGEE_AT_DOOR.jpg` / `HYDROPONICS.jpg` | Mood plates; never scene-wired | No | Still on disk only |
| `bunker/rooms/room_*_panel.jpg` | Style-matched mood art | Never scene-wired (targets only) | On disk / export-excluded |
| `bunker/rooms/tex_*.jpg` (concrete / steel / rock / hydro) | Unclear albedo JPGs | Materials | **Replaced** — materials use CC0 `bunker/textures/*` or solid albedo |
| `design/mockups/` (outside this folder) | Direction plates only — never pack into APK | No (not under `godot/`) | Unchanged |

**Commercial-ship blocker status:** Slice A presentation runtime no longer depends on the rows above. Residual risk is re-wiring them, enabling `USE_REVIEW_VIDEO`, or packing them by mistake without the export filter.

## EXCLUDE — restricted / non-CC0 (not under this Godot tree)

| Path | License | Notes |
| --- | --- | --- |
| `runtime/assets/sprites/restricted/atomic-realm-industrial-free/` | Custom — attribution + **no redistribute** | Must never be copied into `godot/assets/` or release PCK |
| `tools/framegauge-NOTE.md` | MIT | adopt-dev-only; not vendored |
| `tools/crabbyconsole-NOTE.md` | MIT/Apache-2.0 | skipped; not vendored |
| `tools/phantomconsole-NOTE.md` | (eval skip) | skipped; not vendored |
| `tools/character-creator-NOTE.md` | Grumoth MIT code / unclear art; LordVasilescu proprietary | **skip** both; Slice A uses Kenney CC0 Bewohner portraits — never vendor either proprietary tree |

## Policy reminder

- UAL / GAS packs already vendored under runtime are CC0 — OK for shared library + curated game mirrors.
- Do not vendor MIT/CC-BY addons into `runtime/assets/` or enable them on release Android exports.
- Prefer index + this NOTE over deleting third-party trees.
