extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func touch(point: Vector2) -> void:
	var e := InputEventScreenTouch.new()
	e.index = 0
	e.position = point
	e.pressed = true
	root.push_input(e, false)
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

func choice(scene: Node, id: String) -> Button:
	for button in scene._choice_buttons:
		if button.get_meta("incident_choice_id", "") == id:
			return button
	return null

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(800, 360)
	Input.emulate_mouse_from_touch = true
	Last100RunState.reset()
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.room_devices.devices["device.water-pumps"].onFire = true
	Last100RunState.flags["flag.room-fire"] = true
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.power = 0
	var scene: Node = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	current_scene = scene
	Last100RunState.item_instances = []
	Last100RunState.set_materials({})
	scene._loaded_from_sidecar = false
	scene._host_required = false
	scene.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	for i in range(10):
		await process_frame
	var blocked := choice(scene, "extinguish-parts")
	if blocked == null or not blocked.disabled:
		fail("Missing parts must disable foam")
		return
	var no_parts_hint: String = scene._choice_hint(scene._find_choice("extinguish-parts"), true)
	if not no_parts_hint.contains("No spare parts") or not no_parts_hint.contains("0 power"):
		fail("The Android offer must explain missing parts and the actual zero-power cost")
		return
	var blocked_scale := Vector2(root.size) / root.get_visible_rect().size
	if scene.content_scroll.get_global_rect().encloses(blocked.get_global_rect()):
		await touch(blocked.get_global_rect().get_center() * blocked_scale)
		if scene._chose or Last100RunState.burning_room_ids().size() != 2:
			fail("Touching disabled foam must not commit")
			return
	else:
		fail("Missing-parts choice was not visible for the touch probe")
		return
	Last100RunState.set_materials({"spare-parts": 1})
	scene.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	for i in range(5):
		await process_frame
	var button := choice(scene, "extinguish-parts")
	if button == null or button.disabled:
		fail("One part and zero power should allow the existing foam rule")
		return
	var hint: String = scene._choice_hint(scene._find_choice("extinguish-parts"), true)
	if not hint.contains("1 spare-part") or not hint.contains("0 power"):
		fail("The offer must show one part and the actual zero-power cost")
		return
	var scroll: ScrollContainer = scene.content_scroll
	var scale := Vector2(root.size) / root.get_visible_rect().size
	print("CHECK viewport=", root.get_visible_rect(), " scroll=", scroll.get_global_rect(), " button=", button.get_global_rect(), " scrollbar=", scroll.get_v_scroll_bar().max_value)
	for i in range(8):
		if scroll.get_global_rect().encloses(button.get_global_rect()):
			break
		var rect := scroll.get_global_rect()
		await swipe((rect.position + Vector2(rect.size.x * 0.75, rect.size.y * 0.8)) * scale, (rect.position + Vector2(rect.size.x * 0.75, rect.size.y * 0.25)) * scale)
	print("CHECK after swipe scroll=", scroll.scroll_vertical, " button=", button.get_global_rect())
	if not scroll.get_global_rect().encloses(button.get_global_rect()):
		fail("Touch scrolling cannot expose the foam choice")
		return
	await touch(button.get_global_rect().get_center() * scale)
	if not scene._chose or Last100RunState.material_amount("spare-parts") != 0 or Last100RunState.burning_room_ids().size() != 1:
		fail("Actual touch on foam choice must extinguish exactly one fire")
		return
	for i in range(10):
		await process_frame
	var summary: String = scene.consequence_label.text
	if not summary.contains("1 fire remains") or not summary.contains("one spare part and 0 power") or not summary.contains("Condition ") or int(Last100RunState.survival_chips.power) != 0:
		fail("The result must show remaining fire, actual cost and target condition")
		return
	print("CHECK result=", scene.consequence_label.get_global_rect(), " scroll=", scroll.get_global_rect(), " continue=", scene.continue_button.get_global_rect(), " text=", scene.consequence_label.text.replace("\n", " | "))
	if not root.get_visible_rect().encloses(scene.continue_button.get_global_rect()):
		fail("Continue must remain entirely in viewport after the long result")
		return
	if not scroll.get_global_rect().encloses(scene.consequence_label.get_global_rect()):
		fail("Long consequence is not fully visible after choice")
		return
	var tapped := {"count":0}
	scene.continue_button.pressed.connect(func(): tapped.count += 1)
	await touch(scene.continue_button.get_global_rect().get_center() * scale)
	print("CHECK continue pressed=", tapped.count, " enabled=", not scene.continue_button.disabled, " physical point=", scene.continue_button.get_global_rect().get_center() * scale)
	var deadline := Time.get_ticks_msec() + 5000
	while Time.get_ticks_msec() < deadline and (current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn"):
		await process_frame
	if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn":
		fail("Actual Continue touch must return to bunker")
		return
	if not Last100RunState.has_room_fire() or Last100RunState.burning_room_ids().size() != 1:
		fail("The other fire must remain reported after returning to bunker")
		return
	print("PASS real disabled/enabled choice touch, long result and Continue with zero power")
	quit(0)
