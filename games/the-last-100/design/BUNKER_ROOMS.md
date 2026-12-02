# The Last 100 — Slice A bunker room art

Status date: 2026-12-02. These files are **visual targets and albedo references** for the orthographic cutaway. They are not simulation data and do not replace `content/rooms.json`. Style matches the intro / cinematic kit: stylized 3D miniature industrial bunker, warm interiors, dark rock shell, charcoal + gold, not photoreal. Landscape 16:9 panels.

Masters live in `design/bunker/rooms/`. Godot copies live in `godot/assets/bunker/rooms/` (see that folder’s `IMPORTS.md`). Geometry ownership stays on `scenes/bunker_cutaway.tscn` — other agents wire meshes; this catalog only ships art.

Approved direction plates that remain global (not per-room): `design/mockups/concept-bunker-cutaway.jpg`, `design/mockups/concept-room-closeup.jpg`. Hydroponics also has cinematic still `ASSET_CINEMATIC_HYDROPONICS` in `design/CINEMATICS.md`.

## Shared materials (albedo)

| ASSET id | File | Use |
| --- | --- | --- |
| `ASSET_BUNKER_TEX_CONCRETE_DARK` | `bunker/rooms/tex_concrete_dark.jpg` | Dark concrete wall / shell albedo |
| `ASSET_BUNKER_TEX_STEEL` | `bunker/rooms/tex_steel.jpg` | Equipment, racks, fan housings, lockers |
| `ASSET_BUNKER_TEX_HYDROPONICS_GREEN` | `bunker/rooms/tex_hydroponics_green.jpg` | Grow-tray foliage fill |
| `ASSET_BUNKER_TEX_ROCK_DARK` | `bunker/rooms/tex_rock_dark.jpg` | Exterior rock shell albedo |

Godot materials that consume these textures (wired through existing room scene ExtResources — no cutaway geometry edit):

| Material | Texture | Bound by |
| --- | --- | --- |
| `godot/materials/concrete_dark.tres` (`concrete_dark`) | `tex_concrete_dark.jpg` | All `scenes/rooms/*.tscn` shells |
| `godot/materials/steel.tres` (`steel`) | `tex_steel.jpg` | Door frames, props |
| `godot/materials/rock_dark.tres` (`rock_dark`) | `tex_rock_dark.jpg` | Cutaway rock shell |
| `godot/materials/plant_grow.tres` | `tex_hydroponics_green.jpg` | Hydroponics trays |

Canonical material paths: `concrete_dark.tres`, `steel.tres`, `rock_dark.tres`, `plant_grow.tres` (optional alias `hydroponics_green.tres`).

## Slice A room id ↔ art

| Room id (`content/rooms.json`) | Name | Reference panel | Visual target |
| --- | --- | --- | --- |
| `room.generator` | Generator | `room_generator_panel.jpg` | Heavy steel genset / flywheel, amber cable tray, warm work lamps, olive worker at dials. Power orange accents. |
| `room.water-treatment` | Water treatment | `room_water_treatment_panel.jpg` | Tall blue pressure tank, thick blue pipe runs, gauges/valves, cool water accents on dark concrete. |
| `room.ventilation` | Ventilation | `room_ventilation_panel.jpg` | Large square wall fans, pale air ducts/filters, amber status lamp on control box. |
| `room.storage` | Storage | `room_storage_panel.jpg` | Tall steel shelving, sealed crates/barrels, gold pendant pools, one worker with a crate. |
| `room.dormitory` | Dormitory | `room_dormitory_panel.jpg` | Metal bunks, olive bedding, dim wall lanterns, quiet habitat mood. |
| `room.workshop` | Workshop | `room_workshop_panel.jpg` | Workbench, tool wall, amber clamp lamp, orange power leads, electronics trays. |
| `room.canteen` | Canteen | `room_canteen_panel.jpg` | Wooden table/shelves, bowls, warm under-shelf light, communal meal beat. |
| `room.hydroponics` | Hydroponics | `room_hydroponics_panel.jpg` | Steel grow racks, saturated leafy trays, pendant + under-shelf bars; aligned with `ASSET_CINEMATIC_HYDROPONICS` / room-closeup. |
| `room.clinic` | Clinic | `room_clinic_panel.jpg` | Clean exam bay, pale ducts, steel cabinet, muted teal medic; mood only, no gore. |
| `room.security` | Security | `room_security_panel.jpg` | Watch desk with amber console glow, lockers, blast-door lever silhouette, slate guard. |
| `room.classroom` | Classroom | `room_classroom_panel.jpg` | Desks, board without readable lettering, archive shelf, gold lamps, expert + novice. |

Paths above are relative to both `design/bunker/rooms/` and `godot/assets/bunker/rooms/`.

## Cutaway composition notes (art only)

- Rooms read as concrete boxes carved from dark jagged rock.
- Overhead utility language: blue water / air pipes, orange power cable bundles (same as cutaway concept + intro).
- Characters stay stylized miniature residents — not pixel art, not photoreal.
- Panels may include baked props; they are **not** HUD specs and must not invent resource numbers.
- Later-slice rooms (`room.library`, `room.laboratory`, `room.trade-reception`, `room.quarantine`, `room.defense`) stay unauthored here.

## Gaps

- Room reference panels are art targets; they are not Sprite3D overlays in the cutaway.
- `room.classroom` has a panel here; modular `scenes/rooms/` currently lists ten rooms (classroom scene may still be missing).
- No extracted still from `intro-bunker` video; intro mood is matched via cinematic stills + these panels.
