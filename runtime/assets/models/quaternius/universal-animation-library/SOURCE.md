# universal-animation-library

- **Author:** Quaternius (https://quaternius.com)
- **License:** CC0 1.0 (see `License.txt`)
- **URL (Godot Asset Store):** https://store.godotengine.org/asset/quaternius/universal-animation-library/
- **URL (itch Standard free):** https://quaternius.itch.io/universal-animation-library
- **Pack page:** https://quaternius.com/packs/universalanimationlibrary.html
- **Pack file:** `Universal Animation Library[Standard].zip` (~15 MB; itch upload `17958403`)
- **sha256 (zip):** `cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724`
- **Vendored:** Curated Godot/Unreal **non–root-motion** GLB only (`glb/UAL1_Standard.glb`, ~7.3 MB, **43** humanoid clips). Unity FBX, root-motion (`*_RM`) variants, setup PNGs, and Pro/Source (120+ / Blend) are **not** vendored.
- **Anim viewer:** https://quaternius.com/animviewer.html

## Why this pack (vs `animated-characters`)

`quaternius/animated-characters` is a curated **mesh** FBX subset with baked per-character animations. This pack is a **universal humanoid rig + retargetable clips** (GLB) for Godot `AnimationPlayer` / `AnimationTree` + BoneMap — complementary, not a duplicate dump.

## Crew / bunker–relevant clips (Standard free)

| Use | Clip names in GLB |
| --- | --- |
| Idle | `Idle_Loop`, `Idle_Talking_Loop`, `Idle_Torch_Loop`, `A_TPose` |
| Locomotion | `Walk_Loop`, `Walk_Formal_Loop`, `Jog_Fwd_Loop`, `Sprint_Loop`, `Crouch_Fwd_Loop`, `Crouch_Idle_Loop` |
| Work / scavenge-ish | `Fixing_Kneeling`, `PickUp_Table`, `Interact`, `Push_Loop` |
| Bunker life | `Sitting_*`, `Swim_*` (optional), `Driving_Loop` |
| Hits / death | `Hit_Chest`, `Hit_Head`, `Death01`, `Jump_*`, `Roll` |
| Combat / emotes (extra) | `Pistol_*`, `Punch_*`, `Sword_*`, `Spell_*`, `Dance_Loop` |

Godot 4.x/4.7: import the GLB, retarget via Skeleton3D BoneMap to crew meshes as needed. Prefer in-place (non-RM) for orthographic bunker silhouettes.
