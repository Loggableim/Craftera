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
	up.pressed = false
	root.push_input(up, false)
	await process_frame
	await process_frame

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.size = Vector2i(800, 360)
	Input.emulate_mouse_from_touch = true
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	var overlay: Variant = scene.get_node("NetworkOverlay")
	launch._offline_workshop = true
	overlay._mobile_controls = true
	root.add_child(scene)
	# Android _ready already owns the room view and its room_tap connection.
	var view: Variant = scene.get_node_or_null("DormitoryView")
	if view == null:
		view = scene._attach_dormitory_view()
	var view_count := 0
	for child in scene.get_children():
		if child.get_script() == view.get_script():
			view_count += 1
	print("Dormitory views=", view_count, " android=", OS.has_feature("android"))
	if view_count != 1:
		fail("Expected exactly one dormitory view")
		return
	for i in range(10):
		await process_frame
	launch._layout_column()
	overlay._layout_toggles(true)
	await process_frame
	var rig: Variant = scene.get_node("CameraRig")
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	rig._pan_target = rig.position
	rig.camera.size = 19.5
	rig._zoom_target = 19.5
	await process_frame
	var room: Node3D = scene.get_node("BunkerShell/Rooms/room.dormitory")
	var point: Vector2 = rig.camera.unproject_position(room.to_global(Vector3(0, 0, 2.9)))
	var scale := Vector2(root.size) / root.get_visible_rect().size
	print("logical room center ", point, " physical ", point * scale, " more ", launch._more_button.get_global_rect(), " viewport ", root.get_visible_rect())
	for offset in [-2.0, 0.0, 2.0]:
		var room_point: Vector2 = rig.camera.unproject_position(room.to_global(Vector3(offset, 0, 2.9))) * scale
		await tap(room_point)
		print("More closed x=", offset, " physical=", room_point, " opened=", view._screen.visible)
		if not view._screen.visible:
			fail("Dormitory touch intercepted with More closed at room x=%s" % offset)
			return
		view.close()
	await tap(launch._more_button.get_global_rect().get_center() * scale)
	if not launch._more_actions_open:
		fail("Real More touch did not open actions")
		return
	for offset in [-2.0, 0.0, 2.0]:
		var room_point: Vector2 = rig.camera.unproject_position(room.to_global(Vector3(offset, 0, 2.9))) * scale
		await tap(room_point)
		print("More open x=", offset, " physical=", room_point, " opened=", view._screen.visible)
		if not view._screen.visible:
			fail("Dormitory touch intercepted with More open at room x=%s" % offset)
			return
		view.close()
	# Exercise the real Back control while More remains open, then re-enter.
	var events := {"room": 0, "back": 0}
	rig.room_tap.connect(func(_position: Vector2): events.room += 1)
	view._back.pressed.connect(func(): events.back += 1)
	await tap(point * scale)
	if not view._screen.visible:
		fail("More-open center room tap did not open")
		return
	var back_point: Vector2 = view._back.get_global_rect().get_center() * scale
	print("MORE_BACK room=", point * scale, " back=", back_point, " rect=", view._back.get_global_rect())
	await tap(back_point)
	if view._screen.visible or events.back != 1 or events.room != 1 or not launch._more_actions_open:
		fail("More-open Back failed or leaked a room tap: " + str(events))
		return
	await tap(point * scale)
	if not view._screen.visible or events.room != 2:
		fail("More-open room could not reopen after real Back: " + str(events))
		return
	await tap(view._back.get_global_rect().get_center() * scale)
	if view._screen.visible or events.back != 2:
		fail("Second More-open Back failed: " + str(events))
		return
	await tap(launch._systems_button.get_global_rect().get_center() * scale)
	var toggles: Control = overlay.get_node("OverlayToggles/Toggles")
	if not toggles.visible:
		fail("Real Network lines touch did not open toggles")
		return
	var power: CheckButton = toggles.get_node("PowerToggle")
	await tap(power.get_global_rect().get_center() * scale)
	if not power.button_pressed:
		fail("Real Power network toggle touch failed")
		return
	await tap(point * scale)
	if not view._screen.visible:
		fail("Dormitory center touch was intercepted with More and networks open")
		return
	var room_before: int = events.room
	var back_before: int = events.back
	back_point = view._back.get_global_rect().get_center() * scale
	print("NETWORK_BACK room=", point * scale, " back=", back_point, " rect=", view._back.get_global_rect(), " counts=", events)
	await tap(back_point)
	if view._screen.visible or events.back != back_before + 1 or events.room != room_before or not toggles.visible:
		fail("Network-open Back failed or leaked a room tap: " + str(events))
		return
	await tap(point * scale)
	if not view._screen.visible or events.room != room_before + 1 or not toggles.visible:
		fail("Network-open room could not reopen after real Back: " + str(events))
		return
	print("BACK_SEQUENCE events=", events, " network_open=", toggles.visible, " more_open=", launch._more_actions_open)
	print("PASS real viewport touchscreen room tap: More closed/open, network Power toggled and open")
	quit(0)
