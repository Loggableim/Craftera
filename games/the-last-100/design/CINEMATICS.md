# The Last 100 — cinematic catalog

Status date: 2026-12-02. These files are **mood plates and interstitial clips**, not a playable UI and not simulation data. Style: stylized 3D miniature industrial bunker, warm interiors, dark exterior, charcoal + gold. Not photoreal. Landscape 16:9.

Masters live in `design/cinematics/`. Copies for the Godot project live in `godot/assets/cinematics/` (see that folder’s `IMPORTS.md`). `GOAL.md` remains authoritative for mechanics. Illustrative numbers or baked lettering in a still do not override it.

Godot 4 core video playback is Theora. MP4 masters stay in `design/cinematics/`. Godot `VideoStreamPlayer` nodes load Theora `.ogv` copies under `godot/assets/cinematics/`, transcoded with ffmpeg `libtheora`. Structure tests do not spawn `godot`. Playback in the editor is still unverified.

## ASSET inventory (files that exist)

| ASSET id | File | Kind | Use |
| --- | --- | --- | --- |
| `ASSET_CINEMATIC_INTRO` | `cinematics/intro-bunker.mp4` (Godot: `intro-bunker.ogv`) | video | Establishing bunker cutaway clip. Hook: `scenes/intro.tscn` `Video` (`VideoStreamTheora` `.ogv`), autoplay off. |
| `ASSET_CINEMATIC_ATTACK_STILL` | `cinematics/attack-approach.jpg` (alias `ASSET_CINEMATIC_ATTACK_STILL.jpg`) | still | Raiders approach a blast door; turret silhouettes on the ridge. Hidden `AttackStill` on `intro.tscn`. |
| `ASSET_CINEMATIC_ATTACK` | `cinematics/ASSET_CINEMATIC_ATTACK.mp4` (Godot: `ASSET_CINEMATIC_ATTACK.ogv`) | video | Image-to-video from the attack still. Hook: `scenes/intro.tscn` `AttackVideo` (`VideoStreamTheora` `.ogv`), autoplay off, starts hidden. |
| `ASSET_CINEMATIC_MAIN_MENU_HERO` | `cinematics/ASSET_CINEMATIC_MAIN_MENU_HERO.jpg` | still | Main-menu establishing hillside / blast-door glow. Baked title lettering is **not** a UI spec. |
| `ASSET_CINEMATIC_VICTORY` | `cinematics/ASSET_CINEMATIC_VICTORY.jpg` | still | Survival / thriving-bunker mood. No victory screen is wired. |
| `ASSET_CINEMATIC_GAME_OVER` | `cinematics/ASSET_CINEMATIC_GAME_OVER.jpg` | still | Extinction / failed-bunker mood. No game-over screen is wired. |
| `ASSET_CINEMATIC_REFUGEE_AT_DOOR` | `cinematics/ASSET_CINEMATIC_REFUGEE_AT_DOOR.jpg` | still | Refugee arrival at the threshold. Refugees are a later system; this is mood only. |
| `ASSET_CINEMATIC_HYDROPONICS` | `cinematics/ASSET_CINEMATIC_HYDROPONICS.jpg` | still | Hydroponics bay, matching the approved room-closeup direction. |

Direction plates that are **not** cinematics remain in `design/mockups/`.

## Godot VideoStreamPlayer hook points

`scenes/intro.tscn` is **not** the main scene and is **not** instanced by `main_menu.tscn`, `crew_builder.tscn`, or `bunker_cutaway.tscn`. The main menu calls `open_intro()`, which changes to the intro scene. That scene then calls `play_intro()`. Skip stays disabled. `play_attack()` is still not called. No host event plays these clips. Theora `.ogv` files exist; the editor/runtime was not spawned to prove they play.

| Node | Type | Stream / texture | Bound? |
| --- | --- | --- | --- |
| `Intro/Video` | `VideoStreamPlayer` | `res://assets/cinematics/intro-bunker.ogv` | Scene open calls `play_intro()`. `autoplay = false`. `finished` returns to the main menu. |
| `Intro/AttackVideo` | `VideoStreamPlayer` | `res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv` | Unbound. Hidden. `autoplay = false`. `Intro.play_attack()` exists and is not called at startup. |
| `Intro/AttackStill` | `TextureRect` | `res://assets/cinematics/attack-approach.jpg` | Unbound. Hidden. Not an interstitial trigger. |
| `Intro/SkipButton` | `Button` | — | Disabled. Tooltip states it does not skip. |
| `Intro/MenuButton` | `Button` | — | Returns to `main_menu.tscn`. Does not accept a crew. |

Not done:

- Dedicated tower-defense interstitial: call `play_attack()` before a TD level. Slice A does not include TD.

## Shot list — not generated

These ASSET ids are reserved. **The files do not exist.** Do not treat the names as shipped clips.

| ASSET id | Intended shot | Why later |
| --- | --- | --- |
| `ASSET_CINEMATIC_TRADE` | Clan caravan at a steel trade-reception hatch. Inspection table, sealed crates, two stylized traders, a guard. Warm interior vs cold exterior. | Clan trade is after Slice A. Show uncertainty and inspection, not a guaranteed honest deal. |
| `ASSET_CINEMATIC_TEACHING` | Classroom or library niche. Expert at a board or bench, novice watching. Gold lamps, archive shelves, no skill-number HUD. | Teaching is a Slice A rule, but no interstitial is authored. |
| `ASSET_CINEMATIC_EPIDEMIC` | Clinic / quarantine bay. Isolation beds, pale air ducts, a stylized medic. Mood only. No gore, no clinical-realism claim. | Disease is a later living-world system. |

Optional follow-ups, also unauthored: crew-builder mood, site-selection exterior, government-decree chamber, turret-interior staffing.

## Gaps

- No extracted still from `intro-bunker.mp4`.
- Main-menu hero still includes baked unreadable title lettering. Godot labels must overlay a recrop, or the still should be regenerated without type.
- Theora `.ogv` copies exist for Godot (`libtheora`, video only). The editor was not opened to confirm decode. MP4 masters remain in `design/cinematics/`. Godot still also has unused MP4 copies.
- Victory, game-over, refugee, and hydroponics stills have no scene. They are catalog art only.
- Attack interstitial is not triggered by tower-defense rules or the host.
- Trade, teaching, and epidemic clips are shot-listed only.
