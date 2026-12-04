extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _bed_volume() -> float:
	var facade := root.get_node("CrafteraAudio")
	var playing: Array[AudioStreamPlayer] = []
	for player: AudioStreamPlayer in facade._ambience_pool:
		if player.playing:
			playing.append(player)
	return playing[0].volume_db if playing.size() == 1 else INF


func _run() -> void:
	var audio := root.get_node("Last100Audio")
	audio.set_muted(false)
	audio.enter_main_menu()
	if not is_equal_approx(_bed_volume(), -28.0):
		_fail("Expected the menu bed at -28 dB before muting.")
		return
	audio.toggle_mute()
	if _bed_volume() != INF:
		_fail("Expected no ambience player after muting.")
		return
	audio.toggle_mute()
	if not is_equal_approx(_bed_volume(), -28.0):
		_fail("Menu bed returned at %s dB after unmuting, expected -28 dB." % _bed_volume())
		return

	audio.play_music("bunker.ambience", -25.0)
	audio.set_fire_alarm(true)
	audio.set_fire_alarm(false)
	if not is_equal_approx(_bed_volume(), -25.0):
		_fail("Bunker bed returned at %s dB after extinguishing, expected -25 dB." % _bed_volume())
		return
	audio.stop_music()
	print("PASS ambience playback restores the requested bed level after mute and alarm")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
