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

## Packaged QA evidence

Signed Android QA v4, SHA-256 `7ad100ed2d62b10159ff27a7d8e29ab55433f14354c6f9d159b1f7e5b3cc864d`, contains 18 audio import records. The staged-source manifest matches the current source bytes for all 18 samples. Every remap resolves to an APK entry whose SHA-256 matches the staged import manifest. The English and German voice cue catalog is included as text. No recorded voice or imported MP3 stream is present.

The Kenney, yd, StarNinjas and bonzille publication records identify their packs as CC0. The rubberduck loop source is recorded above; its upstream page could not be independently retrieved for this check. APK hashes establish which staged media were packaged. The exact upstream file-by-file comparison and listening on the target device are separate checks.

## Gaps

- No dedicated menu music bed (hum only).
- Attack uses combat hit, not a long siren (phone-friendly).
- The vendored `CrafteraAudio` autoload is enabled. `Last100Audio` retains local player fallbacks if the facade is unavailable.
- Full Kenney Impact / RPG Audio packs not vendored (size).
