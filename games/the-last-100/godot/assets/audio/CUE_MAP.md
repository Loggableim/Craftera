# Slice A cue map

Playback: Autoload `Last100Audio` (`scripts/game_audio.gd`) → **`CrafteraAudio`** (`addons/craftera_audio/`, mirror of `runtime/audio/`). Local `AudioStreamPlayer` pool only if the facade is missing.

Mute: `Last100Audio.set_muted` / `user://last100_audio_mute.json` → `CrafteraAudio.set_bus_mute(Master)`.

| Event / call site | Cue key | Asset | Bus (via facade) |
| --- | --- | --- | --- |
| Main menu enter (`scene_flow` `main_menu`) | `menu.ambience` | `ambience/machine_hum.ogg` | Ambience |
| Bunker enter (`scene_flow` `bunker_cutaway`) | `bunker.ambience` | `ambience/bunker_factory.ogg` | Ambience |
| UI button press (`presentation_juice` press-scale) | `ui.click` | `ui/click.ogg` | UI |
| Scene chrome Next/Back (`scene_flow._change`) | `ui.click` | `ui/click.ogg` | UI |
| Inventory open | `inventory.open` | `ui/open.ogg` | UI |
| Inventory close | `inventory.close` | `ui/close.ogg` | UI |
| Filter chips / selects | `ui.click` (press-scale) | `ui/click.ogg` | UI |
| Scavenge / mini-game hit flash | `scavenge.hit` | `loot/pickup.ogg` | SFX |
| Scavenge miss / fail flash | `scavenge.miss` | `ui/error.ogg` | SFX |
| Scavenge hazard flash | `scavenge.hazard` | `incident/alert.ogg` | SFX |
| Reward sting (loot / expand / raid finish) | `loot.reward` | `loot/reward.ogg` | SFX |
| Expand bay build success | `expand.build` | `expand/build.ogg` | SFX |
| Incident panel open | `incident.alert` | `incident/alert.ogg` | SFX |
| Attack interstitial `play_attack` | `attack.stinger` | `combat/hit.ogg` | SFX |
| Raid Hold hit/miss (juice flash) | `scavenge.*` / `combat.hit` | same as scavenge / `combat/hit.ogg` | SFX |
| Room on fire (`presentation_root` / fire incident) | `fire.alarm` | `fire/alarm_loop.ogg` | Ambience |

CC0 pack sources: `SOURCE.md`. Engine facade docs: `addons/craftera_audio/README.md` (canonical `runtime/audio/`).

## Voice in the briefing and optional help

`Last100Audio.play_voice()` loads `voice/<language>/<cue>.mp3` locally and stops the previous line before it starts a new one. `voice/cues.json` is the matching text for `briefing_ashfall`, `briefing_seal`, `briefing_first_days`, `tutorial_crew`, `tutorial_salvage`, and `tutorial_workshop`. The selected German or English language is stored separately from Master mute. Leaving a briefing page or closing a help panel stops the voice. The same text is available with muted or missing audio. See [voice provenance and release status](voice/SOURCE.md).
