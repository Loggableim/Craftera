extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _until(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _button(scene: Node, name: String) -> Button:
	return scene.find_child(name, true, false) as Button

func _press(button: Button) -> bool:
	if button == null or button.disabled or not button.is_visible_in_tree():
		return false
	button.pressed.emit()
	return true

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.size = Vector2i(800, 450)
	if change_scene_to_file("res://scenes/bunker_cutaway.tscn") != OK:
		_fail("Bunker could not load")
		return
	await scene_changed
	var report: Node = current_scene.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func(): return source.connected and source.last_snapshot.get("supplies", {}).get("lastDay") is Dictionary):
		_fail("Saved supply day unavailable")
		return
	var initial: Dictionary = source.last_snapshot.duplicate(true)
	var receipt: Dictionary = initial.supplies.lastDay.duplicate(true)
	if int(initial.tick) != 49 or int(receipt.tick) != 48 or initial.defense.pending != null or receipt.shifts.size() != 2:
		_fail("Expected saved productive day and no prior pending defense")
		return
	var attack := _button(current_scene, "AttackButton")
	if attack == null:
		for node: Node in current_scene.find_children("*", "Button", true, false):
			if node.text == "Attack" and node.is_visible_in_tree():
				attack = node
				break
	if not _press(attack):
		_fail("Bunker Attack action unavailable")
		return
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("attack_interstitial.tscn")):
		_fail("Attack interstitial did not open")
		return
	if not _press(_button(current_scene, "RaidHoldButton")):
		_fail("Hold the ridge action unavailable")
		return
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("raid_hold.tscn")):
		_fail("Defense scene did not open")
		return
	var raid: Node = current_scene
	if not await _until(func(): return raid.get("_desktop_phase") == "playing"):
		_fail("New authoritative wave did not start")
		return
	var client: Last100HostSidecarClient = raid.get_node("RaidSidecarClient")
	var started: Dictionary = client.last_snapshot.duplicate(true)
	var wave: String = raid.get("_desktop_wave_id")
	if wave.is_empty() or started.get("command", {}).get("type") != "start-defense" or started.defense.pending.get("waveId") != wave or started.supplies.lastDay != receipt or int(started.tick) != 49:
		_fail("Start did not confirm the same wave, tick and day receipt")
		return
	for index in range(5):
		if not _press(raid.get("hold_button") as Button):
			_fail("Defense choice unavailable at step %d" % index)
			return
		await process_frame
	if not await _until(func(): return raid.get("_desktop_phase") == "confirmed"):
		_fail("Defense result was not confirmed")
		return
	var completed: Dictionary = client.last_snapshot
	var result: Dictionary = completed.get("defense", {}).get("lastResult", {})
	if completed.get("command", {}).get("type") != "finish-defense" or completed.get("command", {}).get("ok") != true or result.get("waveId") != wave or int(completed.tick) != 49 or completed.supplies.lastDay != receipt:
		_fail("Confirmed finish did not retain wave, tick and day receipt")
		return
	var status: Label = raid.get("status_label")
	var display: Label = raid.get("reward_label")
	if not status.text.contains("Defense confirmed") or not display.text.contains("Blocked %s" % str(int(result.blocked))) or not display.text.contains("Damage %s" % str(int(result.damage))) or not display.text.contains("%s → %s" % [str(int(result.integrityBefore)), str(int(result.integrityAfter))]):
		_fail("Host-confirmed defense consequences are not shown")
		return
	print("PASS newly started authoritative defense: wave=", wave, " result=", result, " receipt=", receipt)
	quit(0)
