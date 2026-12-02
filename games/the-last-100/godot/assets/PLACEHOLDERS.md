# Presentation geometry notes

UI frames, icons, and composable HUD scenes are catalogued in `ASSET_INDEX.md`. They are separate from the 3D cutaway below.

## Cutaway rooms (implemented)

`scenes/bunker_cutaway.tscn` instances modular rooms from `scenes/rooms/`. Each room is an open-front CSG shell with steel door frames, distinctive props, and a soft OmniLight. Node names match overlay anchors (`room.generator`, `room.water-treatment`, …). There are **no** floating `Label3D` PLACEHOLDER captions on the main bunker screen.

| Room id | Scene | Readable props |
| --- | --- | --- |
| `room.generator` | `room_generator.tscn` | Generator cylinder, warm cap, control panel, cable riser |
| `room.water-treatment` | `room_water_treatment.tscn` | Water tanks, filter unit, pipe run |
| `room.ventilation` | `room_ventilation.tscn` | Ducts, fan hub, filter bank |
| `room.storage` | `room_storage.tscn` | Stacked crates, shelf frame |
| `room.workshop` | `room_workshop.tscn` | Workbench, tool cabinet, wall rack |
| `room.dormitory` | `room_dormitory.tscn` | Bunk beds, lockers |
| `room.canteen` | `room_canteen.tscn` | Tables, benches, serving counter |
| `room.hydroponics` | `room_hydroponics.tscn` | Grow racks, trays, nutrient tank |
| `room.clinic` | `room_clinic.tscn` | Exam bed, med cabinet, monitor |
| `room.security` | `room_security.tscn` | Console desk, screen wall, weapon locker |

Shared shell rock / steel / corridor decks and cable tray / water pipe / air duct runs live on the cutaway root. World materials under `materials/` now use authored albedos from `assets/bunker/rooms/` (`tex_concrete_dark.jpg`, `tex_steel.jpg`, `tex_rock_dark.jpg`, `tex_hydroponics_green.jpg`) plus accent colors (warm / water / fabric / panel / medical). Per-room visual targets: `design/BUNKER_ROOMS.md`.

## Overlay + materials

- Network overlay ghost meshes: `PowerGhost` / `WaterGhost` / `AirGhost` in `network_overlay.tscn` (hidden until toggled).
- World materials: `materials/concrete_dark.tres`, `steel.tres`, `rock_dark.tres`, `plant_grow.tres` (plus accents) with `tex_*` albedos from `assets/bunker/rooms/`.
- Room layout is presentation-only — not simulation authority. JS kernel remains authoritative.
- CSG props remain stand-ins for future authored DCC meshes.
