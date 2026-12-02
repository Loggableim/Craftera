# The Last 100 — exclude-from-ship (CC0 commercial)

Commercial ship binary / store APK may only include **CC0 1.0** (or public-domain equivalent / project-original dedicated CC0) presentation art. This file is the exclude-from-ship mechanism: do **not** delete large trees; keep them for adopt-dev / review, but keep them out of release exports.

Engine index: `runtime/assets/LICENSE_INDEX.md`. Presentation catalog: `ASSET_INDEX.md`.

## Export filter (Android release)

Debug preset may still pack everything for on-device playtests. Before a commercial / store export, set `exclude_filter` on the release preset (or tighten the Android preset) to at least:

```text
assets/cinematics/intro-bunker.*,assets/cinematics/intro-sealing*,assets/cinematics/*.mp4
```

Then also drop any path marked **EXCLUDE** below that is still referenced by a scene (replace the hook with CC0 / original art first, or the export will miss a dependency).

Current Android debug preset (`export_presets.cfg`) already excludes unused AI archive globs listed under **Confirmed AI / unused**.

## Ship-safe (CC0 / project-original)

| Path | License | Notes |
| --- | --- | --- |
| `props/3d/{kaykit,kaykit-furniture,kenney-factory,quaternius-scifi}/` | CC0 | Curated mirrors of runtime models |
| `bunker/rooms/industrial/` | CC0 | Kenney / 0x72 / tebruno / rubberduck — verified 2026-12-02 |
| `bunker/textures/tex_industrial_tiles.png` | CC0 | Byte-identical to tebruno `Industrial-TileSheet.png` |
| `bunker/textures/tex_factory_tileset.png` | CC0 | Byte-identical to rubberduck `factory_tileset.png` |
| `bunker/textures/kenney_factory_variation-a.png` | CC0 | Kenney Factory Kit |
| `tiles/` | CC0 | rubberduck / tebruno / spring-industrial-mine mirrors |
| `effects/` + `fx/particles/` + `effects/cs5475/` | CC0 | Kenney particles + GAS cs5475 |
| `ui/brand/` | Project original / CC0 | `_gen_logo.py` |
| `ui/icons/*.svg`, `ui/frames/` | Project original / CC0 | Flat HUD kit |
| `ui/loot-icons/`, `ui/hud-icons/` | CC0 | Idylwild + Kenney game icons |
| `loot/items/` | Project original / CC0 | Procedural PIL via `_gen_item_sprites.py` (not third-party / not generative-AI image packs) |

## EXCLUDE — confirmed AI / unused (do not ship)

| Path | Why |
| --- | --- |
| `cinematics/intro-bunker.mp4` / `.ogv` | Archived AI intro masters; unused (`USE_REVIEW_VIDEO=false`) |
| `cinematics/intro-sealing-review.mp4` | AI image-to-video review candidate |
| `cinematics/intro-sealing.ogv` | Theora of AI review clip; gated off |
| `cinematics/*.mp4` (all MP4 masters under assets) | Design copies / AI clips — Godot playback uses Theora or stills |

## EXCLUDE — wired AI / unclear provenance (replace before commercial ship)

| Path | Why | Wired? |
| --- | --- | --- |
| `cinematics/ASSET_CINEMATIC_ATTACK.ogv` (+ `.mp4`) | Documented image-to-video from attack still | Yes — `attack_interstitial` |
| `cinematics/attack-approach.jpg` / `ASSET_CINEMATIC_*`.jpg / `intro/*.jpg` | Mood plates; AI provenance not cleared for commercial CC0-only policy | Yes — main menu, intro, victory, game over, attack |
| `bunker/rooms/room_*_panel.jpg` + albedo JPGs | Style-matched mood art; provenance not CC0-pack-backed | Materials / optional panels |
| `design/mockups/` (outside this folder) | Direction plates only — never pack into APK | No (not under `godot/`) |

Until replaced with hand-authored / CC0 art: treat the **wired** rows as **commercial-ship blockers**. Presentation debug APK may still include them.

## EXCLUDE — restricted / non-CC0 (not under this Godot tree)

| Path | License | Notes |
| --- | --- | --- |
| `runtime/assets/sprites/restricted/atomic-realm-industrial-free/` | Custom — attribution + **no redistribute** | Must never be copied into `godot/assets/` or release PCK |
| `tools/framegauge-NOTE.md` | MIT | adopt-dev-only; not vendored |
| `tools/crabbyconsole-NOTE.md` | MIT/Apache-2.0 | skipped; not vendored |
| `tools/phantomconsole-NOTE.md` | (eval skip) | skipped; not vendored |
| `tools/character-creator-NOTE.md` | Grumoth MIT code / unclear art; LordVasilescu proprietary | **skip** both; in-house Bewohner ColorRect builder only — never vendor either tree |

## Policy reminder

- UAL / GAS packs already vendored under runtime are CC0 — OK for shared library + curated game mirrors.
- Do not vendor MIT/CC-BY addons into `runtime/assets/` or enable them on release Android exports.
- Prefer index + this NOTE over deleting third-party trees.
