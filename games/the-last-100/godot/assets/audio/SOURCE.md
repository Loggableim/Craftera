# Slice A audio — CC0 sources

Curated one-shots and loops under `assets/audio/`. No large music libraries.
All ship samples are **CC0 1.0** (public domain dedication). Attribution welcome, not required.

| Cue folder / file | Upstream | License | Notes |
| --- | --- | --- | --- |
| `ui/*.ogg`, `loot/*.ogg`, `expand/build.ogg`, `incident/alert.ogg` | Kenney **Interface Sounds** via OpenGameArt (`kenney_interfaceSounds.zip`) | CC0 | https://opengameart.org/content/interface-sounds — also https://kenney.nl/assets/interface-sounds |
| `ambience/bunker_factory.ogg` | yd — **Factory ambiance** (`Factory.ogg`) | CC0 | https://opengameart.org/content/factory-ambiance |
| `ambience/machine_hum.ogg`, `fire/alarm_*.ogg` | rubberduck — **30 CC0 SFX loops** | CC0 | https://opengameart.org/content/30-cc0-sfx-loops (`machine_03`, `alarm_01`, `alarm_02`) |
| `combat/hit.ogg`, `combat/hit_alt.ogg` | StarNinjas — **10 Impact/Shield Blocks** | CC0 | https://opengameart.org/content/10-impactshield-blocks (`impact.3`, `impact.7`) |
| `incident/alarm_oneshot.wav` | bonzille — **Alarm Sound Effect** | CC0 | https://opengameart.org/content/alarm-sound-effect |

Godot Asset Library mirror used for discovery: Kenney UI Audio (Calinou, CC0) — https://godotengine.org/asset-library/asset/796. Shipped UI cues prefer the OGA Interface Sounds set above.

Mute preference: `user://last100_audio_mute.json` via Autoload `Last100Audio` (`scripts/game_audio.gd`). Facade redirect: prefers sibling `CrafteraAudio` (`play_ui` / `play_sfx` / `play_ambience` / `play_music` with streams) before local `AudioStreamPlayer`s.

## Cue map (event → asset)

| Event | Cue id | Asset |
| --- | --- | --- |
| Main menu enter | `menu.ambience` | `ambience/machine_hum.ogg` (quiet) |
| Bunker enter | `bunker.ambience` | `ambience/bunker_factory.ogg` |
| UI button press | `ui.click` | `ui/click.ogg` |
| Inventory open / close | `inventory.open` / `.close` | `ui/open.ogg` / `ui/close.ogg` |
| Scavenge hit / miss / hazard | `scavenge.*` | `loot/pickup.ogg` / `ui/error.ogg` / `incident/alert.ogg` |
| Loot / minigame reward sting | `loot.reward` | `loot/reward.ogg` |
| Expand bay build | `expand.build` | `expand/build.ogg` |
| Incident panel | `incident.alert` | `incident/alert.ogg` (+ fire alarm if fire event) |
| Attack interstitial | `attack.stinger` | `combat/hit.ogg` (fallback chain) |
| Room on fire | `fire.alarm` | `fire/alarm_loop.ogg` (loop; stub-safe if missing) |

## Packs used (curated, not full libraries)

- Kenney Interface Sounds (OGA zip) — UI / loot / expand / incident alert
- yd Factory ambiance — bunker bed
- rubberduck 30 CC0 SFX loops — machine hum + fire alarms
- StarNinjas impact blocks — combat hits
- bonzille alarm — incident oneshot

## Gaps

- No dedicated menu music bed (hum only).
- Attack uses combat hit, not a long siren (phone-friendly).
- Engine `CrafteraAudio` addon is not vendored into this Godot project yet — local players run until/unless linked.
- Full Kenney Impact / RPG Audio packs not vendored (size).
