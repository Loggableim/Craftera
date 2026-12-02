# Craftera engine audio

Shared **Godot 4** audio layer: default bus layout, autoload facade, Asset Store notes. Game-specific cue maps and stingers belong in each title (THE LAST 100 sibling audio pass).

| Path | Role |
| --- | --- |
| `default_bus_layout.tres` | Buses: **Master → Music / SFX / UI / Ambience** |
| `audio_manager.gd` | Autoload facade (`CrafteraAudio`) |
| `audio_buses.gd` | `CrafteraAudioBuses` name constants |
| `plugin.cfg` / `plugin.gd` | Optional editor plugin (registers autoload) |
| `GODOT_ASSET_STORE_NOTES.md` | `#audio` evaluate / adopt / skip |
| `../assets/audio/kenney-ui-audio/` | CC0 curated UI clicks (Kenney / AssetLib 796) |
| `samples/` | Pointer only — WAVs live under `runtime/assets/audio/` |

## How a game wires this

1. Copy or symlink into the Godot project:  
   `runtime/audio/` → `res://addons/craftera_audio/`
2. Enable **Craftera Audio** under Project → Plugins (or manually autoload `audio_manager.gd` as **`CrafteraAudio`**).
3. Set **Audio → Buses → Default Bus Layout** to  
   `res://addons/craftera_audio/default_bus_layout.tres`  
   (`ensure_default_buses()` also creates missing child buses at runtime).
4. Keep path keys / stingers in the **game**; call the facade only.

## Sibling (THE LAST 100 game audio) — call surface

```gdscript
CrafteraAudio.play_ui(preload("res://vendor/audio/kenney-ui-audio/click1.wav"))
CrafteraAudio.play_sfx(stream, {"volume_db": -2.0, "pitch_scale": 1.05})
CrafteraAudio.play_music(menu_theme, {"fade_sec": 0.8})
CrafteraAudio.play_ambience(loop_stream)
CrafteraAudio.stop_music(0.4)
CrafteraAudio.set_bus_linear(CrafteraAudioBuses.MUSIC, music_slider.value)
CrafteraAudio.set_bus_mute(CrafteraAudioBuses.SFX, muted)
```

Buses: `Master`, `Music`, `SFX`, `UI`, `Ambience` (`CrafteraAudioBuses.*`).

## License policy

- **Shippable samples:** CC0 only (index in `runtime/assets/LICENSE_INDEX.md` when packs land).
- **MIT / code plugins:** OK; document in `GODOT_ASSET_STORE_NOTES.md`.
- Proprietary / CC BY sample packs: **skip** for commercial ship of the shared tree.
