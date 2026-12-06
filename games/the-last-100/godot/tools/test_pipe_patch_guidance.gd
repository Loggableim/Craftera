extends SceneTree

const SCENE = preload("res://scenes/pipe_patch.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	Last100RunState.reset()
	Last100RunState.ensure_loaded()
	Last100RunState.ensure_survival_chips()
	Last100RunState.save()
	var devices_before := Last100RunState.room_devices.duplicate(true)
	var save_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var game = SCENE.instantiate()
	game._mobile_copy = true
	root.add_child(game)
	await process_frame
	game._sidecar = null
	if not game.get_node("Margin/Column/Mission").text.contains("suggested") or not game.reward_label.text.contains("unchanged"):
		_fail("Mobile instruction or drill consequence missing")
		return
	var wrong: Button
	for button in game._link_buttons:
		if game._state.board.correctKeys.find(button.get_meta("link_key")) < 0:
			wrong = button
	if wrong == null:
		_fail("Missing wrong choice")
		return
	wrong.pressed.emit()
	if int(game._state.wrongAttempts) != 1 or not game.status_label.text.contains("Attempts left: 5"):
		_fail("Wrong choice did not consume an attempt")
		return
	for ignored in range(4):
		var chosen: Button
		for button in game._link_buttons:
			if str(button.get_meta("link_key")) == game._suggested_link_key():
				chosen = button
		if chosen == null:
			_fail("Suggested link missing")
			return
		chosen.pressed.emit()
	if not game._finished or not game._last_result.success or not game.status_label.text.contains("Pipe connected") or not game.reward_label.text.contains("unchanged"):
		_fail("Repair completion did not match the played path")
		return
	if Last100RunState.room_devices != devices_before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != save_before:
		_fail("Completing the Android drill must not change bunker equipment or the save.")
		return
	game.queue_free()
	await process_frame
	var incomplete = SCENE.instantiate()
	incomplete._mobile_copy = true
	root.add_child(incomplete)
	await process_frame
	incomplete.finish_button.pressed.emit()
	if not incomplete._finished or incomplete._last_result.success or not incomplete.status_label.text.contains("Repair incomplete") or incomplete.reward_label.text != "Bunker supplies and systems stayed unchanged.":
		_fail("An incomplete drill must show the unmet objective and neutral bunker outcome.")
		return
	if Last100RunState.room_devices != devices_before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != save_before:
		_fail("Ending the Android drill early must preserve the bunker save.")
		return
	incomplete.queue_free()
	await process_frame
	var desktop = SCENE.instantiate()
	desktop._mobile_copy = false
	root.add_child(desktop)
	await process_frame
	if desktop.close_button.text != "Close — Bunker cutaway" or not desktop.get_node("Margin/Column/Mission").text.contains("Join the inlet"):
		_fail("Desktop construction controls or route instruction changed")
		return
	desktop.queue_free()
	await process_frame
	print("PASS: wrong link, four suggested links, completion and desktop copy")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
