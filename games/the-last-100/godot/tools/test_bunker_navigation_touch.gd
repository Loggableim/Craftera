extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func tap(point: Vector2, factor: float) -> void:
	var down := InputEventScreenTouch.new()
	down.index = 3
	down.position = point * factor
	down.pressed = true
	root.push_input(down, false)
	await process_frame
	var up := InputEventScreenTouch.new()
	up.index = 3
	up.position = point * factor
	up.pressed = false
	root.push_input(up, false)
	await process_frame

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(1080,490)
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var demo = bunker.get_node("ScavengeDemo")
	demo._offline_workshop = true
	var view = bunker._attach_water_treatment_view()
	var network = bunker.get_node("NetworkOverlay")
	network._mobile_controls = true
	network.set_systems_panel_visible(false)
	network._layout_toggles(true)
	for frame in range(5):
		await process_frame
	demo._layout_column()
	await process_frame
	var more := demo._more_button as Button
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	await tap(more.get_global_rect().get_center(), scale)
	if not demo._more_actions_open or not demo._extra_scroll.visible:
		fail("A real touch must open More")
		return
	var radio := demo.get("_radio_button") as Button
	var radio_requests := [0]
	demo.radio_requested.connect(func() -> void: radio_requests[0] += 1)
	var extra_scroll := demo.get("_extra_scroll") as ScrollContainer
	extra_scroll.ensure_control_visible(radio)
	await process_frame
	var visible_radio := extra_scroll.get_global_rect().intersection(radio.get_global_rect())
	if visible_radio.size.y * scale < 48 or visible_radio.size.x * scale < 48:
		fail("Radio rect %s at scale %s must fit inside More %s" % [radio.get_global_rect(), scale, extra_scroll.get_global_rect()])
		return
	await tap(radio.get_global_rect().get_center(), scale)
	if radio_requests[0] != 1:
		fail("A touch on Radio must emit exactly one request")
		return
	await tap(demo._systems_button.get_global_rect().get_center(), scale)
	var toggles: Control = network.get_node("OverlayToggles/Toggles")
	if not toggles.visible:
		fail("A real touch must open Systems while More is open")
		return
	for entry in [["PowerToggle", "power"], ["WaterToggle", "water"], ["AirToggle", "air"]]:
		var button := toggles.get_node(entry[0]) as BaseButton
		await tap(button.get_global_rect().get_center(), scale)
		if not network.is_network_visible(entry[1]):
			fail("A real touch must activate network switch " + entry[1])
			return
	await tap(demo._systems_button.get_global_rect().get_center(), scale)
	if toggles.visible:
		fail("A real touch must close Systems")
		return
	# The headless desktop runner needs the same framing as the mobile fixture.
	var rig: Variant = bunker.get_node("CameraRig")
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	rig._pan_target = rig.position
	rig.camera.size = 19.5
	rig._zoom_target = 19.5
	await process_frame
	var camera := rig.camera as Camera3D
	var room := bunker.get_node("BunkerShell/Rooms/room.water-treatment") as Node3D
	var point := camera.unproject_position(room.to_global(Vector3(0,0,2.9)))
	if demo._extra_scroll.get_global_rect().has_point(point):
		fail("The water room centre is blocked by extra navigation")
		return
	await tap(point, scale)
	if not view._screen.visible:
		fail("A real touch at the water room must still open its view: %s" % point)
		return
	view.close()
	await process_frame
	await tap(more.get_global_rect().get_center(), scale)
	if demo._more_actions_open:
		fail("A real touch must close More")
		return
	print("PASS real viewport touch opens More, all three system switches and water room at ", point)
	bunker.queue_free()
	await process_frame
	quit(0)
