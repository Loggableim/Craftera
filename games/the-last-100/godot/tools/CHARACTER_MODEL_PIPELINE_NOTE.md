# Character model pipeline note (video brief)

Source: [Godot Character Creator Overview / Character Model Pipeline](https://www.youtube.com/watch?v=HmVeYzCuMNs) — Enrique Gándara (`@glosmolt` / Grumoth). Companion DCC walkthrough for [Grumoth/godot-character-creator](https://github.com/Grumoth/godot-character-creator) (Godot **3.2**-era MIT demo). Auto-transcript + oEmbed; chapters unavailable. **NOTE-only** — do not vendor this stack into ship assets.

## Same stack as Grumoth?

**Yes.** Same author/project as the GitHub character-creator. This video is the **artist pipeline** (MakeHuman → Blender → Substance → export), not a Godot 4 rewrite and not Configura / unrelated CC frameworks.

## Pipeline (from transcript)

1. **Base mesh** — MakeHuman template; retopo / reshape before detail maps.
2. **Validate early** — simple armature first; defer high-frequency normals until topology is stable.
3. **Modular parts** — split meshes for swappable regions (head/body/etc.).
4. **UVs** — **one UV set per part** (called out as required for their bake/paint path).
5. **Normal bake** — align shared vertex normals on connected seams; bake connected pieces together or seams break.
6. **Paint** — Substance Painter: often one joined mesh with **multiple materials / texture sets**; face may use higher res than body. Cross-set mask painting is fragile for layered hand-paint.
7. **Pores / wrinkles** — prefer painting into normals in Substance over huge high-poly rebakes when iteration speed matters.
8. **Blend shapes** — Blender shape keys across parts; edit linked parts together or neighboring meshes desync.
9. **Armature** — reassign after part work so weights/vertex groups survive.
10. **Export → Godot** — video ends on export/import; repo historically targets Godot 3.x (not 4.x glTF presentation path used here).

## Relevant vs irrelevant for THE LAST 100

| Relevant | Irrelevant / avoid for ship |
| --- | --- |
| Modular **part + texture-set** thinking for distinct Bewohner / crew faces at start | Dropping MakeHuman/Substance CC assets into `godot/assets` (license ≠ CC0; MakeHuman blend-shape DB has known GPL-ish constraints — community flagged this on Grumoth’s release) |
| Cheap variety via **palette / atlas swaps** + few shared bodies (many bunker inhabitants) | Full in-engine AAA character creator UI from the Godot 3.2 demo |
| Shape-key / morph idea for a **small founding-crew** picker (presentation) | Per-inhabitant high-poly Substance pipeline at capacity 100 |
| Keep tooling notes under `tools/` (MIT = NOTE-only per presentation hygiene) | Godot 3.2 import path as-is for this Godot **4.x** presentation project |

**Practical TL100 takeaway:** Prefer CC0/original low-poly modular kits or 2D portraits for crew select + bunker crowd; borrow *process* ideas (parts, UVs, morphs, shared skins), not Grumoth meshes or the unported 3.2 creator.

**Adoption verdict (paired eval):** see repo-root `tools/character-creator-NOTE.md` — **skip** Grumoth + LordVasilescu; Slice A uses in-house Bewohner ColorRect look on crew builder.
