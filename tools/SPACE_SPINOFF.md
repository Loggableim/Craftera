# Space spin-off / engine station capability (adopt-later)

**Status:** planning note only — **not** wired into THE LAST 100 bunker Slice A.  
Other agents own Last 100 presentation; do not thrash bunker scenes for station kits.

## Intent

Keep modular space-station art and sandbox wiring as an **engine capability** for a later spin-off (orbital / station management / sci-fi levels). Bunker survival stays the current product path.

## Ship-safe kits already in the engine (CC0)

Use these for any early prototypes or marketing that must stay CC0-clear:

| Path | Pack |
| --- | --- |
| `runtime/assets/models/kenney/modular-space-kit/` | Kenney Modular Space Kit (GLB) |
| `runtime/assets/models/kaykit/space-base-bits/` | KayKit Space Base Bits (curated glTF) |
| `runtime/assets/models/kaykit-space/` | Compact KayKit space presentation mirror |
| `runtime/assets/models/quaternius/modular-scifi-*` | Quaternius modular sci-fi walls/props (CC0 subsets) |
| `runtime/assets/shaders/fcidade-pixel-planet/` | **Pixel Planet** procedural shader (CC0) — menus/maps chrome; **not** wired into Last 100 |

Indexed in `runtime/assets/LICENSE_INDEX.md` / `runtime/assets/models/CATALOG.md`.

## APOLLO Collection 01 (deferred)

| | |
| --- | --- |
| Store | https://store.godotengine.org/asset/rbgamedesign/apollo-collection-01/ |
| Verdict | **adopt-later** (see `tools/apollo-collection-01-NOTE.md`) |
| License | **CC BY 4.0** art (+ MIT scripts) — **not** CC0 |
| Vendored | **No** (271 MB; attribution + AI flag) |
| Future path | `runtime/assets/models/restricted/apollo-collection-01/` only after product accepts CC BY + credits |

## Suggested sandbox layout (when spin-off starts)

```
games/_shared/space-sandbox/     # or games/<spinoff>/godot/
  project.godot
  scenes/smoke_station.tscn      # tiny load of 1–2 modules
  README.md

runtime/assets/models/
  kenney/modular-space-kit/      # CC0 — default ship path
  restricted/apollo-collection-01/  # only if cleared for that title
```

Do **not** copy restricted APOLLO meshes into `games/the-last-100/godot/assets/`.

## Wiring checklist (later)

1. Decide title license policy (CC0-only vs allow CC BY with credits).
2. If CC0-only: build with Kenney + KayKit + Quaternius only.
3. If CC BY allowed: download APOLLO zip → vendor under `models/restricted/…` → LICENSE_INDEX RESTRICTED row → smoke scene in space sandbox.
4. Keep Last 100 `SHIP_EXCLUDE.md` / export filters from ever packing restricted station art.
5. Optional: hook **Pixel Planet** (`fcidade-pixel-planet/pixel_planet.gdshader`) on spin-off title / map screens — leave Last 100 bunker transitions on Cashew Universal Transition only.
