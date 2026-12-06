extends SceneTree

const SCENES := {
	"tutorial_crew": "res://scenes/crew_builder.tscn",
	"tutorial_salvage": "res://scenes/ruin_crawl.tscn",
	"tutorial_workshop": "res://scenes/loot_inventory.tscn",
}


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var audio := root.get_node("Last100Audio")
	for cue: String in SCENES:
		audio.call("set_muted", false)
		var screen := (load(SCENES[cue]) as PackedScene).instantiate()
		root.add_child(screen)
		if cue == "tutorial_workshop":
			screen.call("_enable_offline_workshop")
		root.mode = Window.MODE_WINDOWED
		root.size = Vector2i(800, 360)
		for frame in range(5):
			await process_frame
		var help := screen.find_child("TutorialHelpButton", true, false) as Button
		if not _check(_reachable(help), cue + ": visible 48px opener"):
			return
		if not _check(screen.find_child("TutorialHelpPanel", true, false) == null, cue + ": closed on entry"):
			return
		var before_press := audio.get_node_or_null("VoicePlayer") as AudioStreamPlayer
		if not _check(before_press == null or not before_press.playing, cue + ": no autoplay"):
			return
		audio.call("set_muted", true)
		for language: String in ["de", "en"]:
			audio.call("set_voice_language", language)
			help.pressed.emit()
			for frame in range(3):
				await process_frame
			var body := screen.find_child("TutorialHelpText", true, false) as Label
			var replay := screen.find_child("TutorialHelpReplay", true, false) as Button
			var close := screen.find_child("TutorialHelpClose", true, false) as Button
			if not _check(body != null and body.is_visible_in_tree() and (cue == "tutorial_crew" or body.text == audio.call("voice_text", cue)), cue + ": manifest text in " + language):
				return
			if not _check(_reachable(replay) and _reachable(close), cue + ": accessible modal actions"):
				return
			var body_scroll := body.get_parent().get_parent() as ScrollContainer
			var content := body.get_parent() as VBoxContainer
			var note := screen.find_child("TutorialCrewNote", true, false) as Label
			if not _check(note != null and not note.visible, cue + ": no spoken-note in text-only mode"):
				return
			if cue == "tutorial_crew":
				var expected := "Wähle mindestens 4 Personen insgesamt, einschließlich der Leitung. Achte auf das verfügbare Punktebudget." if language == "de" else "Choose at least 4 people in total, including the leader. Stay within the available points budget."
				if not _check(body.text == expected and body_scroll.scroll_vertical == 0, cue + ": coherent localized text-only guidance"):
					return
			if not _check(not body_scroll.get_v_scroll_bar().visible and body_scroll.size.y <= content.get_combined_minimum_size().y + 3.0, cue + ": short text fits without empty scroll space"):
				return
			if cue == "tutorial_crew" and language == "de":
				body.text = ("Dies ist ein längerer Testabsatz für die scrollbare Spielhilfe.\n\n").repeat(24)
				for frame in range(5):
					await process_frame
				if not _check(body_scroll.get_v_scroll_bar().visible and _reachable(close) and _reachable(replay), cue + ": long text scrolls with the footer still reachable"):
					return
				body_scroll.scroll_vertical = int(body_scroll.get_v_scroll_bar().max_value)
				if not _check(body_scroll.scroll_vertical > 0 and _reachable(close) and _reachable(replay), cue + ": long text scrolls while buttons remain reachable"):
					return
			if not _check(replay.disabled, cue + ": muted audio leaves text readable"):
				return
			close.pressed.emit()
			await process_frame
			if not _check(not body.is_visible_in_tree() and help.has_focus(), cue + ": close restores focus"):
				return
		audio.call("set_muted", false)
		if cue == "tutorial_crew":
			for language in ["de", "en"]:
				audio.call("set_voice_language", language)
				help.pressed.emit()
				await process_frame
				var player := audio.get_node_or_null("VoicePlayer") as AudioStreamPlayer
				var expected_stream: AudioStream = audio.call("_voice_stream_for", cue)
				var body := screen.find_child("TutorialHelpText", true, false) as Label
				var note := screen.find_child("TutorialCrewNote", true, false) as Label
				var expected_note := "Zusatz · nicht gesprochen: Mindestens 4 Personen insgesamt, einschließlich der Leitung." if language == "de" else "Note · not spoken: At least 4 people total, including the leader."
				if not _check(body.text == audio.call("voice_text", cue) and note.visible and note.text == expected_note, cue + ": original spoken cue and separate note"):
					return
				if not _check(player != null and player.playing and player.stream == expected_stream and expected_stream.resource_path.contains("/" + language + "/"), cue + ": matching " + language + " audio"):
					return
				(screen.find_child("TutorialHelpClose", true, false) as Button).pressed.emit()
		help.pressed.emit()
		await process_frame
		var voice := audio.get_node_or_null("VoicePlayer") as AudioStreamPlayer
		var has_clip := FileAccess.file_exists("res://assets/audio/voice/en/" + cue + ".mp3") \
			or ResourceLoader.exists("res://assets/audio/voice/en/" + cue + ".mp3")
		var play_again := screen.find_child("TutorialHelpReplay", true, false) as Button
		if not _check(play_again.disabled != has_clip, cue + ": unmuted replay availability matches clip"):
			return
		if has_clip:
			if not _check(voice != null and voice.playing, cue + ": actual MP3 started"):
				return
			play_again.pressed.emit()
			await process_frame
			if not _check(voice.playing, cue + ": actual MP3 replay"):
				return
			var close := screen.find_child("TutorialHelpClose", true, false) as Button
			close.pressed.emit()
			if not _check(not voice.playing and voice.stream == null, cue + ": close stops the voice"):
				return
			help.pressed.emit()
			await process_frame
		screen.queue_free()
		await process_frame
		if not _check(voice == null or (not voice.playing and voice.stream == null), cue + ": scene exit stops the voice"):
			return
		print("PASS optional help at 800×360, DE/EN, mute, close and scene exit: ", cue, " · clip=", has_clip)
	# Wait for the audio mixer to release the stopped stream before shutting down.
	await create_timer(0.25).timeout
	quit(0)


func _reachable(button: Button) -> bool:
	if button == null or not button.is_visible_in_tree():
		return false
	var area := root.get_visible_rect()
	var scale := Vector2(root.size) / area.size
	var pixels := button.size * scale
	return area.encloses(button.get_global_rect()) and pixels.x >= 47.99 and pixels.y >= 47.99


func _check(condition: bool, message: String) -> bool:
	if not condition:
		push_error(message)
		quit(1)
	return condition
