extends Node
## THE LAST 100 Slice A cue map → CrafteraAudio (engine facade).
## Owns event→asset paths under assets/audio/ (CC0). Playback goes through
## Autoload CrafteraAudio when present; local AudioStreamPlayers are fallback only.
## Mute: persists via user://last100_audio_mute.json. Menu Mute is respected
## across launches — never wipe or force-unmute over the player's choice.


const MUTE_PATH := "user://last100_audio_mute.json"
const VOICE_LANGUAGE_PATH := "user://last100_voice_language.json"
const VOICE_ROOT := "res://assets/audio/voice/"
const VOICE_CATALOG := VOICE_ROOT + "cues.json"

## Cue → candidate paths (first existing wins). See assets/audio/CUE_MAP.md.
const CUE_PATHS := {
	"ui.click": ["res://assets/audio/ui/click.ogg"],
	"ui.confirm": ["res://assets/audio/ui/confirm.ogg"],
	"ui.open": ["res://assets/audio/ui/open.ogg"],
	"ui.close": ["res://assets/audio/ui/close.ogg"],
	"ui.error": ["res://assets/audio/ui/error.ogg"],
	"ui.select": ["res://assets/audio/ui/select.ogg"],
	"ui.switch": ["res://assets/audio/ui/switch.ogg"],
	"menu.ambience": ["res://assets/audio/ambience/machine_hum.ogg"],
	"bunker.ambience": [
		"res://assets/audio/ambience/bunker_factory.ogg",
		"res://assets/audio/ambience/machine_hum.ogg",
	],
	"loot.pickup": ["res://assets/audio/loot/pickup.ogg"],
	"loot.reward": [
		"res://assets/audio/loot/reward.ogg",
		"res://assets/audio/ui/confirm.ogg",
	],
	"scavenge.hit": [
		"res://assets/audio/loot/pickup.ogg",
		"res://assets/audio/combat/hit.ogg",
	],
	"scavenge.miss": ["res://assets/audio/ui/error.ogg"],
	"scavenge.hazard": [
		"res://assets/audio/incident/alert.ogg",
		"res://assets/audio/ui/error.ogg",
	],
	"expand.build": [
		"res://assets/audio/expand/build.ogg",
		"res://assets/audio/ui/confirm.ogg",
	],
	"inventory.open": ["res://assets/audio/ui/open.ogg"],
	"inventory.close": ["res://assets/audio/ui/close.ogg"],
	"incident.alert": [
		"res://assets/audio/incident/alert.ogg",
		"res://assets/audio/incident/alarm_oneshot.wav",
	],
	"attack.stinger": [
		"res://assets/audio/combat/hit.ogg",
		"res://assets/audio/incident/alarm_oneshot.wav",
	],
	"combat.hit": [
		"res://assets/audio/combat/hit.ogg",
		"res://assets/audio/combat/hit_alt.ogg",
	],
	"fire.alarm": [
		"res://assets/audio/fire/alarm_loop.ogg",
		"res://assets/audio/fire/alarm_pulse.ogg",
		"res://assets/audio/incident/alarm_oneshot.wav",
	],
}

## Quiet defaults — beds stay under clicks; never blast over system volume.
const SFX_VOLUME_DB := -10.0
const AMBIENCE_VOLUME_DB := -22.0
const FIRE_VOLUME_DB := -18.0
const MENU_AMBIENCE_VOLUME_DB := -28.0
const UI_CLICK_VOLUME_DB := -8.0
const REWARD_VOLUME_DB := -8.0
const BUILD_VOLUME_DB := -8.0
const FALLBACK_POOL := 4

var muted: bool = false
var _stream_cache: Dictionary = {}
var _current_music_cue: String = ""
var _saved_bed_cue: String = ""
var _bed_volume_db: float = AMBIENCE_VOLUME_DB
var _fire_active: bool = false
var _fire_requested: bool = false
## Fallback players only when CrafteraAudio is not autoloaded.
var _fallback_sfx: Array[AudioStreamPlayer] = []
var _fallback_sfx_i: int = 0
var _fallback_music: AudioStreamPlayer
var _fallback_fire: AudioStreamPlayer
var _voice_player: AudioStreamPlayer
var _voice_language: String = ""


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_load_mute()
	_load_voice_language()
	_apply_mute()
	print("Last100Audio: boot mute=%s beds=%.1f/%.1f" % [str(muted), MENU_AMBIENCE_VOLUME_DB, AMBIENCE_VOLUME_DB])


func play(cue: String, volume_db: float = SFX_VOLUME_DB) -> void:
	if muted or cue.strip_edges() == "":
		return
	var stream: AudioStream = _stream_for(cue)
	if stream == null:
		return
	var db: float = volume_db
	if cue == "expand.build" and is_equal_approx(volume_db, SFX_VOLUME_DB):
		db = BUILD_VOLUME_DB
	elif cue == "ui.confirm" and is_equal_approx(volume_db, SFX_VOLUME_DB):
		db = UI_CLICK_VOLUME_DB
	var facade: Node = _craftera()
	if facade:
		var opts := {"volume_db": db}
		if _is_ui_cue(cue) and facade.has_method("play_ui"):
			facade.call("play_ui", stream, opts)
		elif facade.has_method("play_sfx"):
			facade.call("play_sfx", stream, opts)
		return
	_play_fallback_oneshot(stream, db)


func play_music(cue: String, volume_db: float = AMBIENCE_VOLUME_DB) -> void:
	if muted:
		stop_music()
		return
	if cue.strip_edges() == "":
		stop_music()
		return
	if _current_music_cue == cue and not _fire_active:
		return
	var stream: AudioStream = _stream_for(cue)
	if stream == null:
		stop_music()
		return
	_current_music_cue = cue
	_bed_volume_db = volume_db
	var facade: Node = _craftera()
	if facade:
		var opts := {"volume_db": volume_db, "loop": true, "fade_sec": 0.35}
		## Beds use Ambience bus; keep Music free for future score.
		if facade.has_method("play_ambience"):
			facade.call("stop_bus", &"Ambience")
			facade.call("play_ambience", stream, opts)
		elif facade.has_method("play_music"):
			facade.call("play_music", stream, opts)
		return
	_play_fallback_loop(_ensure_fallback_music(), stream, volume_db)


func stop_music() -> void:
	_current_music_cue = ""
	var facade: Node = _craftera()
	if facade:
		if facade.has_method("stop_bus"):
			facade.call("stop_bus", &"Ambience")
		if facade.has_method("stop_music"):
			facade.call("stop_music", 0.2)
		return
	if _fallback_music and _fallback_music.playing:
		_fallback_music.stop()


## Fire alarm while bunker rooms burn. Silent stub if asset missing.
func set_fire_alarm(active: bool) -> void:
	_fire_requested = active
	if not active or muted:
		if not _fire_active:
			return
		_stop_fire()
		## Restore bunker bed after extinguish.
		if _current_music_cue == "bunker.ambience":
			_current_music_cue = ""
			play_music("bunker.ambience", _bed_volume_db)
		return
	if _fire_active:
		return
	var stream: AudioStream = _stream_for("fire.alarm")
	if stream == null:
		return
	_fire_active = true
	var facade: Node = _craftera()
	if facade and facade.has_method("play_ambience"):
		## Second ambience voice / replace bed with quiet alarm loop (phone-friendly).
		facade.call("play_ambience", stream, {"volume_db": FIRE_VOLUME_DB, "loop": true})
		return
	_play_fallback_loop(_ensure_fallback_fire(), stream, FIRE_VOLUME_DB)


func set_muted(value: bool) -> void:
	muted = value
	_save_mute()
	_apply_mute()
	if muted:
		stop_voice()
		_saved_bed_cue = _current_music_cue
		stop_music()
		_stop_fire()
	else:
		_force_unmute_buses()
		if _saved_bed_cue != "":
			var cue: String = _saved_bed_cue
			_saved_bed_cue = ""
			play_music(cue, _bed_volume_db)
		if _fire_requested:
			set_fire_alarm(true)


func toggle_mute() -> bool:
	set_muted(not muted)
	print("Last100Audio: mute=%s" % str(muted))
	return muted


func is_muted() -> bool:
	return muted


func _system_voice_language(locale: String) -> String:
	var language := locale.strip_edges().to_lower().replace("-", "_").get_slice("_", 0)
	return "de" if language == "de" else "en"


func _load_voice_language() -> void:
	_voice_language = _system_voice_language(OS.get_locale())
	if not FileAccess.file_exists(VOICE_LANGUAGE_PATH):
		return
	var file := FileAccess.open(VOICE_LANGUAGE_PATH, FileAccess.READ)
	if file == null:
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	if parsed is Dictionary and str(parsed.get("language", "")) in ["de", "en"]:
		_voice_language = str(parsed["language"])


func voice_language() -> String:
	return _voice_language if _voice_language in ["de", "en"] else _system_voice_language(OS.get_locale())


func voice_text(cue: String) -> String:
	if not cue.is_valid_identifier() or not FileAccess.file_exists(VOICE_CATALOG):
		return ""
	var file := FileAccess.open(VOICE_CATALOG, FileAccess.READ)
	if file == null:
		return ""
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	return _voice_text_from_catalog(parsed, cue)


func _voice_text_from_catalog(catalog: Variant, cue: String) -> String:
	if not catalog is Dictionary:
		return ""
	for language in [voice_language(), "en"]:
		var entries: Variant = catalog.get(language, {})
		if entries is Dictionary:
			var value: Variant = entries.get(cue, "")
			if value is String and not value.strip_edges().is_empty():
				return value
	return ""


func set_voice_language(locale: String) -> bool:
	var language := locale.strip_edges().to_lower().replace("-", "_").get_slice("_", 0)
	if language not in ["de", "en"]:
		return false
	var temp_path := VOICE_LANGUAGE_PATH + ".tmp"
	var file := FileAccess.open(temp_path, FileAccess.WRITE)
	if file == null:
		return false
	var written := file.store_string(JSON.stringify({"language": language}))
	file.flush()
	var write_error := file.get_error()
	file.close()
	if not written or write_error != OK or DirAccess.rename_absolute(temp_path, VOICE_LANGUAGE_PATH) != OK:
		DirAccess.remove_absolute(temp_path)
		return false
	stop_voice()
	_voice_language = language
	return true


func play_voice(cue: String) -> bool:
	# Always clear the previous page, including for unavailable or muted cues.
	stop_voice()
	if muted or not cue.is_valid_identifier():
		return false
	var stream := _voice_stream_for(cue)
	if stream == null:
		return false
	if _voice_player == null:
		_voice_player = AudioStreamPlayer.new()
		_voice_player.name = "VoicePlayer"
		_voice_player.bus = &"Master"
		_voice_player.volume_db = -5.0
		add_child(_voice_player)
	_voice_player.stream = stream
	_voice_player.play()
	return true


func stop_voice() -> void:
	if is_instance_valid(_voice_player):
		_voice_player.stop()
		_voice_player.stream = null


func _voice_stream_for(cue: String) -> AudioStream:
	var path := VOICE_ROOT + voice_language() + "/" + cue + ".mp3"
	if ResourceLoader.exists(path):
		return load(path) as AudioStream
	# Local raw clips are also usable before editor import; packaged resources
	# normally follow the imported ResourceLoader path above.
	if FileAccess.file_exists(path):
		var data := FileAccess.get_file_as_bytes(path)
		if not data.is_empty():
			var stream := AudioStreamMP3.new()
			stream.data = data
			return stream
	return null


func enter_main_menu() -> void:
	_fire_requested = false
	_stop_fire()
	if muted:
		_saved_bed_cue = "menu.ambience"
		_bed_volume_db = MENU_AMBIENCE_VOLUME_DB
		return
	play_music("menu.ambience", MENU_AMBIENCE_VOLUME_DB)


func enter_bunker() -> void:
	if muted:
		if _saved_bed_cue != "bunker.ambience":
			_saved_bed_cue = "bunker.ambience"
			_bed_volume_db = AMBIENCE_VOLUME_DB
		return
	if _fire_active and _current_music_cue == "bunker.ambience":
		return
	play_music("bunker.ambience", AMBIENCE_VOLUME_DB)


func ui_click() -> void:
	play("ui.click", UI_CLICK_VOLUME_DB)


func ui_confirm() -> void:
	play("ui.confirm", UI_CLICK_VOLUME_DB)


func reward() -> void:
	play("loot.reward", REWARD_VOLUME_DB)


func feedback(kind: String) -> void:
	match kind:
		"ok", "success", "hit":
			play("scavenge.hit", -5.0)
		"hazard", "warn":
			play("scavenge.hazard", -4.0)
		"bad", "miss", "fail":
			play("scavenge.miss", -5.0)
		_:
			pass


func _craftera() -> Node:
	var tree := get_tree()
	if tree == null or tree.root == null:
		return null
	return tree.root.get_node_or_null("CrafteraAudio")


func _is_ui_cue(cue: String) -> bool:
	return cue.begins_with("ui.") or cue.begins_with("inventory.")


func _stream_for(cue: String) -> AudioStream:
	if _stream_cache.has(cue):
		return _stream_cache[cue] as AudioStream
	var paths: Variant = CUE_PATHS.get(cue, [])
	if paths is Array:
		for path_variant in paths:
			var path: String = str(path_variant)
			if path.is_empty() or not ResourceLoader.exists(path):
				continue
			var stream: AudioStream = load(path) as AudioStream
			if stream:
				_stream_cache[cue] = stream
				return stream
	_stream_cache[cue] = null
	return null


func _stop_fire() -> void:
	_fire_active = false
	if _fallback_fire and _fallback_fire.playing:
		_fallback_fire.stop()
	var facade: Node = _craftera()
	if facade and facade.has_method("stop_bus"):
		## Fire shares Ambience — clear bus; set_fire_alarm(false) may restart bunker bed.
		facade.call("stop_bus", &"Ambience")


func _force_unmute_buses() -> void:
	## Clear Master + child mute flags (Redmi AudioTrack [mute] recovery).
	for bus_name in ["Master", "Music", "SFX", "UI", "Ambience"]:
		var idx: int = AudioServer.get_bus_index(bus_name)
		if idx >= 0:
			AudioServer.set_bus_mute(idx, false)
	var facade: Node = _craftera()
	if facade and facade.has_method("set_bus_mute"):
		facade.call("set_bus_mute", &"Master", false)


func _apply_mute() -> void:
	if not muted:
		_force_unmute_buses()
		return
	var facade: Node = _craftera()
	if facade and facade.has_method("set_bus_mute"):
		facade.call("set_bus_mute", &"Master", true)
		return
	var idx: int = AudioServer.get_bus_index("Master")
	if idx >= 0:
		AudioServer.set_bus_mute(idx, true)


func _play_fallback_oneshot(stream: AudioStream, volume_db: float) -> void:
	_ensure_fallback_pool()
	var player: AudioStreamPlayer = _fallback_sfx[_fallback_sfx_i]
	_fallback_sfx_i = (_fallback_sfx_i + 1) % _fallback_sfx.size()
	player.stop()
	player.stream = stream
	player.volume_db = volume_db
	player.play()


func _play_fallback_loop(player: AudioStreamPlayer, stream: AudioStream, volume_db: float) -> void:
	if player == null:
		return
	if stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = true
	elif stream is AudioStreamWAV:
		(stream as AudioStreamWAV).loop_mode = AudioStreamWAV.LOOP_FORWARD
	player.stop()
	player.stream = stream
	player.volume_db = volume_db
	player.play()


func _ensure_fallback_pool() -> void:
	while _fallback_sfx.size() < FALLBACK_POOL:
		var p := AudioStreamPlayer.new()
		p.name = "FallbackSfx%s" % str(_fallback_sfx.size())
		add_child(p)
		_fallback_sfx.append(p)


func _ensure_fallback_music() -> AudioStreamPlayer:
	if _fallback_music == null:
		_fallback_music = AudioStreamPlayer.new()
		_fallback_music.name = "FallbackMusic"
		add_child(_fallback_music)
	return _fallback_music


func _ensure_fallback_fire() -> AudioStreamPlayer:
	if _fallback_fire == null:
		_fallback_fire = AudioStreamPlayer.new()
		_fallback_fire.name = "FallbackFire"
		add_child(_fallback_fire)
	return _fallback_fire


func _load_mute() -> void:
	muted = false
	if not FileAccess.file_exists(MUTE_PATH):
		return
	var file := FileAccess.open(MUTE_PATH, FileAccess.READ)
	if file == null:
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if parsed is Dictionary and parsed.has("muted"):
		muted = bool(parsed["muted"])


func _save_mute() -> void:
	var file := FileAccess.open(MUTE_PATH, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({"muted": muted}))
	file.close()
