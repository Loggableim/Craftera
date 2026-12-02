extends Node
## Craftera engine audio facade (autoload as `CrafteraAudio`).
##
## Games call play_sfx / play_music / play_ui / play_ambience and bus volume helpers.
## Cue wiring, path keys, and stingers stay in the game project — this layer only
## owns buses, pooling, and a stable API.
##
## Wire-up: copy/symlink runtime/audio → res://addons/craftera_audio, set default bus
## layout, autoload this script as CrafteraAudio. See runtime/audio/README.md.


const DEFAULT_SFX_POOL := 12
const DEFAULT_UI_POOL := 6
const DEFAULT_AMBIENCE_POOL := 2

@export var sfx_pool_size: int = DEFAULT_SFX_POOL
@export var ui_pool_size: int = DEFAULT_UI_POOL
@export var ambience_pool_size: int = DEFAULT_AMBIENCE_POOL
@export var ensure_buses_on_ready: bool = true

var _sfx_pool: Array[AudioStreamPlayer] = []
var _ui_pool: Array[AudioStreamPlayer] = []
var _ambience_pool: Array[AudioStreamPlayer] = []
var _music_a: AudioStreamPlayer
var _music_b: AudioStreamPlayer
var _music_active: AudioStreamPlayer
var _music_fade_tween: Tween


func _ready() -> void:
	if ensure_buses_on_ready:
		ensure_default_buses()
	_build_pools()
	_music_a = _make_player(CrafteraAudioBuses.MUSIC, "MusicA")
	_music_b = _make_player(CrafteraAudioBuses.MUSIC, "MusicB")
	_music_active = _music_a
	add_child(_music_a)
	add_child(_music_b)


## Create missing Master children: Music, SFX, UI, Ambience. Idempotent.
func ensure_default_buses() -> void:
	if AudioServer.get_bus_index(CrafteraAudioBuses.MASTER) < 0:
		push_warning("CrafteraAudio: Master bus missing; Godot always provides Master.")
	for bus_name in CrafteraAudioBuses.CHILD_BUSES:
		if AudioServer.get_bus_index(bus_name) >= 0:
			continue
		var idx := AudioServer.bus_count
		AudioServer.add_bus(idx)
		AudioServer.set_bus_name(idx, bus_name)
		AudioServer.set_bus_send(idx, CrafteraAudioBuses.MASTER)


func play_sfx(stream: AudioStream, opts: Dictionary = {}) -> AudioStreamPlayer:
	return _play_pooled(_sfx_pool, stream, CrafteraAudioBuses.SFX, opts)


func play_ui(stream: AudioStream, opts: Dictionary = {}) -> AudioStreamPlayer:
	return _play_pooled(_ui_pool, stream, CrafteraAudioBuses.UI, opts)


func play_ambience(stream: AudioStream, opts: Dictionary = {}) -> AudioStreamPlayer:
	var merged := opts.duplicate()
	if not merged.has("loop"):
		merged["loop"] = true
	return _play_pooled(_ambience_pool, stream, CrafteraAudioBuses.AMBIENCE, merged)


## Crossfade music onto the Music bus. opts: volume_db, fade_sec (default 0.5), loop (default true).
func play_music(stream: AudioStream, opts: Dictionary = {}) -> AudioStreamPlayer:
	if stream == null:
		push_warning("CrafteraAudio.play_music: null stream")
		return null
	var fade_sec: float = float(opts.get("fade_sec", 0.5))
	var volume_db: float = float(opts.get("volume_db", 0.0))
	var loop: bool = bool(opts.get("loop", true))
	_apply_loop(stream, loop)

	var incoming: AudioStreamPlayer = _music_b if _music_active == _music_a else _music_a
	var outgoing: AudioStreamPlayer = _music_active

	incoming.stop()
	incoming.stream = stream
	incoming.volume_db = -80.0 if fade_sec > 0.0 else volume_db
	incoming.play()

	if _music_fade_tween != null and _music_fade_tween.is_valid():
		_music_fade_tween.kill()
	if fade_sec <= 0.0:
		outgoing.stop()
		incoming.volume_db = volume_db
		_music_active = incoming
		return incoming

	_music_fade_tween = create_tween()
	_music_fade_tween.set_parallel(true)
	_music_fade_tween.tween_property(incoming, "volume_db", volume_db, fade_sec)
	_music_fade_tween.tween_property(outgoing, "volume_db", -80.0, fade_sec)
	_music_fade_tween.chain().tween_callback(func() -> void:
		outgoing.stop()
		outgoing.volume_db = volume_db
	)
	_music_active = incoming
	return incoming


func stop_music(fade_sec: float = 0.25) -> void:
	if _music_active == null:
		return
	if fade_sec <= 0.0:
		_music_a.stop()
		_music_b.stop()
		return
	if _music_fade_tween != null and _music_fade_tween.is_valid():
		_music_fade_tween.kill()
	var target := _music_active
	_music_fade_tween = create_tween()
	_music_fade_tween.tween_property(target, "volume_db", -80.0, fade_sec)
	_music_fade_tween.tween_callback(func() -> void:
		_music_a.stop()
		_music_b.stop()
	)


func stop_bus(bus_name: StringName) -> void:
	match bus_name:
		CrafteraAudioBuses.MUSIC:
			stop_music(0.0)
		CrafteraAudioBuses.SFX:
			for p in _sfx_pool:
				p.stop()
		CrafteraAudioBuses.UI:
			for p in _ui_pool:
				p.stop()
		CrafteraAudioBuses.AMBIENCE:
			for p in _ambience_pool:
				p.stop()
		_:
			push_warning("CrafteraAudio.stop_bus: unknown bus %s" % bus_name)


func set_bus_volume_db(bus_name: StringName, volume_db: float) -> void:
	var idx := AudioServer.get_bus_index(bus_name)
	if idx < 0:
		push_warning("CrafteraAudio: bus not found: %s" % bus_name)
		return
	AudioServer.set_bus_volume_db(idx, volume_db)


func get_bus_volume_db(bus_name: StringName) -> float:
	var idx := AudioServer.get_bus_index(bus_name)
	if idx < 0:
		return 0.0
	return AudioServer.get_bus_volume_db(idx)


## Linear 0..1 helper for settings sliders.
func set_bus_linear(bus_name: StringName, linear: float) -> void:
	var v := clampf(linear, 0.0, 1.0)
	set_bus_volume_db(bus_name, linear_to_db(v) if v > 0.0001 else -80.0)


func get_bus_linear(bus_name: StringName) -> float:
	var db := get_bus_volume_db(bus_name)
	if db <= -79.0:
		return 0.0
	return clampf(db_to_linear(db), 0.0, 1.0)


func set_bus_mute(bus_name: StringName, muted: bool) -> void:
	var idx := AudioServer.get_bus_index(bus_name)
	if idx < 0:
		return
	AudioServer.set_bus_mute(idx, muted)


func is_music_playing() -> bool:
	return _music_active != null and _music_active.playing


func _build_pools() -> void:
	_sfx_pool.clear()
	_ui_pool.clear()
	_ambience_pool.clear()
	for i in sfx_pool_size:
		var p := _make_player(CrafteraAudioBuses.SFX, "SFX_%d" % i)
		add_child(p)
		_sfx_pool.append(p)
	for i in ui_pool_size:
		var p := _make_player(CrafteraAudioBuses.UI, "UI_%d" % i)
		add_child(p)
		_ui_pool.append(p)
	for i in ambience_pool_size:
		var p := _make_player(CrafteraAudioBuses.AMBIENCE, "Ambience_%d" % i)
		add_child(p)
		_ambience_pool.append(p)


func _make_player(bus: StringName, node_name: String) -> AudioStreamPlayer:
	var p := AudioStreamPlayer.new()
	p.name = node_name
	p.bus = String(bus)
	return p


func _play_pooled(
	pool: Array[AudioStreamPlayer],
	stream: AudioStream,
	bus: StringName,
	opts: Dictionary
) -> AudioStreamPlayer:
	if stream == null:
		push_warning("CrafteraAudio: null stream on bus %s" % bus)
		return null
	var player := _claim_player(pool)
	if player == null:
		push_warning("CrafteraAudio: pool exhausted for bus %s" % bus)
		return null
	_apply_loop(stream, bool(opts.get("loop", false)))
	player.stream = stream
	player.bus = String(bus)
	player.volume_db = float(opts.get("volume_db", 0.0))
	player.pitch_scale = float(opts.get("pitch_scale", 1.0))
	player.play(float(opts.get("from_sec", 0.0)))
	return player


func _claim_player(pool: Array[AudioStreamPlayer]) -> AudioStreamPlayer:
	for p in pool:
		if not p.playing:
			return p
	# Steal oldest-finished style: reuse first if all busy.
	if pool.is_empty():
		return null
	return pool[0]


func _apply_loop(stream: AudioStream, loop: bool) -> void:
	if stream is AudioStreamWAV:
		(stream as AudioStreamWAV).loop_mode = (
			AudioStreamWAV.LOOP_FORWARD if loop else AudioStreamWAV.LOOP_DISABLED
		)
	elif stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = loop
	elif stream is AudioStreamMP3:
		(stream as AudioStreamMP3).loop = loop
