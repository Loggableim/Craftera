extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated profile.")
		return
	Last100RunState.reset()
	Last100RunState.ensure_survival_chips()
	Last100RunState.ensure_room_devices()
	Last100RunState.survival_chips.power = 12
	var state = Last100RunState.android_generator_state()
	if not state is Dictionary or state.get("blocker") != "fuel":
		fail("An empty tank must show the fuel blocker.")
		return
	Last100RunState.set_materials({"fuel": 2})
	if not Last100RunState.save():
		fail("Could not save scenario.")
		return
	var path := Last100RunState.SAVE_PATH
	var before := FileAccess.get_file_as_string(path)
	var temp := ProjectSettings.globalize_path(path + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not block staging.")
		return
	var rejected = Last100RunState.run_android_generator(0)
	DirAccess.remove_absolute(temp)
	if rejected.get("reason") != "save-failed" or Last100RunState.get_survival_chips().power != 12 or Last100RunState.material_amount("fuel") != 2 or FileAccess.get_file_as_string(path) != before:
		fail("A save error must keep the original fuel, reserve, and file.")
		return
	var run = Last100RunState.run_android_generator(0)
	if run.get("ok") != true or Last100RunState.get_survival_chips().power != 36 or Last100RunState.material_amount("fuel") != 1 or Last100RunState.room_devices.devices["device.generator"].maintenance != 88:
		fail("One run must charge 24 power for one fuel and exactly 12 condition.")
		return
	if Last100RunState.run_android_generator(0).get("reason") != "stale-run" or not Last100RunState.load_from_disk():
		fail("The same run request must not execute twice.")
		return
	state = Last100RunState.android_generator_state()
	if state.get("revision") != 1 or int(state.lastRun.powerProduced) != 24:
		fail("The real generation receipt must survive reload.")
		return
	Last100RunState.room_devices.devices["device.generator"].onFire = true
	if Last100RunState.run_android_generator(1).get("reason") != "fire":
		fail("A burning generator cannot use fuel.")
		return
	Last100RunState.room_devices.devices["device.generator"].onFire = false
	Last100RunState.survival_chips.power = 80
	if Last100RunState.run_android_generator(1).get("reason") != "reserve":
		fail("Do not waste fuel when the reserve cannot accept a full run.")
		return
	Last100RunState.set_materials({})
	Last100RunState.survival_chips.power = 12
	var game = load("res://scenes/power_balance.tscn").instantiate()
	game._android_fuel_only = true
	root.add_child(game)
	game._sidecar._desktop = false
	for direction in [0, -1, 1, 0, 1, -1, 0, 0]:
		var button: Button = game.down_button if direction < 0 else (game.up_button if direction > 0 else game.hold_button)
		button.pressed.emit()
		await process_frame
	if Last100RunState.material_amount("fuel") < 1 or Last100RunState.get_survival_chips().power != 12 or Last100RunState.android_generator_state().condition != 88:
		fail("The actual Power Balance buttons must earn fuel without granting power or wearing the generator.")
		return
	game.queue_free()
	await process_frame
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var actions = bunker.get_node("ScavengeDemo")
	actions._offline_workshop = true
	actions._layout_column()
	var view = bunker._attach_generator_view()
	actions.generator_requested.emit()
	for size in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1080, 490)]:
		root.size = size
		await process_frame
		await process_frame
		var bounds := root.get_visible_rect()
		var scale := minf(size.x / bounds.size.x, size.y / bounds.size.y)
		for button in [view._run_button, view._fuel_button, view._back]:
			if not button.is_visible_in_tree() or not bounds.encloses(button.get_global_rect()) or button.size.y * scale < 48:
				fail("The generator controls must fit and remain touchable at %s." % size)
				return
	var earned := Last100RunState.material_amount("fuel")
	view._run_button.pressed.emit()
	view._run_button.pressed.emit()
	await process_frame
	if not view._result.text.contains("+24 power") or Last100RunState.material_amount("fuel") != earned - 1 or Last100RunState.get_survival_chips().power != 36:
		fail("An earned fuel charge must run through the room UI exactly once and display a receipt.")
		return
	Last100RunState.room_devices.devices["device.generator"].maintenance = 13
	Last100RunState.survival_chips.power = 72
	Last100RunState.set_materials({"fuel": 1})
	var risky := Last100RunState.run_android_generator(2)
	if risky.get("ok") != true or not risky.get("receipt", {}).get("ignited", false) \
			or not Last100RunState.has_room_fire() or Last100RunState.get_survival_chips().power != 96 \
			or Last100RunState.material_amount("fuel") != 0:
		fail("At the reserve boundary, a low-condition run must book both traded energy and the resulting fire.")
		return
	bunker.queue_free()
	await process_frame
	print("PASS Android generator fuel, reserve, wear, rollback, replay, and reload")
	quit(0)


func fail(message: String) -> void:
	push_error(message)
	quit(1)
