extends SceneTree

const RAID := preload("res://scenes/raid_hold.tscn")
const STRONG := {1: "hold_fire", 2: "reinforce", 3: "place_turret"}
const BUTTONS := {"place_turret": "TurretButton", "reinforce": "ReinforceButton", "hold_fire": "HoldFireButton"}

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated profile.")
		return
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Could not block start save.")
		return
	var scene := RAID.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	await process_frame
	if scene._save_error_phase != "start" or not scene.victory_button.visible or Last100ScavengeDemoState.has_result:
		_fail("Failed start must present retry without an outcome.")
		return
	DirAccess.remove_absolute(blocked)
	scene.victory_button.pressed.emit()
	await process_frame
	if not scene._save_error_phase.is_empty() or scene._finished or scene._run_id.is_empty():
		_fail("Start retry must reserve the raid and enable input.")
		return
	if not scene.reward_label.text.contains("Leaving now discards this defense") or scene.close_button.text != "Leave defense":
		_fail("Successful start retry must restore unfinished-defense guidance.")
		return
	var id: String = scene._run_id
	for step in range(5):
		var pressure: int = Last100RaidHoldRules.current_wave(scene._state).pressure
		if step == 4 and DirAccess.make_dir_absolute(blocked) != OK:
			_fail("Could not block terminal save.")
			return
		(scene.find_child(BUTTONS[STRONG[pressure]], true, false) as Button).pressed.emit()
		await process_frame
	if scene._save_error_phase != "finish" or not scene.victory_button.visible or scene.status_label.text.contains("held") or Last100ScavengeDemoState.has_result or FileAccess.file_exists("user://raid_hold_input_log.json"):
		_fail("Failed finish must show no success, demo reward or log.")
		return
	if str(Last100RunState.get_raid_receipt(id).get("status", "")) != "open" or Last100RunState.material_amount("spare-parts") != 0:
		_fail("Failed finish must leave the saved raid unpaid.")
		return
	var viewport := root.get_visible_rect()
	for button in [scene.victory_button, scene.close_button]:
		var rect: Rect2 = button.get_global_rect()
		var scale := Vector2(root.size) / viewport.size
		if not viewport.encloses(rect) or rect.size.x * scale.x < 47.9 or rect.size.y * scale.y < 47.9:
			_fail("Retry and return must remain reachable at 800×360: %s" % rect)
			return
	DirAccess.remove_absolute(blocked)
	scene.victory_button.pressed.emit()
	await process_frame
	var receipt: Dictionary = Last100RunState.get_raid_receipt(id)
	if scene._save_error_phase != "" or receipt.get("status") != "local_applied" or scene._last_result.get("resultDigest") != "373d573a" or not Last100ScavengeDemoState.has_result:
		_fail("Retry must commit the same golden raid once.")
		return
	if Last100RunState.material_amount("spare-parts") != 2 or Last100RunState.material_amount("ammunition") != 2 or not scene.reward_label.text.contains("Morale") or not scene.reward_label.text.contains("Spare parts +2"):
		_fail("Confirmed outcome must display and grant the verified supplies.")
		return
	print("PASS: raid UI start/finish save errors, retry, golden and reachable actions at 800x360")
	scene.queue_free()
	await process_frame
	quit(0)
