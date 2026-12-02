# Temporary presentation assets

UI frames, icons, and composable HUD scenes are catalogued in `ASSET_INDEX.md`. They are separate from the 3D stand-ins below.

These CSG boxes, `MeshInstance3D` stubs, and untextured `StandardMaterial3D` resources are **labeled placeholders**. They stand in for reusable room shells, industrial equipment, pipes, cables, and character meshes from the design system.

Do not treat room sizes, colors, or layout as simulation data. Replace them with authored meshes after the kernel snapshot bridge exists.

Current stubs in `scenes/bunker_cutaway.tscn`:

- CSG room volumes: Generator, Water treatment, Ventilation, Storage, Workshop, Dormitory, Canteen, Hydroponics, Clinic, Security
- Mesh stubs: generator core, cable tray, water pipe
- Materials: `materials/*_placeholder.tres` (`PLACEHOLDER_concrete`, `PLACEHOLDER_steel`, `PLACEHOLDER_rock`)
