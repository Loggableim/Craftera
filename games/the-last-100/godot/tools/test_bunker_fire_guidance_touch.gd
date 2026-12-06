extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func tap(point: Vector2) -> void:
	var e := InputEventScreenTouch.new()
	e.index = 0
	e.position = point
	e.pressed = true
	root.push_input(e, false)
	await process_frame
	var release := InputEventScreenTouch.new()
	release.index = 0
	release.position = point
	root.push_input(release, false)
	await process_frame
	await process_frame

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated profile")
		return
	Last100RunState.reset()
	Last100RunState.set_materials({})
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.power = 1
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.room_devices.devices["device.water-pumps"].onFire = true
	if Last100RunState.burning_room_ids().size() != 2 or Last100RunState.has_extinguisher_item() or Last100RunState.material_amount("spare-parts") != 0:
		fail("Fire fixture must have two burning rooms and no extinguishing resources")
		return
	Input.emulate_mouse_from_touch = true
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	var overlay: Variant = scene.get_node("NetworkOverlay")
	launch._offline_workshop = true
	overlay._mobile_controls = true
	root.add_child(scene)
	await process_frame
	var scavenge_count := {"value": 0}
	var incident_count := {"value": 0}
	launch.scavenge_button.pressed.disconnect(launch._on_scavenge_pressed)
	launch.scavenge_button.pressed.connect(func(): scavenge_count.value += 1)
	launch.incident_button.pressed.disconnect(launch._on_incident_pressed)
	launch.incident_button.pressed.connect(func(): incident_count.value += 1)
	for viewport in [Vector2i(800, 360), Vector2i(960, 540)]:
		root.size = viewport
		launch._more_actions_open = false
		launch._layout_column()
		for i in range(5):
			await process_frame
		# Simulate Android: no desktop bridge owns the offline device display.
		launch._desktop_device_snapshot = {}
		launch.refresh_device_status()
		var text: String = launch.goal_label.text
		var status: String = launch._device_status_label.text
		print("CHECK ", viewport, " guidance=", text, " status=", status, " goal_rect=", launch.goal_label.get_global_rect())
		if not launch.incident_button.text.contains("FIRE") or not text.to_lower().contains("scavenge") or not text.to_lower().contains("more") or text.to_lower().contains("power balance"):
			fail("Fire guidance must direct to Scavenge via More, ahead of low-power advice")
			return
		if not text.begins_with("2 fires") or status.count("FIRE") != 2:
			fail("Status must present both burning devices")
			return
		var font: Font = launch.goal_label.get_theme_font("font")
		var font_size: int = launch.goal_label.get_theme_font_size("font_size")
		if font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x > launch.goal_label.size.x:
			fail("Fire guidance must fit without ellipsis at %s" % viewport)
			return
		var scale := Vector2(root.size) / root.get_visible_rect().size
		await tap(launch._more_button.get_global_rect().get_center() * scale)
		if not launch._more_actions_open or not launch.scavenge_button.is_visible_in_tree():
			fail("Touching More must reveal Scavenge")
			return
		var open_text: String = launch.goal_label.text
		if not open_text.to_lower().contains("scavenge") or font.get_string_size(open_text, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x > launch.goal_label.size.x:
			fail("Open-menu fire guidance must show Scavenge without clipping")
			return
		await tap(launch.scavenge_button.get_global_rect().get_center() * scale)
		if scavenge_count.value != (1 if viewport.x == 800 else 2):
			fail("Touching Scavenge must trigger the real button without changing scene")
			return
		await tap(launch._more_button.get_global_rect().get_center() * scale)
		Last100RunState.set_materials({"spare-parts": 1})
		launch.refresh_device_status()
		if not launch.goal_label.text.contains("Incident") or launch.goal_label.text.to_lower().contains("power balance"):
			fail("With parts, incident must take priority")
			return
		await tap(launch.incident_button.get_global_rect().get_center() * scale)
		if incident_count.value != (1 if viewport.x == 800 else 2):
			fail("Incident must be touchable with parts")
			return
		Last100RunState.set_materials({})
	print("PASS two fires, visible fire-first guidance and actual More/Scavenge/Incident touches at both sizes")
	quit(0)
