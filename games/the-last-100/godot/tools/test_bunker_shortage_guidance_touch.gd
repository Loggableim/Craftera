extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func tap(point: Vector2) -> void:
	var down := InputEventScreenTouch.new()
	down.index = 0
	down.position = point
	down.pressed = true
	root.push_input(down, false)
	await process_frame
	var up := InputEventScreenTouch.new()
	up.index = 0
	up.position = point
	root.push_input(up, false)
	await process_frame
	await process_frame

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func label_fits(label: Label) -> bool:
	return label.get_theme_font("font").get_string_size(label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, label.get_theme_font_size("font_size")).x <= label.size.x

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Input.emulate_mouse_from_touch = true
	for viewport in [Vector2i(800, 360), Vector2i(960, 540)]:
		root.size = viewport
		Last100RunState.reset()
		Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
		if not Last100RunState.ensure_sample_inventory(true):
			fail("Could not issue the actual once-only starter kit")
			return
		Last100RunState.survival_chips_seeded = true
		for resource in ["air", "water", "food", "power"]:
			Last100RunState.survival_chips[resource] = 0
		var day := Last100RunState.advance_android_day(1)
		if not day.ok or int(day.shortages.food) != 4 or int(day.shortages.air) != 4 or int(day.shortages.water) != 4:
			fail("The four-person day must really have all three shortages")
			return
		var ration := ""
		for item in Last100RunState.item_instances:
			if item.get("itemId") == "item.food.ration-brick":
				ration = item.instanceId
		if ration.is_empty():
			fail("Starter ration absent")
			return
		var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
		var launch: Variant = scene.get_node("ScavengeDemo")
		var overlay: Variant = scene.get_node("NetworkOverlay")
		launch._offline_workshop = true
		overlay._mobile_controls = true
		root.add_child(scene)
		for i in range(10):
			await process_frame
		launch._desktop_device_snapshot = {}
		launch._layout_column()
		launch.refresh_device_status()
		var scale := Vector2(root.size) / root.get_visible_rect().size
		var text: String = launch.goal_label.text
		if not label_fits(launch.goal_label):
			fail("Ration guidance must fit without ellipsis")
			return
		print("CHECK ", viewport, " ration guidance=", text)
		if not text.contains("Inventory") or not text.to_lower().contains("food") or text.contains("Power"):
			fail("Actual starter ration must lead to Inventory before power/workshop")
			return
		var counts := {"inventory": 0, "air": 0, "water": 0}
		launch.loot_button.pressed.disconnect(launch._on_loot_pressed)
		launch.loot_button.pressed.connect(func(): counts.inventory += 1)
		launch.ventilation_requested.connect(func(): counts.air += 1)
		launch.water_treatment_requested.connect(func(): counts.water += 1)
		await tap(launch.loot_button.get_global_rect().get_center() * scale)
		if counts.inventory != 1:
			fail("Inventory must be reachable by real touch")
			return
		var consumed := Last100RunState.use_item_instance(ration)
		if not consumed.ok:
			fail("Actual starter ration must be consumable")
			return
		launch.refresh_device_status()
		if not label_fits(launch.goal_label):
			fail("Ventilation guidance must fit without ellipsis")
			return
		if not launch.goal_label.text.contains("Ventilation") or not launch.goal_label.text.contains("More"):
			fail("After ration, unstaffed ventilation must be the next step")
			return
		await tap(launch._more_button.get_global_rect().get_center() * scale)
		if not launch._more_actions_open:
			fail("More touch failed")
			return
		launch._extra_scroll.ensure_control_visible(launch._ventilation_button)
		await process_frame
		await process_frame
		await tap(launch._ventilation_button.get_global_rect().get_center() * scale)
		if counts.air != 1:
			fail("Ventilation shortcut failed to respond to touch")
			return
		# Fixture isolates the next unresolved shortage without inventing a day.
		Last100RunState.survival_chips.air = 4
		launch.refresh_device_status()
		if not label_fits(launch.goal_label):
			fail("Water guidance must fit without ellipsis")
			return
		if not launch.goal_label.text.contains("Water treatment"):
			fail("With enough air, water treatment must be the next step")
			return
		launch._extra_scroll.ensure_control_visible(launch._water_treatment_button)
		await process_frame
		await process_frame
		await tap(launch._water_treatment_button.get_global_rect().get_center() * scale)
		if counts.water != 1:
			fail("Water treatment shortcut failed to respond to touch")
			return
		Last100RunState.survival_chips.water = 4
		launch.refresh_device_status()
		if not launch.goal_label.text.contains("Scavenge"):
			fail("Remaining food shortage without ration must lead to Scavenge")
			return
		Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
		launch.refresh_device_status()
		if not launch.incident_button.text.contains("FIRE") or launch.goal_label.text.contains("Water treatment"):
			fail("Fire must take priority over shortage guidance")
			return
		print("CHECK ", viewport, " after ration=Ventilation, after air fixture=Water treatment, fire=", launch.goal_label.text)
		scene.queue_free()
		await process_frame
	print("PASS real shortage, starter ration, inventory and shift shortcut touches, fire priority")
	quit(0)
