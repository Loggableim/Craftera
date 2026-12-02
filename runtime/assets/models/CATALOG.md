# Shared 3D model catalog

Engine-shared **glTF / FBX / GLB** packs under `runtime/assets/models/`. All vendored packs here are **CC0-1.0** (see each `License.txt` / `LICENSE.txt` + `SOURCE.md`). Attribution is welcome, not required. No paid Source/Pro/EXTRA dumps.

## Quaternius

| Pack id | Role | Format | Notes |
| --- | --- | --- | --- |
| `quaternius/modular-scifi-megakit` | Modular sci-fi walls, doors, platforms, props, columns | glTF + shared PBR textures | Curated from Modular Sci-Fi MegaKit Standard ([OGA](https://opengameart.org/content/modular-sci-fi-megakit)) |
| `quaternius/stylized-nature-megakit` | Trees, bushes, grass, rocks, flora | glTF (+ co-located textures) | Curated from Stylized Nature MegaKit Standard ([OGA](https://opengameart.org/content/stylized-nature-megakit)) |
| `quaternius/animated-characters` | Rigged low-poly characters / animals | FBX | Curated from Ultimate Animated Character Pack ([OGA](https://opengameart.org/content/animated-characters-pack)) |
| `quaternius/universal-animation-library` | Universal humanoid retarget clips (idle/walk/work/scavenge+) | GLB | Curated Standard free non-RM GLB only ([GAS](https://store.godotengine.org/asset/quaternius/universal-animation-library/) / [itch](https://quaternius.itch.io/universal-animation-library)); Unity FBX + RM + Pro omitted |

## Kenney

| Pack id | Role | Format | Notes |
| --- | --- | --- | --- |
| `kenney/factory-kit` | Factory machines, boxes, pipes | GLB | Factory Kit 3.0 |
| `kenney/modular-space-kit` | Modular space modules | GLB | Modular Space Kit 1.0 |
| `kenney/nature-kit` | Trees, rocks, plants, terrain | GLB | Curated Nature Kit 2.1 subset |
| `kenney-factory` | Bunker presentation props | GLB | Smaller curated Factory subset |

## KayKit

| Pack id | Role | Format | Notes |
| --- | --- | --- | --- |
| `kaykit/space-base-bits` | Space base modules / cargo / lights | glTF | Curated free-tier subset |
| `kaykit/adventurers` | Adventurer characters | glTF/GLB | Free Character Pack Adventurers |
| `kaykit/city-builder-bits` | City builder modules | glTF | Free tier |
| `kaykit/furniture-bits` | Furniture props | glTF | Free tier |
| `kaykit/prototype-bits` | Prototype blocks | glTF | Free tier |
| `kaykit-space` | Space cargo/lights presentation subset | glTF | Overlaps space-base-bits |

## Other

| Pack id | Role | Format | Notes |
| --- | --- | --- | --- |
| `rgsdev-prototype` | Modular prototyping walls/doors/stairs | FBX | Curated from RGS_Dev OGA pack |

## Layout

```
runtime/assets/models/
  CATALOG.md
  quaternius/<pack-id>/
  kenney/<pack-id>/
  kaykit/<pack-id>/
  …
    SOURCE.md
    License.txt | LICENSE.txt | CC0.txt
    gltf/ | fbx/ | textures/ | Models/…
```

Games import by relative repo path or copy into `res://`. Prefer glTF/GLB for Godot; FBX when the upstream pack has no glTF.
