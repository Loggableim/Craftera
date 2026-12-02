extends Node
## Thin presentation audio for THE LAST 100 Slice A.
## Prefers an engine/sibling audio facade when present; otherwise local
## AudioStreamPlayers. Phone-friendly volumes. Respects mute.
## Does not tick the kernel. Swap play() body later to redirect to engine audio.


const MUTE_PATH := "user://last100_audio_mute.json"
const BUS_MASTER := "Master"

## Cue → candidate paths (first existing wins). CC0 curated under assets/audio/.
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

const SFX_VOLUME_DB := -8.0
const AMBIENCE_VOLUME_DB := -22.0
const FIRE_VOLUME_DB := -16.0
const MENU_AMBIENCE_VOLUME_DB := -28.0
const SFX_POOL := 4

var muted: bool = false
var _stream_cache: Dictionary = {}
var _sfx_players: Array[AudioStreamPlayer] = []
var _sfx_index: int = 0
var _music: AudioStreamPlayer
var _fire: AudioStreamPlayer
var _current_music_cue: String = ""
var _facade: Object = null


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_load_mute()
	_resolve_facade()
	_ensure_players()
	_apply_mute_to_bus()


## Play a one-shot SFX cue. No-op when muted or missing asset.
func play(cue: String, volume_db: float = SFX_VOLUME_DB) -> void:
	if muted or cue.strip_edges() == "":
		return
	if _try_facade_play(cue, volume_db, false):
		return
	var stream: AudioStream = _stream_for(cue)
	if stream == null:
		return
	_ensure_players()
	var player: AudioStreamPlayer = _sfx_players[_sfx_index]
	_sfx_index = (_sfx_index + 1) % _sfx_players.size()
	player.stop()
	player.stream = stream
	player.volume_db = volume_db
	player.play()


## Loop ambience / music. Empty cue stops. Phone-friendly low volume.
func play_music(cue: String, volume_db: float = AMBIENCE_VOLUME_DB) -> void:
	if muted:
		stop_music()
		return
	if cue.strip_edges() == "":
		stop_music()
		return
	if _current_music_cue == cue and _music and _music.playing:
		_music.volume_db = volume_db
		return
	if _try_facade_play(cue, volume_db, true):
		_current_music_cue = cue
		return
	var stream: AudioStream = _stream_for(cue)
	if stream == null:
		stop_music()
		return
	_ensure_players()
	_configure_loop(stream, true)
	_music.stop()
	_music.stream = stream
	_music.volume_db = volume_db
	_music.play()
	_current_music_cue = cue


func stop_music() -> void:
	_current_music_cue = ""
	if _music and _music.playing:
		_music.stop()
	_try_facade_stop_music()


## Fire alarm loop while bunker rooms burn. Clear stub if asset missing.
func set_fire_alarm(active: bool) -> void:
	if not active or muted:
		if _fire and _fire.playing:
			_fire.stop()
		return
	if _try_facade_play("fire.alarm", FIRE_VOLUME_DB, true):
		return
	var stream: AudioStream = _stream_for("fire.alarm")
	if stream == null:
		## Stub: no fire SFX vendored yet — leave silent, API still callable.
		return
	_ensure_players()
	_configure_loop(stream, true)
	if _fire.stream == stream and _fire.playing:
		_fire.volume_db = FIRE_VOLUME_DB
		return
	_fire.stop()
	_fire.stream = stream
	_fire.volume_db = FIRE_VOLUME_DB
	_fire.play()


func set_muted(value: bool) -> void:
	muted = value
	_save_mute()
	_apply_mute_to_bus()
	if muted:
		stop_music()
		if _fire and _fire.playing:
			_fire.stop()


func toggle_mute() -> bool:
	set_muted(not muted)
	return muted


func is_muted() -> bool:
	return muted or _bus_muted()


## Scene helpers — keep call sites one-liners.

func enter_main_menu() -> void:
	set_fire_alarm(false)
	play_music("menu.ambience", MENU_AMBIENCE_VOLUME_DB)


func enter_bunker() -> void:
	play_music("bunker.ambience", AMBIENCE_VOLUME_DB)


func leave_bunker_overlay() -> void:
	## Mini-games keep bunker bed low; do not restart.
	if _current_music_cue != "bunker.ambience":
		play_music("bunker.ambience", AMBIENCE_VOLUME_DB)


func ui_click() -> void:
	play("ui.click", -10.0)


func reward() -> void:
	play("loot.reward", -6.0)


func feedback(kind: String) -> void:
	match kind:
		"ok", "success", "hit":
			play("scavenge.hit", -9.0)
		"hazard", "warn":
			play("scavenge.hazard", -7.0)
		"bad", "miss", "fail":
			play("scavenge.miss", -8.0)
		_:
			pass


func _ensure_players() -> void:
	if _music == null:
		_music = AudioStreamPlayer.new()
		_music.name = "Music"
		_music.bus = BUS_MASTER
		add_child(_music)
	if _fire == null:
		_fire = AudioStreamPlayer.new()
		_fire.name = "FireAlarm"
		_fire.bus = BUS_MASTER
		add_child(_fire)
	while _sfx_players.size() < SFX_POOL:
		var player := AudioStreamPlayer.new()
		player.name = "Sfx%s" % str(_sfx_players.size())
		player.bus = BUS_MASTER
		add_child(player)
		_sfx_players.append(player)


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


func _configure_loop(stream: AudioStream, looping: bool) -> void:
	if stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = looping
	elif stream is AudioStreamWAV:
		(stream as AudioStreamWAV).loop_mode = (
			AudioStreamWAV.LOOP_FORWARD if looping else AudioStreamWAV.LOOP_DISABLED
		)
	elif stream is AudioStreamMP3:
		(stream as AudioStreamMP3).loop = looping


func _resolve_facade() -> void:
	## Sibling engine audio: Autoload / class named EngineAudio, GameAudioFacade, etc.
	_facade = null
	for name in ["CrafteraAudio", "EngineAudio", "GameAudioFacade", "HostAudio"]:
		if Engine.has_singleton(name):
			_facade = Engine.get_singleton(name)
			return
		var tree := get_tree()
		if tree and tree.root:
			var node: Node = tree.root.get_node_or_null(name)
			if node:
				_facade = node
				return


func _try_facade_play(cue: String, volume_db: float, music: bool) -> bool:
	## CrafteraAudio (sibling) takes AudioStream + opts — not cue strings.
	if _facade == null:
		_resolve_facade()
	if _facade == null:
		return false
	var stream: AudioStream = _stream_for(cue)
	if stream == null:
		return false
	var opts := {"volume_db": volume_db}
	if music:
		_configure_loop(stream, true)
		if cue.begins_with("bunker.") or cue.begins_with("menu.") or cue == "fire.alarm":
			if _facade.has_method("play_ambience"):
				_facade.call("play_ambience", stream, opts)
				return true
		if _facade.has_method("play_music"):
			## Engine signature: play_music(stream, opts) — not (cue, db).
			_facade.call("play_music", stream, opts)
			return true
	else:
		if cue.begins_with("ui.") or cue.begins_with("inventory."):
			if _facade.has_method("play_ui"):
				_facade.call("play_ui", stream, opts)
				return true
		if _facade.has_method("play_sfx"):
			_facade.call("play_sfx", stream, opts)
			return true
	if _facade.has_method("play_cue"):
		_facade.call("play_cue", cue, volume_db)
		return true
	if _facade.has_method("play") and typeof(_facade.get("play")) != TYPE_NIL:
		## Avoid calling Node.play; only game facades with a play(cue) API.
		pass
	return false


func _try_facade_stop_music() -> void:
	if _facade == null:
		return
	if _facade.has_method("stop_music"):
		_facade.call("stop_music")
	elif _facade.has_method("stop_bus"):
		_facade.call("stop_bus", &"Ambience")
		_facade.call("stop_bus", &"Music")


func _bus_muted() -> bool:
	var idx: int = AudioServer.get_bus_index(BUS_MASTER)
	if idx < 0:
		return false
	return AudioServer.is_bus_mute(idx)


func _apply_mute_to_bus() -> void:
	## Soft mute: do not force-unmute Master if the OS / user already muted it.
	var idx: int = AudioServer.get_bus_index(BUS_MASTER)
	if idx < 0:
		return
	if muted:
		AudioServer.set_bus_mute(idx, true)


func _load_mute() -> void:
	muted = false
	if not FileAccess.file_exists(MUTE_PATH):
		return
	var file := FileAccess.open(MUTE_PATH, FileAccess.READ)
	if file == null:
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if parsed is Dictionary:
		muted = bool((parsed as Dictionary).get("muted", false))


func _save_mute() -> void:
	var file := FileAccess.open(MUTE_PATH, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({"muted": muted}))
	file.close()
