# The Last 100 — Visual Design System

Approved visual direction: stylized 3D miniature industrial bunker, orthographic side cutaway with visible depth, warm interior light, and dark rock. Characters are stylized, not pixel art and not photoreal. Materials are concrete, steel, rock, and modular industrial equipment, with reusable room shells, pipes, cables, and character meshes. The HUD is dark charcoal with gold accents, distinct utility colors, readable type, and 48px touch targets.

Camera pan and zoom stay available over the cutaway. Lock rendering cost after a mobile performance check. UI art does not wait on that check.

Mockups in `design/mockups/` are approved direction references. They are marked TEMPORARY CONCEPT. They are not gameplay specifications and not a playable UI. `GOAL.md` remains authoritative for mechanics. Illustrative numbers in concept art do not override it.

| File | What it fixes visually |
| --- | --- |
| `design/mockups/concept-bunker-cutaway.jpg` | Landscape side cutaway, warm rooms, dark rock, orange power, blue water, pale air |
| `design/mockups/concept-room-closeup.jpg` | Hydroponics bay, two stylized residents, racks, incoming lines |
| `design/mockups/concept-hud-resource-bar.jpg` | Charcoal HUD, gold frames, Food / Water / Air / Power / Gold |

## Adaptive layout

UI is adaptive. Pieces are anchors, boxes, icons, and 9-slice frames so the same kit fits phone landscape, tablet, and desktop.

The Godot project may open with an editor window of 1280×720. Stretch mode is `canvas_items` with aspect `expand`, and handheld orientation is sensor landscape. That window is a default coordinate space. Extra width or height is real layout space. A 1280×720 viewport is simply one landscape size: tall enough and wide enough for the labeled shell (`layout_profile` returns `tablet`). A short phone uses the compact shell. A 1920×1080 viewport returns `desktop` and uses the same labeled pieces with the comfortable shell's 16px outer margin.

`Last100ThemeTokens.layout_profile(viewport_size)` in `godot/themes/tokens.gd`:

| Profile | When | Shell |
| --- | --- | --- |
| `phone_landscape` | landscape, and height ≤ 520 or width < 1120 | `godot/ui/adaptive_hud_shell_compact.tscn` |
| `tablet` | landscape, height 521–900, width ≥ 1120 | `godot/ui/adaptive_hud_shell_comfortable.tscn` |
| `desktop` | landscape, height > 900, width ≥ 1120 | the comfortable shell |
| `portrait_unsupported` | height greater than width | keep the compact shell if a portrait viewport appears; the project asks for landscape |

Touch targets stay at least 48×48. Body type stays 16 and the title stays 20. Spacing tokens are 8 compact, 12 comfortable, and 16 expanded. Icons are 24 viewport pixels. Window stretch scales them with the rest of the HUD. There is no separate 720p atlas.

```
Phone landscape
[ Pause ] [ 1x ]                 leaf —  drop —  wind —  bolt —  bars —
[ ! ] —
──────── bunker cutaway fills the rest of the screen ────────

Tablet and desktop
THE LAST 100   [ Pause ] [ 1x ]     Food —   Water —   Air —   Power —   Gold —
[ ! ] —
──────── bunker cutaway fills the rest of the screen ────────
```

Resource order is Food, Water, Air, Power, Gold. Values stay an em dash until a kernel snapshot is bound. The alert strip is always in the layout, including while that dash is empty.

Empty HUD space uses mouse-ignore so pan and zoom still reach the cutaway. Pause and 1x are disabled slots with tooltips. They are not a working clock and not a purchase flow.

## Slice A chrome

Slice A shows the bunker, the five resources, Pause, 1x, and the permanent mini alert strip.

Button frames are generic so later screens can reuse them. The concept HUD's Build / Crew / Alerts row is a direction study. It is not slice A chrome. Trade, tower defense, 2x, and 5x are later and are not in this kit. Pause and 1x are the free speeds. Paid faster speeds must not change outcomes when they exist.

Alert severity recolors the same chip. Info uses gold, caution uses the power amber, and critical uses the health red. The strip scene ships on the info frame (`Last100Alert`). `Last100AlertCaution` and `Last100AlertCritical` are the other theme variations.

## Modular art

Catalog and margin numbers: `godot/assets/ASSET_INDEX.md`.

World presentation stays the stylized 3D miniature. HUD symbols are flat, so leaf, drop, wind, bolt, and bars stay distinct at 24px and under the project's nearest canvas filter. Frames are 9-slice: corners stay fixed, edges stretch on one axis, and the center is a flat fill that stretches both ways.

`godot/themes/bunker_ui.tres` points PanelContainer and Button styles at those frames and exposes the icons on the `Last100` theme type. `Last100ResourceChip` is the shared resource chip. The kit scenes under `godot/ui/` compose the slice A shells. They are not instanced by the cutaway scene.

## World materials

Concrete, steel, and rock colors live on the same tokens. The 3D cutaway uses modular open-front CSG rooms under `godot/scenes/rooms/` (see `godot/assets/PLACEHOLDERS.md`). Authored albedo JPGs under `godot/assets/bunker/rooms/` feed `concrete_dark`, `steel`, `rock_dark`, and `plant_grow`. Per-room visual targets: `design/BUNKER_ROOMS.md`. Authored DCC meshes can still replace CSG props later. UI frames do not stand in for room geometry.

## Cinematics

Mood stills and interstitial clips live in `design/cinematics/` with ASSET ids in `design/CINEMATICS.md`. Copies for Godot are under `godot/assets/cinematics/`. They are not slice A chrome and are not a playable UI. `scenes/intro.tscn` is a hand-animated story beat (`intro_story.gd`); attack uses `attack_interstitial.tscn`.

Shipped mood plates: main-menu hero, victory, game over, refugee-at-door, hydroponics. Trade, teaching, and epidemic clips are shot-listed only. Bunker room panels are catalogued separately in `design/BUNKER_ROOMS.md`.

## Approved screens still without images

These directions are approved and are not slice A chrome. They do not have files in `design/mockups/` yet: build placement, crew builder, resident profile, infrastructure overlay, government and decrees, defense, clan trading, leaderboard, tutorial, and site selection. Main menu and game over have cinematic stills in `design/cinematics/`, not HUD mockups.

Crew builder uses a flexible creation-point budget and a variable crew size. Gold is the only currency. Trade, when it exists, shows uncertainty and inspection. Infrastructure overlays show manually routed power, water, and air, plus damage and repair.


## Persistent gameplay experience and commercial quality gate

The approved mockups represent the persistent visual quality target, not optional inspiration. The final game must feel like a professionally developed commercial game, not a technical demonstration or an AI-generated prototype.

Continuously evaluate and improve engaging and rewarding gameplay loops, meaningful progression and long-term replayability, emergent stories and memorable characters, strategic depth and meaningful player decisions, dynamic challenges and unexpected events, visual consistency with approved mockups, high-quality 3D environments, characters and animations, atmospheric lighting, sound effects and music, intuitive mobile controls, responsive interfaces, tutorials, accessibility, performance, stability and overall polish.

Regularly play the actual game, capture screenshots, inspect visual results and compare them against the approved design direction. Create and integrate original assets whenever possible. If external creative tools are required, provide project owners with precise production-ready prompts and technical asset specifications for image generation, 3D models, animations, cinematic videos, music or voice acting. Never allow temporary assets to become permanent through neglect.

Passing automated tests alone does not establish commercial readiness. Gameplay quality, visual presentation and player experience are mandatory acceptance criteria. Record actual playtest and visual review evidence, unresolved quality gaps and external blockers; never claim verification without evidence.

The objective is not merely to build a working game. The objective is to build a game that people genuinely enjoy, recommend and repeatedly return to.
