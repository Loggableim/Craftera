# Character creator candidates — evaluation note (do not vendor)

**Status date:** 2026-12-02  
**Chosen path:** **in-house** Bewohner / crew appearance builder (CC0 procedural)  
**Vendored:** neither candidate

Upstream pipeline video (ideas only, no ship art): https://www.youtube.com/watch?v=HmVeYzCuMNs — sibling brief at `games/the-last-100/godot/tools/CHARACTER_MODEL_PIPELINE_NOTE.md` (`4120fdd`). Confirms Grumoth’s MakeHuman→Blender→Substance Godot **3.x** stack; does **not** change this skip/in-house license decision.

## Decision table

| Candidate | Verdict | Code license | Art / assets | Godot fit | Why |
| --- | --- | --- | --- | --- | --- |
| [Grumoth/godot-character-creator](https://github.com/Grumoth/godot-character-creator) | **skip** | MIT (© 2019 Enrique Gándara) | ~40 MB blend/GLB/JPG tree; **no separate CC0 art grant**; community raised MakeHuman-style provenance questions; treat meshes/textures as **not ship-cleared** | **3.2 only** (`config_version=4`); open “Update to Godot v4” issue unanswered; last push 2020 | Port cost + art hygiene kill Slice A adoption. MIT code could be adopt-dev-only *after* a 4.x rewrite **without** shipping its art — still not worth it vs in-house tokens. |
| [LordVasilescu/character-customizer-godot](https://github.com/LordVasilescu/character-customizer-godot) | **skip** | **Proprietary / view-only** (“All rights reserved… You may NOT copy, modify, merge, publish, distribute…”) | Proxy is code-built; optional Reallusion CC3/CC4 FBX excluded; generated Pillow textures still under the same proprietary LICENSE | **4.7 Forward+** (matches THE LAST 100) | Godot fit is excellent; **license forbids adoption**. Portfolio viewing only. |
| In-house (this repo) | **adopt** | Project / CC0 presentation | Procedural ColorRect + tone indices only — **no third-party character meshes** | Godot **4.7** presentation | Extends existing **main menu → crew → bunker** flow; stores looks on `Last100RunState.crewRoster` (`appliedToKernel` false). |

## Rubric (same family as Asset Store / tools NOTES)

| Verdict | Meaning here |
| --- | --- |
| adopt | Ship-safe enough for Slice A presentation path |
| adopt-curated | Could take a subset if license + CC0 art clear |
| adopt-dev-only | MIT/etc. code OK locally; never in release APK / `runtime/assets` |
| adopt-later | Revisit after Godot port / license / art clearance |
| skip | Do not vendor |

## Feature comparison (useful ideas only — do not copy restricted code)

| Need for Bewohner / founding crew | Grumoth | LordVasilescu | In-house Slice A |
| --- | --- | --- | --- |
| Full body blendshapes / hair meshes | Yes (3.x) | Face-focused + optional CC body | Deferred |
| Live face shaders / texture gen tooling | Partial | Yes (proprietary) | Deferred; optional later with **CC0** masks only |
| Procedural proxy with no external model | No (ships large MainCharacter) | Yes (but proprietary) | ColorRect swatch avatar |
| Crew budget / archetypes | No | No | Yes — existing founding-crew shell |
| Persist look JSON | Yes | Yes | `user://last100_run_state.json` → `crewRoster` |

## Ship hygiene

- Commercial ship: **CC0-only art** in runtime/ship paths (`games/the-last-100/godot/assets/SHIP_EXCLUDE.md`).
- Do **not** clone either repo under `godot/assets/`, `godot/addons/`, or `runtime/assets/`.
- MIT Grumoth code is legally redistributable with notice, but **its art is not CC0-cleared** → never put those textures/meshes on a ship path. Treat whole tree as **skip** for this project.
- LordVasilescu: **no rights to vendor** even for adopt-dev-only.

## Player path (chosen) — implemented presentation builder

1. Main menu → **Next — Crew builder / Founding crew**
2. Hire against **creation-point budget 100** (not gold): **generalist 8**, **expert 25**, **min 4**
3. Presets: scavenger 4×8=32 · mixed 2×25+6×8=98; Remove last refunds; **Seal roster (local)** persists `crewRoster`
4. Select a hire → **Bewohner look** edits name / role / skin·hair·eye tones (archetype locked at hire)
5. Optional desktop **Accept crew (sidecar)** still posts a founding template to Node
6. Next → Bunker cutaway

## Remaining Bewohner work

- Kernel / host resident records still lack appearance fields; wire later when recruitment/labor snapshots grow.
- Cutaway / dormitory still have no visible inhabitant sprites — needs a **CC0** 2D/2.5D silhouette set (Kenney-style or original).
- Sidecar Accept is still **template-based**; per-member roster + looks are not posted to Node yet.
- Full 3D face/body customizer deferred (no Grumoth art; no LordVasilescu code).
