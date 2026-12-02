# Godot Asset Store 3D props loot notes (2026-12-02)

Seed: https://store.godotengine.org/search/?query=%233D%20props&uses_ai=0&sort=relevance  
Also searched: `3D props`, `industrial props`, `sci-fi props`, `crates`, `furniture`, `#3D` (+ `license_cc0=y`).

Downloaded via official GAS API release URLs (`/api/v1/releases/{publisher}/{slug}/`).

## Vendored (CC0) — DONE

| Pack | Path | License | Files / meshes |
| --- | --- | --- | --- |
| Fire-Extinguisher (ArishDev) | `models/arishdev/fire-extinguisher/` (+ game mirror `props/3d/arishdev/fire-extinguisher.glb`) | CC0 1.0 | 1 GLB |
| Old-fashioned Desk (VVaytoyek) | `models/vvaytoyek/old-fashioned-desk/` | CC0 1.0 | 1 FBX + texture/UVs |
| Low Poly Bedroom Asset Pack (Kyle Fuji) | `models/kyle-fuji/low-poly-bedroom/` | CC0 1.0 | 14 FBX + 6 PNG |
| Modern Interior Pack curated (devsbutpersian1) | `models/devsbutpersian1/modern-interior/` | CC0 1.0 | 14 small GLB |

## Skipped

| Candidate | Reason |
| --- | --- |
| Modular Sci-Fi MegaKit (Quaternius) | Already vendored under `quaternius/modular-scifi-*` |
| Universal Animation Library / Stylized Nature MegaKit | Already vendored |
| Fantasy Props MegaKit / Medieval Village MegaKit | Medieval fantasy style mismatch for bunker |
| Kyle's Mushroom Pack / Rocks Pack / CC0Tree | Nature; low bunker fit |
| Realistic Wheelchair (AK STUDIO ART) | Niche medical prop; deferred |
| Old-fashioned Sewing Machine / Chinese Sword Pack / Acoustic Guitar / PBR Arming Sword | Low bunker fit |
| Cozy Farm / School classrooms (styloo) | GAS page exists but API 404 (unpublished/broken) |
| PixelDrift Metro / EmacE packs | Custom EmacEArt license (not CC0) |
| Sci-fi Starter Kit (Creepy Cat) | MIT (not CC0) |
| Modern Japanese Home Props / Street Props / Furniture Asset Pack / etc. | MIT or custom |
| Noduo Free Sample | Custom no-redistribution |
| Alstra Infinite FAL packs | Free Asset License (not CC0) |
| Modern Interior sofa/floor/tv_stand/coffee_table/curve_chair | Oversized GLBs (13–104 MB each) |
| Kenney factory/space, KayKit space/furniture | Already vendored |

## Last 100 bunker wire notes

1. **Wired:** `props/3d/arishdev/fire-extinguisher.glb` → `bunker_props.EXTINGUISHER_MESH_CANDIDATES` (first candidate)
2. **Wired:** `props/3d/modern-interior/` (14 GLB mirror) → `bunker_props` pack `"modern"` in dormitory / canteen / hydroponics (furniture props placed; wall/door/window/ceiling unused on disk)
3. **Skipped (FBX only, no Godot-friendly GLB):** `vvaytoyek/old-fashioned-desk` — ops/command desk candidate
4. **Skipped (FBX only):** `kyle-fuji/low-poly-bedroom` bed/dressers — dorm bunks candidate
