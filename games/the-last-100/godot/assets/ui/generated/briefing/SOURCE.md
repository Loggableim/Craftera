# Briefing artwork

Generated with the built-in OpenAI ImageGen tool on 2026-12-03 for The Last 100. The project lore, briefing text and existing intro imagery informed the style descriptions. Generation used text prompts only. This records provenance for local integration and QA. CC0 release clearance remains open.

| File | Subject | Size | Format | SHA-256 |
| --- | --- | --- | --- | --- |
| `ashfall_background.png` | Empty hydro-works access road | 1672 × 941 | RGB | `3d9e2599e6707ecf90290a1f3d391d2c63c64530b3649643b4b12533001b34de` |
| `ashfall_foreground.png` | One runner in protective coveralls | 1216 × 1293 | RGBA, alpha 0–255 | `316a464acc830e271ef712044c288b8dd199386c26864914cf3204a3d120c3f4` |
| `seal_background.png` | Empty landing and open hatch | 1672 × 941 | RGB | `ce02867de53943f7680c735f9a46d853ac972eadec39e3b943d4fca876a11e31` |
| `seal_foreground.png` | One technician | 1024 × 1536 | RGBA, alpha 0–254 | `bb3323846a9367015dc383189a74e09b2f11bb74b53e57b0c1a3c37a4bc7964c` |
| `seal_hatch.png` | One movable steel hatch leaf | 1199 × 1312 | RGBA, alpha 0–255 | `459e030f687e80348736bf6d828ca249ec3f6b1c7d768504a3732b461a531063` |
| `first_days_background.png` | Empty maintenance bay and workbench | 1672 × 941 | RGB | `52321cd59e23992837e257413592ed3a1612ef95ecef2244d735ba54bbe8cfc8` |
| `first_days_foreground.png` | One closed supply case | 1536 × 1024 | RGBA, alpha 0–254 | `8d164f256dc81f0df0a34089bd21c4b4694aa0de1cbd212ead19e73300d1cd17` |

All seven PNGs decoded locally at their original dimensions. All four cutouts have four fully transparent corners. Pixels at exactly zero alpha account for 75% of the runner, 66.5% of the technician, 40.3% of the hatch leaf and 49.1% of the case. The stills were inspected individually. Godot composition, device readability and export size are separate integration checks.

## Motion notes

- **Ashfall.** Move the landscape slowly, with a slightly faster drift on the separately placed runner. Use one short step accent or a cut rather than a long slide in a fixed stride. Place the boots on the foreground road.
- **The Seal.** Keep the technician near the stone landing and use a slight camera push. Slide the separate steel leaf within a clip aligned to the dark hatch opening on the right. Align its visible silhouette with the doorframe, accounting for transparent padding.
- **Your First Days.** Move the camera gently toward the bay. Keep the case grounded in the lit foreground and move it only as a camera-depth layer.

## ImageGen prompts

### ashfall_background.png

Create a landscape 16:9 full-bleed background plate for a 2.5D animated story introduction in a miniature-industrial survival-management game. Completely empty of people, animals, foreground moving props. Scene: a decommissioned hydro-works access road in the Ashfall, seen from low shoulder height, with a distant angular dead-industrial skyline, broken crop-lattice greenhouses and old weather-engine towers. Charcoal grey ash cloud, sparse soft muted ochre glow along the horizon, dark cool steel and concrete. Stylized tactile hand-built 3D diorama, scale-model massing and weathered matte surfaces, restrained detail, grounded perspective, no photoreal people. Dark quiet foreground ramp across lower third for separately composited walkers; understated side edges and negative space above. Wide edge-to-edge scene with safe overscan for small camera pushes. No words, lettering, numerals, logos, UI, vignettes or decorative frame.

### seal_background.png

Create a wide landscape 16:9 empty environment plate for a 2.5D parallax Godot briefing film, in a premium stylized industrial scale-model diorama. Last Compact unfinished shelter under old hydro works: from waist-height on a concrete landing, look across an empty floor with clear central path to a large rectangular recessed hatch opening at far right of frame. Practical amber bunker lamps, layered charcoal rock and poured concrete, gunmetal pipework, cold blue-grey ventilation grilles, painted geometric muted yellow hazard details without any characters. The hatch is an OPEN black rectangular doorway with side channels and no installed door panel, for a separate foreground door sprite. Clean foreground for a separately composited protective worker and instrument. No people, no loose foreground objects, no slogans, letters, numerals, logos, UI or border. Matte weathered steel, readable architectural silhouettes, dark neutral far background and selective brass light. Cinematic wide camera with overscan.

### ashfall_foreground.png

Generate a SINGLE isolated full-body character layer for a 2.5D industrial bunker game cinematic. True transparent background (RGBA), empty outside silhouette, single fully visible human maintenance runner, in a single natural forward stride toward frame right, 3/4 side/rear view at human waist-high perspective, carrying a small closed supply satchel snug to body. Thick matte mustard-yellow weatherproof coveralls, charcoal enclosed respirator and hood, dark boots and gloves, worn gray straps. Stylized tactile miniature 3D game character with actual suit folds and simplified readable silhouette, ash-cool soft key light, restrained grey and muted yellow, no hard painting contour. Position centered with generous transparent padding around the complete figure including boots. No floor, shadow, smoke, objects elsewhere, text, labels, logo, or multiple views. Asset for parallax compositing over grey industrial ruins.

### seal_foreground.png

A SINGLE isolated full-body transparent PNG asset for a 2.5D miniature-industrial Godot cinematic. One adult bunker technician in slate work overalls with a muted yellow shoulder yoke, charcoal boots, grey dark apron/tool belt and clear-lens headwear, seen in three-quarter rear view looking to the right, one hand reaching slightly forward at chest height toward an imaginary wall switch that is not drawn. Physically grounded stylized miniature 3D scale model character, realistic stance, readable body silhouette, amber industrial side light grazing right shoulder, cool grey shadow, tactile painted surfaces. Full boots and hand visible with generous alpha padding. True transparent empty background, no detached cast shadow, no floor, no mist, no vignette, no text, no marks, no icons, no separate props.

### seal_hatch.png

Single isolated industrial sliding hatch door panel cutout PNG with real transparency, intended as a movable foreground layer for a cinematic Godot bunker. Heavy rectangular sealed hatch leaf, dark gunmetal matte slabs with practical large reinforcing ribs, recessed central round unlabeled locking hub, restrained brass latches and a faded ochre geometric hazard stripe along one lower edge. Seen nearly straight-on with a subtle three-quarter angle, vertical parallel edges and the full panel inside transparent padding; no installed frame, no surrounding wall, ground, or cast shadow. Tactile premium scale-model stylized 3D painted metal, dark blue-grey shadows with warm amber edge light from upper right. No identity marks, numbers, gauges with lettering, typography, UI, outlines, additional objects or views. Transparent background required.

### first_days_background.png

Wide 16:9 illustrated 2.5D game story background plate, empty of people or loose foreground objects. Your First Days inside an unfinished subterranean hydro-works maintenance and supply bay. Stylized tactile miniature 3D industrial diorama aesthetic, concrete, basalt rock, blue-grey steel ducts, warm pools of practical amber lamp light, subtle green life support pilot lamps. A workbench at mid left is a fixed built-in fixture, neat fixed shelves, distant unobstructed path toward a second unoccupied bay at the far right. Clear warm floor at lower mid-right for one separately composited freestanding supply crate. Some darker negative space, clean full-bleed composition and small overscan for camera moves. No flags, numbers, text, letters, labels, logo, screens, UI, people, animals, or foreground clutter. Premium design, restrained black-grey and brass color, realistic crafted miniatures without photographic humans.

### first_days_foreground.png

One individual isolated supply crate sprite for a miniature bunker survival management game cinematic, true transparent RGBA PNG of a single hard-sided, squat rectangular charcoal-blue steel supply case with a narrow ochre webbing band, two brass latches and a simple carry handle. Angled three-quarter front view, low shoulder-height perspective so a little lid is visible; compact silhouette; scuffed tactile scale-model painted metal; warm amber top rim, cool slate shadows. Plain unidentified closed crate. Complete object with at least 12% transparent margins. Important alpha matte: every pixel away from the hard object silhouette is fully transparent; no colored aura, atmospheric light, vignette, cast shadow, floor, reflected pool of light, other objects, type, numbers, logos or UI.

