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

func swipe(start: Vector2, end: Vector2) -> void:
	var down := InputEventScreenTouch.new()
	down.index = 0
	down.position = start
	down.pressed = true
	root.push_input(down, false)
	await process_frame
	for i in range(1, 9):
		var drag := InputEventScreenDrag.new()
		drag.index = 0
		drag.position = start.lerp(end, i / 8.0)
		drag.relative = (end - start) / 8.0
		root.push_input(drag, false)
		await process_frame
	var up := InputEventScreenTouch.new()
	up.index = 0
	up.position = end
	root.push_input(up, false)
	await process_frame
	await process_frame

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(800, 360)
	Input.emulate_mouse_from_touch = true
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.air = 0
	Last100RunState.survival_chips.water = 0
	if not Last100RunState.advance_android_day(1).ok:
		fail("Could not save the confirmed shortage fixture")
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
	if not launch.goal_label.text.contains("Ventilation"):
		fail("Confirmed air shortage must guide toward ventilation")
		return
	var scale := Vector2(root.size) / root.get_visible_rect().size
	await tap(launch._more_button.get_global_rect().get_center() * scale)
	if not launch._more_actions_open:
		fail("More touch failed")
		return
	var scroll: ScrollContainer = launch._extra_scroll
	var counts := {"unwanted": 0, "air": 0, "water": 0}
	for entry in [[launch.scavenge_button, launch._on_scavenge_pressed], [launch.pipe_button, launch._on_pipe_pressed], [launch.power_button, launch._on_power_pressed], [launch.cache_button, launch._on_cache_pressed]]:
		var button: Button = entry[0]
		button.pressed.disconnect(entry[1])
		button.pressed.connect(func(): counts.unwanted += 1)
	for button in [launch._sleep_button, launch._generator_button, launch._hydroponics_button, launch._radio_button]:
		button.pressed.connect(func(): counts.unwanted += 1)
	launch.ventilation_requested.connect(func(): counts.air += 1)
	launch.water_treatment_requested.connect(func(): counts.water += 1)
	for target in [launch._ventilation_button, launch._water_treatment_button]:
		for i in range(14):
			if scroll.get_global_rect().grow(0.5).encloses(target.get_global_rect()):
				break
			var rect := scroll.get_global_rect()
			var start := rect.position + Vector2(rect.size.x * 0.45, rect.size.y * 0.8)
			var end := rect.position + Vector2(rect.size.x * 0.45, rect.size.y * 0.2)
			await swipe(start * scale, end * scale)
			if counts.unwanted != 0 or counts.air != 0 or counts.water != 0:
				fail("Swipe activated an action before its tap")
				return
		print("CHECK target=", target.name, " scroll=", scroll.scroll_vertical, " clip=", scroll.get_global_rect(), " button=", target.get_global_rect())
		if not scroll.get_global_rect().grow(0.5).encloses(target.get_global_rect()):
			fail("Swiping did not expose %s fully in clip" % target.name)
			return
		await tap(target.get_global_rect().get_center() * scale)
		if target == launch._ventilation_button and counts.air != 1:
			fail("Ventilation tap failed after swipe")
			return
		if target == launch._water_treatment_button and counts.water != 1:
			fail("Water treatment tap failed after swipe")
			return
		if target == launch._ventilation_button:
			counts.air = 0
			Last100RunState.survival_chips.air = 4
			launch.refresh_device_status()
			if not launch.goal_label.text.contains("Water treatment"):
				fail("Remaining water shortage must guide toward water treatment")
				return
	if counts.unwanted != 0:
		fail("Swipe triggered a different action")
		return
	launch._water_treatment_button.grab_focus()
	await process_frame
	await tap(launch._more_button.get_global_rect().get_center() * scale)
	if launch._more_actions_open or root.gui_get_focus_owner() != launch._more_button:
		fail("Closing More must return focus from hidden action")
		return
	print("PASS real swipes reach ventilation and water, no stray action, clip and focus")
	quit(0)
