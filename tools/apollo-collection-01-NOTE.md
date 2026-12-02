# APOLLO – Modular Space Station Collection 01 — evaluation note

**Verdict:** adopt-later · **License:** CC BY 4.0 (art/textures/docs) + MIT (scripts) · **Vendored:** no  
**Status date:** 2026-12-02  
**Not for THE LAST 100 Slice A** — bunker/survival only; this pack is a **future space spin-off / engine capability** candidate.

## Store facts

| Field | Value |
| --- | --- |
| Store | https://store.godotengine.org/asset/rbgamedesign/apollo-collection-01/ |
| Author | RBGamedesign (Rayboon GameDesign) |
| itch | https://rbgamedesign.itch.io/ (BLEND sources + demo video also free) |
| Price | Permanently free (~271.74 MB Godot Edition zip) |
| Download (no login) | https://store.godotengine.org/asset/rbgamedesign/apollo-collection-01/download/8877/ |
| Godot | **4.7.2 only** (min = max on store listing); Compatibility renderer tested |
| Type | Project (GLBs + textures + runnable demo: `scenes/station_demo.tscn`, builder `scenes/main.tscn`) |
| Contents | 66 GLB variants (16 standard / 22 room-corridor-airlock-roof-HUB / 28 furnishings); 6 furnished rooms; 20-module example station; collisions; doors/roofs via scripts |
| AI flag | **Yes** — “This Item Uses AI”; models/textures/scripts/docs developed with ChatGPT + Work assistance |

## Why not adopt / adopt-curated now

Commercial ship default for Craftera / The Last 100 shared library: **CC0-only** art in `runtime/assets/` ship paths and release binaries (`runtime/assets/LICENSE_INDEX.md`).

- Art is **CC BY 4.0** → mandatory attribution + license link + modification notice. Not CC0.
- Pack is **AI-assisted** (store disclosure) — product may want explicit marketing/credits policy before shipping.
- **271 MB** full project dump; bunker Slice A has no station levels.
- Locked listing to Godot **4.7.2**; GLBs themselves are engine-portable, but demo/builder scripts assume that project.

Prefer already-vendored **CC0** space modules for any near-term engine demos:

- `runtime/assets/models/kenney/modular-space-kit/`
- `runtime/assets/models/kaykit/space-base-bits/` (+ compact mirror `models/kaykit-space/`)

## Rubric placement

| Verdict | Meaning |
| --- | --- |
| adopt | Ship-safe CC0 (or equivalent) into runtime |
| adopt-curated | Subset if license + fit clear |
| adopt-dev-only | Non-CC0 OK under `restricted/` for local prototyping only; never release PCK |
| **adopt-later** | **Revisit when a space spin-off starts; do not vendor yet** |
| skip | Never useful / unsafe |

## When to promote (future spin-off)

1. Product accepts **CC BY 4.0** credits + AI disclosure for that title (or replaces meshes with CC0).
2. Vendor under a **restricted** path only, e.g.  
   `runtime/assets/models/restricted/apollo-collection-01/`  
   (do **not** mix into CC0 catalogs or `games/the-last-100/godot/assets/`).
3. Keep LICENSE + attribution text from the zip; add `SOURCE.md` + `LICENSE.md` stating RESTRICTED / attribution required.
4. Index in `runtime/assets/LICENSE_INDEX.md` with a **RESTRICTED** note (same pattern as Atomic Realm).
5. Optional: thin GLB-only curated subset (omit Blender sources, demo scripts, `.godot/`) to cut size.
6. Wire a **space sandbox** project/scenes under something like `games/_shared/space-sandbox/` or a future `games/<spinoff>/` — never into Last 100 bunker scenes.

## How a future spin-off would use modular pieces

- Import GLBs as station kit pieces: corridors, airlocks, HUB, roofs, room shells, equipment props.
- Assemble levels by snapping modules (demo uses metres, Y-up, UV0); use Kenney/KayKit CC0 kits for ship-safe placeholders until APOLLO is cleared.
- Door/roof behaviour lives in pack **scripts** (MIT) — either keep MIT with notice in a spin-off `addons/` / scenes, or reimplement doors in-house and use GLBs only.
- Credit line (required if art ships):  
  `APOLLO Collection 01 by RBGamedesign (2026), CC BY 4.0` + license URL + note any modifications.

## Related notes

- Space spin-off overview: `tools/SPACE_SPINOFF.md`
- Prior skip row: `runtime/assets/sprites/GODOT_ASSET_STORE_NOTES.md`
