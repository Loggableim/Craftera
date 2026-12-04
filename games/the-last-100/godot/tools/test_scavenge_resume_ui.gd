extends SceneTree

const SCENE := preload("res://scenes/scavenge_sweep.tscn")
const V2 := preload("res://scripts/scavenge_sweep_rules_v2.gd")

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var scene := SCENE.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	var id: String = scene._run_id
	scene._risk_button.pressed.emit()
	await process_frame
	scene._risk_button.pressed.emit()
	await process_frame
	var saved_inputs: Array = scene._state.inputs.duplicate(true)
	scene.queue_free()
	await process_frame
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		_fail("Could not reload interrupted run.")
		return
	scene = SCENE.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	if not scene._resume_button.visible or not scene._abandon_button.visible or scene._run_id != id:
		_fail("Open run must offer resume or abandon.")
		return
	scene._resume_button.pressed.emit()
	if scene._state.step != 2 or scene._state.toolsRemaining != 0:
		_fail("Resume must restore actions and consumed tools.")
		return
	var reference: Dictionary = V2.create_game("11")
	for input in saved_inputs:
		reference = V2.apply_input(reference, input)
	while int(scene._state.step) < 8:
		var step: int = scene._state.step
		var spawn: Dictionary = V2.current_spawn(scene._state)
		var action: Dictionary = {"type":"pass", "step":step} if spawn.kind == "hazard" else {"type":"sweep", "step":step, "lane":spawn.lane}
		reference = V2.apply_input(reference, action)
		if action.type == "pass":
			scene.pass_button.pressed.emit()
		else:
			scene._submit_sweep(action.lane)
		await process_frame
	if scene._last_result.resultDigest != V2.finish(reference).resultDigest or Last100RunState.get_scavenge_receipt(id).status != "local_applied":
		_fail("Resumed completion must match the uninterrupted result and commit once.")
		return
	await create_timer(0.7).timeout
	var receipt: Dictionary = Last100RunState.get_scavenge_receipt(id)
	if not receipt.has("chipDeltas") or not scene.reward_label.text.contains("Applied to bunker:"):
		_fail("Committed completion must display its applied receipt deltas.")
		return
	if not root.get_visible_rect().encloses(scene.reward_label.get_global_rect()) or scene.reward_label.get_visible_line_count() < scene.reward_label.get_line_count():
		_fail("Applied delta and haul must fit at 800×360: %s" % scene.reward_label.get_global_rect())
		return
	var physical_scale := minf(float(root.size.x) / root.get_visible_rect().size.x, float(root.size.y) / root.get_visible_rect().size.y)
	if scene.reward_label.get_theme_font_size("font_size") * physical_scale < 13.9:
		_fail("Confirmed receipt text must be at least 14 physical pixels.")
		return
	var old := receipt.duplicate(true)
	old.erase("chipDeltas")
	if not scene._offline_haul_text(old.result, old).contains("not recorded"):
		_fail("Legacy receipt must say the historical change was not recorded.")
		return
	var food := Last100RunState.material_amount("food")
	scene.queue_free()
	await process_frame
	scene = SCENE.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	scene.pass_button.pressed.emit()
	await process_frame
	var abandon_id: String = scene._run_id
	scene.queue_free()
	await process_frame
	Last100RunState.reset()
	Last100RunState.load_from_disk()
	scene = SCENE.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	if not scene._abandon_button.visible or scene._run_id != abandon_id:
		_fail("Interrupted run must offer abandonment.")
		return
	scene._abandon_button.pressed.emit()
	if Last100RunState.get_scavenge_receipt(abandon_id).status != "cancelled" or scene._run_id == abandon_id or Last100RunState.material_amount("food") != food:
		_fail("Abandon must save cancellation, award nothing and start a fresh run.")
		return
	# Simulate a crash after the eighth input was saved but before payout.
	var finished_id: String = scene._run_id
	var path: Dictionary = V2.create_game("11")
	for step in range(8):
		var spawn: Dictionary = V2.current_spawn(path)
		var action: Dictionary = {"type":"pass", "step":step} if spawn.kind == "hazard" else {"type":"sweep", "step":step, "lane":spawn.lane}
		path = V2.apply_input(path, action)
		if not Last100RunState.append_scavenge_input(finished_id, action).get("ok", false):
			_fail("Could not persist final-input recovery fixture.")
			return
	scene.queue_free()
	await process_frame
	Last100RunState.reset()
	Last100RunState.load_from_disk()
	scene = SCENE.instantiate()
	scene._offline_copy = true
	root.add_child(scene)
	if not scene._resume_button.visible or scene._run_id != finished_id:
		_fail("A complete but uncommitted expedition must offer resume.")
		return
	var blocked_save := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	DirAccess.make_dir_absolute(blocked_save)
	scene._resume_button.pressed.emit()
	if scene._save_error_phase != "finish" or scene.reward_label.text.contains("Applied to bunker:") or Last100RunState.get_scavenge_receipt(finished_id).status != "open":
		_fail("Failed finish must show a save error without claiming an award.")
		return
	DirAccess.remove_absolute(blocked_save)
	scene._retry_save_button.pressed.emit()
	if Last100RunState.get_scavenge_receipt(finished_id).status != "local_applied" or scene._last_result.resultDigest != V2.finish(path).resultDigest:
		_fail("Resuming the eighth saved action must commit its deterministic result.")
		return
	scene.queue_free()
	await process_frame
	print("PASS: UI resume, saved tools, same result digest, abandon and fresh run")
	quit(0)
