extends Node
## THE LAST 100 Slice A cue map → CrafteraAudio (engine facade).
## Owns event→asset paths under assets/audio/ (CC0). Playback goes through
## Autoload CrafteraAudio when present; local AudioStreamPlayers are fallback only.
## Mute: boot force-unmutes Master+children (diagnose #8); menu Mute toggles
## mid-session via user://last100_audio_mute.json (next launch starts unmuted).


const MUTE_PATH := "user://last100_audio_mute.json"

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

## Diagnose #8/#9: Redmi AudioTrack [mute] was mostly STREAM_MUSIC=0 + quiet beds.
## Phone-audible levels (under 0 dB peak); Master force-unmuted on boot; boot chirp.
const SFX_VOLUME_DB := -2.0
const AMBIENCE_VOLUME_DB := -8.0
const FIRE_VOLUME_DB := -8.0
const MENU_AMBIENCE_VOLUME_DB := -10.0
const UI_CLICK_VOLUME_DB := -2.0
const REWARD_VOLUME_DB := -1.0
const BUILD_VOLUME_DB := -1.0
const BOOT_CHIRP_VOLUME_DB := -1.0
const FALLBACK_POOL := 4

var muted: bool = false
var _stream_cache: Dictionary = {}
var _current_music_cue: String = ""
var _saved_bed_cue: String = ""
var _fire_active: bool = false
var _boot_chirp_done: bool = false
## Fallback players only when CrafteraAudio is not autoloaded.
var _fallback_sfx: Array[AudioStreamPlayer] = []
var _fallback_sfx_i: int = 0
var _fallback_music: AudioStreamPlayer
var _fallback_fire: AudioStreamPlayer


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	## Boot always starts audible — ignore stuck user:// mute from prior smokes.
	muted = false
	_save_mute()
	_force_unmute_buses()
	call_deferred("_boot_unmute_pass")
	## Second pass after scene beds attach (Android AudioTrack often silent for ~1s).
	var tree := get_tree()
	if tree:
		tree.create_timer(0.6).timeout.connect(_boot_unmute_pass)
		tree.create_timer(1.5).timeout.connect(_boot_unmute_pass)


func _notification(what: int) -> void:
	## Android can leave AudioTrack muted after focus loss; clear on resume.
	if what == NOTIFICATION_APPLICATION_FOCUS_IN and not muted:
		_boot_unmute_pass()


func _boot_unmute_pass() -> void:
	if muted:
		return
	_force_unmute_buses()
	## Raise Master to unity if a prior session left it ducked.
	var master_idx: int = AudioServer.get_bus_index("Master")
	if master_idx >= 0 and AudioServer.get_bus_volume_db(master_idx) < -6.0:
		AudioServer.set_bus_volume_db(master_idx, 0.0)
	var master_muted: bool = master_idx >= 0 and AudioServer.is_bus_mute(master_idx)
	## Audible probe so MIUI AudioTrack leaves [mute] even before menu bed attaches.
	if not _boot_chirp_done:
		_boot_chirp_done = true
		var msg := (
			"Last100Audio: boot unmuted master_mute=%s beds=%.1f/%.1f click=%.1f"
			% [str(master_muted), MENU_AMBIENCE_VOLUME_DB, AMBIENCE_VOLUME_DB, UI_CLICK_VOLUME_DB]
		)
		print(msg)
		push_warning(msg)
		play("ui.confirm", BOOT_CHIRP_VOLUME_DB)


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
	if not active or muted:
		var was: bool = _fire_active
		_stop_fire()
		## Restore bunker bed after extinguish.
		if was and _current_music_cue == "bunker.ambience":
			_current_music_cue = ""
			play_music("bunker.ambience", AMBIENCE_VOLUME_DB)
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
		_saved_bed_cue = _current_music_cue
		stop_music()
		_stop_fire()
	else:
		_force_unmute_buses()
		if _saved_bed_cue != "":
			var cue: String = _saved_bed_cue
			_saved_bed_cue = ""
			play_music(cue)


func toggle_mute() -> bool:
	set_muted(not muted)
	print("Last100Audio: mute=%s" % str(muted))
	return muted


func is_muted() -> bool:
	return muted


func enter_main_menu() -> void:
	if not muted:
		_force_unmute_buses()
	_stop_fire()
	play_music("menu.ambience", MENU_AMBIENCE_VOLUME_DB)


func enter_bunker() -> void:
	if not muted:
		_force_unmute_buses()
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


func _save_mute() -> void:
	var file := FileAccess.open(MUTE_PATH, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({"muted": muted}))
	file.close()
