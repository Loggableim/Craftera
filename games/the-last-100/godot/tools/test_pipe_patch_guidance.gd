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
	var devices: Dictionary = Last100RunState.room_devices.devices
	devices["device.water-pumps"].maintenance = 52.0
	devices["device.water-pumps"].onFire = false
	devices["device.vent-heater"].maintenance = 46.0
	devices["device.vent-heater"].onFire = false
	Last100RunState.save()
	var spare_before := Last100RunState.material_amount("spare-parts")
	var water_before := int(Last100RunState.get_survival_chips().get("water", 0))
	var game = SCENE.instantiate()
	game._mobile_copy = true
	root.add_child(game)
	await process_frame
	game._sidecar = null
	if not game.get_node("Margin/Column/Mission").text.contains("suggested") or not game.reward_label.text.contains("unchanged"):
		_fail("Mobile instruction or reward preview missing")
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
	for step_idx in range(4):
		var star_count := 0
		var chosen: Button
		for button in game._link_buttons:
			if button.text.contains("★") or button.text.contains("→"):
				star_count += 1
			if str(button.get_meta("link_key")) == game._suggested_link_key():
				chosen = button
		if step_idx == 0 and star_count != 1:
			_fail("First connection must highlight exactly one suggested link.")
			return
		if step_idx > 0 and star_count != 0:
			_fail("Later connections must not reveal ★/→ spoilers.")
			return
		if chosen == null:
			_fail("Suggested link missing")
			return
		chosen.pressed.emit()
	if not game._finished or not game._last_result.success or not game.status_label.text.contains("Pipe connected"):
		_fail("Repair completion did not match the played path")
		return
	if game.reward_label.text != "Pipe connected! Water & Vent maintenance +15% · +1 spare part · +2 water.":
		_fail("Completed mobile reward text mismatch: %s" % game.reward_label.text)
		return
	if not Last100RunState.load_from_disk():
		_fail("Could not reload saved Pipe Patch reward.")
		return
	var saved_devices: Dictionary = Last100RunState.room_devices.devices
	if not is_equal_approx(float(saved_devices["device.water-pumps"].maintenance), 67.0) \
			or not is_equal_approx(float(saved_devices["device.vent-heater"].maintenance), 61.0):
		_fail("Completed Pipe Patch did not repair water-pumps and vent-heater by +15.")
		return
	if Last100RunState.material_amount("spare-parts") != spare_before + 1 \
			or int(Last100RunState.get_survival_chips().get("water", 0)) != water_before + 2:
		_fail("Completed Pipe Patch did not persist +1 spare-parts and +2 water.")
		return
	game.queue_free()
	await process_frame
	var devices_before := Last100RunState.room_devices.duplicate(true)
	var save_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var incomplete = SCENE.instantiate()
	incomplete._mobile_copy = true
	root.add_child(incomplete)
	await process_frame
	incomplete.finish_button.pressed.emit()
	if not incomplete._finished or incomplete._last_result.success or not incomplete.status_label.text.contains("Repair incomplete") or incomplete.reward_label.text != "Bunker supplies and systems stayed unchanged.":
		_fail("An incomplete drill must show the unmet objective and neutral bunker outcome.")
		return
	if Last100RunState.room_devices != devices_before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != save_before:
		_fail("Ending an incomplete Pipe Patch early must preserve the bunker save.")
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
	print("PASS: step-0 hint only, completed mobile rewards, unchanged abort, and desktop copy")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
