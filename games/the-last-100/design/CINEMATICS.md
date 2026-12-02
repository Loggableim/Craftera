# The Last 100 — cinematic catalog

Status date: 2026-12-02. These files are **mood plates and interstitial clips**, not a playable UI and not simulation data. Style: stylized 3D miniature industrial bunker, warm interiors, dark exterior, charcoal + gold. Not photoreal. Landscape 16:9.

Masters live in `design/cinematics/`. Copies for the Godot project live in `godot/assets/cinematics/` (see that folder’s `IMPORTS.md`). `GOAL.md` remains authoritative for mechanics. Illustrative numbers or baked lettering in a still do not override it.

Attack interstitial still uses Theora. The **intro** is hand-animated Godot UI (`intro_story.gd`), not a video stream. Lore: `design/LORE.md`. Structure tests do not spawn `godot`.

## ASSET inventory (files that exist)

| ASSET id | File | Kind | Use |
| --- | --- | --- | --- |
| `ASSET_CINEMATIC_INTRO` | Godot: `scenes/intro.tscn` + `intro_story.gd`; plates `assets/cinematics/intro/*.jpg` (`ashfall_skyline`, `compact_runners`, `hatch_seal`, `shaft_descent`); review clip `intro-sealing-review.mp4` / optional `intro-sealing.ogv` | plates (+ optional AI video) | **The Sealing**. Default = still plates + Tween (`USE_REVIEW_VIDEO=false`). AI video candidate gated by `design/cinematics/INTRO_REVIEW.md`. |
| `ASSET_CINEMATIC_ATTACK_STILL` | `cinematics/attack-approach.jpg` (alias `ASSET_CINEMATIC_ATTACK_STILL.jpg`) | still | Raiders approach a blast door; turret silhouettes on the ridge. Full-bleed under the attack interstitial. |
| `ASSET_CINEMATIC_ATTACK` | `cinematics/ASSET_CINEMATIC_ATTACK.mp4` (Godot: `ASSET_CINEMATIC_ATTACK.ogv`) | video | Image-to-video from the attack still. Hook: `scenes/attack_interstitial.tscn` only. |
| `ASSET_CINEMATIC_MAIN_MENU_HERO` | `cinematics/ASSET_CINEMATIC_MAIN_MENU_HERO.jpg` | still | Main-menu establishing hillside / blast-door glow. Baked title lettering is **not** a UI spec. |
| `ASSET_CINEMATIC_VICTORY` | `cinematics/ASSET_CINEMATIC_VICTORY.jpg` | still | Survival / thriving-bunker mood. Hook: `scenes/victory.tscn`. Presentation stub. |
| `ASSET_CINEMATIC_GAME_OVER` | `cinematics/ASSET_CINEMATIC_GAME_OVER.jpg` | still | Extinction / failed-bunker mood. Hook: `scenes/game_over.tscn`. Presentation stub. |
| `ASSET_CINEMATIC_REFUGEE_AT_DOOR` | `cinematics/ASSET_CINEMATIC_REFUGEE_AT_DOOR.jpg` | still | Refugee arrival at the threshold. Refugees are a later system; this is mood only. |
| `ASSET_CINEMATIC_HYDROPONICS` | `cinematics/ASSET_CINEMATIC_HYDROPONICS.jpg` | still | Hydroponics bay, matching the approved room-closeup direction. |

Direction plates that are **not** cinematics remain in `design/mockups/`.

Per-room Slice A cutaway targets and wall albedos live in `design/BUNKER_ROOMS.md` (`design/bunker/rooms/` masters, `godot/assets/bunker/rooms/` copies). Hydroponics room panel aligns with `ASSET_CINEMATIC_HYDROPONICS` above.

## Godot cinematic hook points

`scenes/intro.tscn` is **not** the main scene and is **not** instanced by `main_menu.tscn`, `crew_builder.tscn`, or `bunker_cutaway.tscn`. The main menu calls `open_intro()`, which changes to the intro scene. That scene runs `play_intro()` as a Tween beat sequence (no `VideoStreamPlayer`). Skip and Continue return to the main menu.

`scenes/attack_interstitial.tscn` is a presentation beat. The bunker flow chrome **Attack** button (`go_next()` from `bunker_cutaway`) changes to that scene. Opening it calls `play_attack()` on `ASSET_CINEMATIC_ATTACK.ogv`. Skip, Back, and clip `finished` return to the cutaway. **Hold the ridge** opens `scenes/raid_hold.tscn` (presentation wave choices; `appliedToKernel` false). No host event and no tower-defense rule plays the clip as kernel authority.

| Node | Type | Stream / texture | Bound? |
| --- | --- | --- | --- |
| `Intro` stage | Control + particles + runners | hand-animated (`intro_story.gd`) | Scene open calls `play_intro()`. Beats: Ashfall → Compact → Descent → Seal → title. |
| `Intro/SkipButton` | `Button` | — | Enabled. Returns to `main_menu.tscn`. Does not accept a crew. |
| `Intro/ContinueButton` | `Button` | — | Shown after the title beat. Returns to `main_menu.tscn`. |
| `AttackInterstitial/Video` | `VideoStreamPlayer` | `res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv` | Scene open calls `play_attack()`. `autoplay = false`. Full-bleed still underneath. Caption bar + Skip / Back return to the bunker. Victory / Game over open presentation stubs. |
| `Victory/Still` | `TextureRect` | `res://assets/cinematics/ASSET_CINEMATIC_VICTORY.jpg` | Full-bleed still + caption. Continue → main menu. Retry → bunker. Not a kernel win. |
| `GameOver/Still` | `TextureRect` | `res://assets/cinematics/ASSET_CINEMATIC_GAME_OVER.jpg` | Full-bleed still + caption. Continue → main menu. Retry → bunker. Not a kernel loss. |

Not done:

- Dedicated tower-defense rules as kernel authority: Slice A does not include TD combat. Raid Hold is a presentation scoring stub only.

## Shot list — not generated

These ASSET ids are reserved. **The files do not exist.** Do not treat the names as shipped clips.

| ASSET id | Intended shot | Why later |
| --- | --- | --- |
| `ASSET_CINEMATIC_TRADE` | Clan caravan at a steel trade-reception hatch. Inspection table, sealed crates, two stylized traders, a guard. Warm interior vs cold exterior. | Clan trade is after Slice A. Show uncertainty and inspection, not a guaranteed honest deal. |
| `ASSET_CINEMATIC_TEACHING` | Classroom or library niche. Expert at a board or bench, novice watching. Gold lamps, archive shelves, no skill-number HUD. | Teaching is a Slice A rule, but no interstitial is authored. |
| `ASSET_CINEMATIC_EPIDEMIC` | Clinic / quarantine bay. Isolation beds, pale air ducts, a stylized medic. Mood only. No gore, no clinical-realism claim. | Disease is a later living-world system. |

Optional follow-ups, also unauthored: crew-builder mood, site-selection exterior, government-decree chamber, turret-interior staffing.

## Gaps

- **CC0 commercial ship:** AI / unclear cinematic paths are listed under `godot/assets/SHIP_EXCLUDE.md`. Unused AI archives are export-excluded; wired attack Theora + mood stills remain presentation blockers until replaced with CC0/original art.
- Archived AI intro masters (`intro-bunker.mp4` / `.ogv`) remain on disk unused; live intro is hand-animated.
- Main-menu hero still includes baked unreadable title lettering. Godot labels must overlay a recrop, or the still should be regenerated without type.
- Attack Theora `.ogv` exists; editor decode is unverified.
- Refugee and hydroponics stills have no scene. They are catalog art only.
- Attack interstitial is a Godot scene from the bunker Attack button. It is not triggered by tower-defense rules or the host.
- Trade, teaching, and epidemic clips are shot-listed only.
