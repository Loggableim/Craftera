# The Last 100 — presentation asset index

Presentation art only. These files do not store simulation values, and the scenes are not a playable HUD. Values in the kit stay an em dash until a kernel snapshot is bound elsewhere.

Icons are flat SVG. Painted icon studies were not exported: they arrived as opaque JPEGs with baked highlights, and the project canvas filter is nearest. Flat shapes stay readable at 24px when the window stretch scales the HUD.

## How the pieces compose

`Last100ThemeTokens.layout_profile()` in `themes/tokens.gd` picks the shell. Margins below match `themes/bunker_ui.tres`. A control must be at least as large as the opposite margins or the 9-slice center collapses.

| Profile | Shell | Outer margin | Resource row | Time controls |
| --- | --- | --- | --- | --- |
| Phone landscape (height ≤ 520, or width < 1120) | `ui/adaptive_hud_shell_compact.tscn` | 8 | `ui/resource_row_compact.tscn` icon + dash | `ui/time_controls_compact.tscn` icon pause, text `1x` |
| Tablet (height 521–900 and width ≥ 1120) | `ui/adaptive_hud_shell_comfortable.tscn` | 16 | `ui/resource_row_labeled.tscn` icon, name, dash | `ui/time_controls_labeled.tscn` |
| Desktop (height > 900 and width ≥ 1120) | the comfortable shell | 16 | labeled row | labeled time controls |

Both shells stack, from the top: primary row, `ui/alert_strip.tscn`, then `icons/rule_gold.svg`. The rest of the rect is empty and mouse-ignore so the cutaway can pan and zoom. Portrait is outside the sensor-landscape presentation; use the compact shell if a tall viewport appears.

The default 1280×720 editor window is landscape, 720 tall, and 1280 wide, so `layout_profile` returns `tablet` and the comfortable shell fits. That is one supported size, not a locked frame.

Slice A order is Food, Water, Air, Power, Gold, then Pause and 1x, with the alert strip always present. Build, Crew, trade, tower defense, 2x, and 5x are not in these shells.

## 9-slice frames

StyleBoxTexture stretch mode is stretch (`axis_stretch` 0). Draw the center. Keep detail out of the center so it can grow.

| File | Pixels | Margins L T R B | Use |
| --- | --- | --- | --- |
| `ui/frames/panel_frame.png` | 64×64 | 16 16 16 16 | `PanelContainer` and `Last100/styles/panel` |
| `ui/frames/button_normal.png` | 64×64 | 16 16 16 16 | `Button` normal |
| `ui/frames/button_hover.png` | 64×64 | 16 16 16 16 | `Button` hover and focus |
| `ui/frames/button_pressed.png` | 64×64 | 16 16 16 16 | `Button` pressed |
| `ui/frames/button_disabled.png` | 64×64 | 16 16 16 16 | `Button` disabled |
| `ui/frames/chip_frame.png` | 48×48 | 12 12 12 12 | `Last100ResourceChip` |
| `ui/frames/alert_chip.png` | 96×48 | 22 10 12 10 | `Last100Alert` info, gold stripe in the left cap |
| `ui/frames/alert_chip_caution.png` | 96×48 | 22 10 12 10 | `Last100AlertCaution`, power amber |
| `ui/frames/alert_chip_critical.png` | 96×48 | 22 10 12 10 | `Last100AlertCritical`, health red |

Panel fill is charcoal `#242628` at about 96% opacity. Button fills match the previous flat theme: normal `#2e3033`, hover `#38352d`, pressed `#1a1c1e`, disabled `#222324` with border `#706c61`. Gold stroke is `#d4af37`. Hover stroke is `#edc648`.

Content insets: panel 12/8/12/8, buttons 16/12/16/12, chips 8 on each side, alerts equal to the texture margins so text clears the severity stripe.

A NinePatchRect can use the same textures. Set `patch_margin_*` to the margins above.

## Brand

| File | Use |
| --- | --- |
| `ui/brand/logo_the_last_100.png` | Main menu hero wordmark + hatch seal (`scenes/main_menu.tscn` `Screen/Brand/Logo`). Original / CC0 — see `ui/brand/SOURCE.md`. |

## Icons

24×24 SVG unless noted. Theme keys are `Last100/icons/<name>`. Token paths live in `Last100ThemeTokens.ICONS`.

| File | Theme key | Reads as |
| --- | --- | --- |
| `ui/icons/icon_food.svg` | `food` | Leaf, `#73b861` |
| `ui/icons/icon_water.svg` | `water` | Drop, `#59b8e0` |
| `ui/icons/icon_air.svg` | `air` | Three wind strokes, `#8cd1f2` |
| `ui/icons/icon_power.svg` | `power` | Bolt, `#f2b738` |
| `ui/icons/icon_gold.svg` | `gold` | Three bars, `#d4af37` |
| `ui/icons/icon_alert.svg` | `alert` | White triangle; the strip tints it gold |
| `ui/icons/icon_pause.svg` | `pause` | Two bars, tinted by button icon colors |
| `ui/icons/icon_speed_1x.svg` | `speed_1x` | Play triangle for the 1x control |
| `ui/icons/rule_gold.svg` | `rule` | 8×2 gold rule, stretch on X |

Silhouettes differ, so the five resources are not color-only.

## Scenes

| Scene | Root |
| --- | --- |
| `ui/resource_row_compact.tscn` | `ResourceRowCompact` |
| `ui/resource_row_labeled.tscn` | `ResourceRowLabeled` |
| `ui/time_controls_compact.tscn` | `TimeControlsCompact` |
| `ui/time_controls_labeled.tscn` | `TimeControlsLabeled` |
| `ui/alert_strip.tscn` | `AlertStrip` (`theme_type_variation = Last100Alert`) |
| `ui/adaptive_hud_shell_compact.tscn` | `AdaptiveHudShellCompact` |
| `ui/adaptive_hud_shell_comfortable.tscn` | `AdaptiveHudShellComfortable` |

Pause and 1x buttons are `disabled` and carry tooltips. They do not change time. The shells are not the cutaway's main scene.

To show caution or critical, set the strip's `theme_type_variation` to `Last100AlertCaution` or `Last100AlertCritical` and tint `Icon` with `UTILITY_POWER` or `UTILITY_HEALTH`. Leave the strip in the tree when the message is still a dash.

## Network overlay

`scenes/network_overlay.tscn` draws temporary ghost lines in code (`ImmediateMesh`), not from a texture. Colors are the theme tokens: power amber, water blue, air pale. The three layers start hidden. `apply_network_overlay` is not a routing tool.

## Other presentation files

`PLACEHOLDERS.md` lists the modular cutaway rooms and remaining overlay stubs. `design/mockups/concept-bunker-cutaway.jpg`, `concept-room-closeup.jpg`, and `concept-hud-resource-bar.jpg` are the approved direction plates. Cinematic stills and interstitial MP4s are copies under `assets/cinematics/`; catalog `games/the-last-100/design/CINEMATICS.md`.

Slice A bunker room **targets** (on disk, unhooked / export-excluded): `assets/bunker/rooms/room_*_panel.jpg` + unclear `tex_*.jpg`. Live materials use **CC0** `assets/bunker/textures/` (`tex_industrial_tiles.png`, `kenney_factory_variation-a.png`, `tex_factory_tileset.png`) or solid albedo (`crate_timber`, `plant_grow`, `hydroponics_green`). Catalog `games/the-last-100/design/BUNKER_ROOMS.md`. Materials `concrete_dark.tres`, `steel.tres`, `rock_dark.tres`, `crate_timber.tres`, `warm_emissive.tres`, `panel_console.tres`, and `plant_grow.tres` (charcoal/steel contrast; expandable empty bays use darker shell + steel rim via `scripts/bunker_bay_state.gd`). Modular rooms: `scenes/rooms/room_*.tscn` (starters keep warm props; expandable keep permanent `BayFixtures` conduit/pipe stubs when unbuilt).

## Looted industrial props (curated CC0)

Small subsets only — not full kits. Wired by `scripts/bunker_props.gd` (deferred from bunker `_ready`; `bunker_loot_props.gd` is a shim): CSG albedo retints, `.glb`/`.gltf` `MESH_PLACEMENTS` for all ten rooms (starter + expandable), stand-ins when imports are missing, AmbientSpark on the generator, AmbientVentHaze on ventilation. Charcoal + steel; no purple neon. Do not delete curated folders under `props/3d/`.

| Path | Contents | Rooms / use |
| --- | --- | --- |
| `props/3d/kaykit/` | KayKit space-base containers (+ `.bin`), cargo A/B packed, lights, `spacebits_texture.png` (CC0) | Storage / canteen / clinic / security / dorm / hydroponics |
| `props/3d/kaykit-furniture/` | KayKit furniture bits subset (CC0) | Canteen / clinic / dorm cabinets, shelves, chairs, beds |
| `props/3d/kenney-factory/` | Kenney factory boxes, machines, pipes, hoppers, cogs, levers, floor buttons, doors, glass pipes, hopper-high, floor pads (CC0) | All ten rooms via `bunker_props` (doors / glass / hopper-high / cog-e / floor pads + metal pipe shapes / spare buttons / leftover glass fittings) |
| `props/3d/quaternius-scifi/` | Quaternius modular sci-fi props (crates, barrels, vents, fan, lights, access point, clamp, computer) (CC0) | All dressed rooms via `bunker_props.MESH_PLACEMENTS` |
| `props/3d/arishdev/` | ArishDev fire-extinguisher.glb (CC0, GAS) | Wall extinguishers via `bunker_props.EXTINGUISHER_MESH_CANDIDATES` |
| `props/3d/modern-interior/` | devsbutpersian1 curated small interior GLBs (CC0, GAS) — 14 files; wall/door/window pieces unused | Dorm / canteen / hydroponics living-quarters dressing via `bunker_props` (`pack: "modern"`) |
| `bunker/textures/` + `bunker/rooms/industrial/` | Industrial tile sheets (Kenney + curated OGA CC0) | Storage / workshop floors via `industrial_tiles.tres`; generator `FloorDetail` pad |
| `ui/loot-icons/` + `ui/hud-icons/` | Idylwild + Kenney game-icon PNGs; HUD scrap/food/water/power | Reward juice bursts; compact/comfortable chip icons |
| `effects/` | Kenney smoke / spark / flash / fire PNGs | `presentation_juice` loot burst + bunker AmbientSpark / AmbientVentHaze / RoomFireFx |
| `props/3d/arishdev/fire-extinguisher.glb` (+ CSG stand-in fallback) | Real CC0 mesh when imported; red cylinder stand-in if missing | Device bays; Incident extinguish loop |
| `effects/cs5475/` | Curated cs5475 hit-spark + gold explosion sheets (CC0) | Juice burst fallbacks + AmbientSpark texture fallback |
| `characters/kenney/` | Kenney toon + platformer idle/walk/hold/work poses (CC0) | Crew builder portraits, Bewohner preview, bunker strip + Sprite3D stand-ins (`bewohner_portrait.gd`) |

`bunker_props.gd` dresses generator / storage / workshop / canteen / clinic / security **plus** dormitory / ventilation / water-treatment / hydroponics (CSG albedo retints + mesh placements + stand-ins). Kenney bunker-fit extras (2026-12-02): door variants, glass pipe runs, hopper-high, cog-e, floor pads, then metal pipe shapes (`pipe-large` / bend / bump / cross / curve / side) plus spare floor buttons and leftover glass fittings into generator / workshop / ventilation / water-treatment. Modern-interior lamps / tables / clock / TV / books / vases dress dorm + canteen + hydroponics; wall/door/window/ceiling GLBs stay on disk unused. Remaining unused Kenney (`floor-large`, `machine-window-bar`, `machine-connection-hole`) stay on disk. `.import` sidecars already present for those glbs. Vent haze uses `smokeGrey0`. Phone action HUD layout unchanged (2-col tap targets).

License notes live beside copies (`SOURCE.md`, Kenney `License.txt`). Materials: `industrial_tiles.tres`, `factory_steel_loot.tres`, `kaykit_crate.tres`. Engine index: `runtime/assets/LICENSE_INDEX.md`.

### Shaders (presentation)

| Path | Use |
| --- | --- |
| `shaders/cashew-universal-transition/` | CC0 Simple Fade on menu ↔ crew ↔ bunker via autoload `Last100Transition` (mirror of `runtime/assets/shaders/cashew-universal-transition/`) |

Pixel Planet stays engine-only under `tools/SPACE_SPINOFF.md` (not mirrored here).

## CC0 commercial ship audit (2026-12-02)

Canonical exclude-from-ship mechanism: **`SHIP_EXCLUDE.md`** (do not delete large third-party trees; index + export filter).

| Area | Verdict |
| --- | --- |
| Curated `props/3d/*`, `characters/kenney/`, industrial tiles / textures, Kenney+GAS effects, HUD SVGs/frames, brand logo, procedural `loot/items`, loot/HUD CC0 icons | **Ship-safe** (CC0 / project-original) |
| `cinematics/*` (incl. attack Theora, mood stills, intro plates) | **Exclude** — on disk for review; **unhooked** from Slice A scenes (solid ColorRect / no-video) |
| `bunker/rooms/room_*_panel.jpg` + `tex_*.jpg` | **Exclude** — panels never scene-wired; albedos **replaced** by CC0 textures / solid materials |
| `runtime/.../sprites/restricted/atomic-realm-*` | **Never copy into this tree** |
| FrameGauge / CrabbyConsole / Phantom | **Dev-only / skipped** — `tools/*-NOTE.md` |

Godot writes `.import` sidecars on open. They are not required for the structure checks, and this index does not ship them.
