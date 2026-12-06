extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists("user://last100_run_state.json"):
		push_error("Use an isolated Godot profile.")
		quit(1)
		return
	Last100RunState.set_crew_roster([
		{"id": "ash", "displayName": "Ash"},
		{"id": "mira", "displayName": "Mira"},
	])
	Last100RunState.set_materials({"wood": 4, "metal": 2})
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var view: Variant = scene._attach_dormitory_view()
	for i in range(6):
		if absf(view.AISLE_POSITIONS[i].x - view.BED_POSITIONS[i].x) > 0.12:
			_fail("A resident's aisle position must stay near their assigned bed.")
			return
	if not view.has_method("_set_room_art"):
		_fail("The sleep bay needs an asset-independent room fallback.")
		return
	view._set_room_art(null, false)
	if not view._fallback_room.visible or view._fallback_beds.size() != 6 or view._fallback_beds[4].visible or view._fallback_beds[5].visible:
		_fail("Missing artwork must show exactly four fallback beds.")
		return
	view._set_room_art(null, true)
	if not view._fallback_beds[4].visible or not view._fallback_beds[5].visible:
		_fail("The fallback upgrade must visibly add two beds.")
		return
	for i in range(6):
		for j in range(i):
			if absf(view.AISLE_POSITIONS[i].x - view.AISLE_POSITIONS[j].x) < 0.095:
				_fail("Assigned occupants must have distinct aisle positions.")
				return
	var rig: Variant = scene.get_node("CameraRig")
	var room: Node3D = scene.get_node("BunkerShell/Rooms/room.dormitory")
	await process_frame
	var location: Vector2 = rig.camera.unproject_position(room.to_global(Vector3(0, 0, 2.9)))
	_touch(rig, location, 0, true)
	_touch(rig, location, 1, true)
	_touch(rig, location, 1, false)
	_touch(rig, location, 0, false)
	if view._screen.visible:
		_fail("Pinch must not open the sleep bay.")
		return
	_touch(rig, location, 0, true)
	var drag := InputEventScreenDrag.new()
	drag.position = location + Vector2(30, 0)
	drag.relative = Vector2(30, 0)
	rig._unhandled_input(drag)
	_touch(rig, location, 0, false)
	if view._screen.visible:
		_fail("Drag must not open the sleep bay.")
		return
	_touch(rig, location, 0, true)
	_touch(rig, location, 0, false)
	await process_frame
	if not view._screen.visible or view._bed_markers.get_child_count() != 4 or not _matches_optional_art(view, "sleep-bay.jpg"):
		_fail("Tapping room must reveal the four-bed game artwork and controls.")
		return
	for viewport_size in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1080, 490)]:
		root.size = viewport_size
		await process_frame
		await process_frame
		var visible := root.get_visible_rect()
		if not visible.grow(0.1).encloses(view._count.get_global_rect()):
			_fail("The bed count must remain inside the screen at %s." % viewport_size)
			return
		var scale := minf(viewport_size.x / visible.size.x, viewport_size.y / visible.size.y)
		var controls: Array[Node] = view._bed_markers.get_children()
		for child in view._screen.get_children():
			if child is Button:
				controls.append(child)
		controls.append(view._upgrade)
		var target_areas: Array[Rect2] = []
		for control in controls:
			var area: Rect2 = control.get_global_rect()
			if minf(area.size.x, area.size.y) * scale < 48 or not visible.encloses(area):
				_fail("Sleep-bay action %s is too small or clipped at %s" % [control.text, viewport_size])
				return
			for prior in target_areas:
				if prior.intersects(area):
					_fail("Sleep-bay actions overlap at %s" % viewport_size)
					return
			target_areas.append(area)
	if ResourceLoader.exists(view.BUTTON_ART, "Texture2D"):
		var marker := view._bed_markers.get_child(0) as Button
		if not marker.get_theme_stylebox("normal") is StyleBoxTexture or marker.text != "Free bed":
			_fail("The illustrated button must keep its separate readable label.")
			return
	view._bed_markers.get_child(0).pressed.emit()
	view._chooser.id_pressed.emit(1)
	view._chooser.hide()
	if Last100RunState.dormitory_state()["beds"][0] != "ash" or view._residents.get_child_count() != 1:
		_fail("Bed control must assign a real resident, with a separate figure.")
		return
	view._bed_markers.get_child(1).pressed.emit()
	if not view._chooser.get_item_text(1).contains("Bed 1"):
		_fail("A current bed must be shown before selecting its resident.")
		return
	view._chooser.id_pressed.emit(2)
	view._chooser.hide()
	view._bed_markers.get_child(1).pressed.emit()
	view._chooser.id_pressed.emit(1)
	view._chooser.hide()
	var beds: Array = Last100RunState.dormitory_state()["beds"]
	if beds[0] != "" or beds[1] != "ash" or not view._feedback.text.contains("Mira needs a bed."):
		_fail("Moving a resident must identify the displaced resident.")
		return
	view._upgrade.pressed.emit()
	if not _matches_optional_art(view, "sleep-bay-bunks.jpg") or view._bed_markers.get_child_count() != 6 or view._residents.get_child_count() != 1:
		_fail("Upgrade must show the matching six-bed art and preserve the resident.")
		return
	if Last100RunState.material_amount("wood") != 0 or Last100RunState.material_amount("metal") != 0:
		_fail("Upgrade must charge its displayed price exactly once.")
		return
	var six := []
	for i in range(6):
		six.append({"id": "person%d" % i, "displayName": "Person %d" % i})
	Last100RunState.set_crew_roster(six)
	for i in range(6):
		if not Last100RunState.set_dormitory_bed(i, "person%d" % i):
			_fail("Six valid occupants should be assignable.")
			return
	view._refresh()
	await process_frame
	await process_frame
	var occupants: Array = view._residents.get_children()
	if occupants.size() != 6:
		_fail("Only assigned people should appear in the expanded room.")
		return
	for i in range(occupants.size()):
		for j in range(i):
			if occupants[i].get_global_rect().intersects(occupants[j].get_global_rect()):
				_fail("The six occupant spaces must remain distinct.")
				return
	view.close()
	if view._screen.visible:
		_fail("Close must return to the bunker.")
		return
	scene.get_node("ScavengeDemo").dormitory_requested.emit()
	if not view._screen.visible:
		_fail("The actions menu must offer a second path to the same sleep bay.")
		return
	scene.queue_free()
	await process_frame
	print("PASS: bunk artwork, upgrade and assignment through Bunker controls")
	quit(0)


func _matches_optional_art(view: CanvasLayer, file_name: String) -> bool:
	var path := "res://assets/bunker/generated/dormitory/" + file_name
	if ResourceLoader.exists(path, "Texture2D"):
		return view._art.texture != null and view._art.texture.resource_path == path
	return view._art.texture == null and view._count.text.contains("beds")


func _touch(rig: Node, location: Vector2, finger: int, pressed: bool) -> void:
	var touch := InputEventScreenTouch.new()
	touch.index = finger
	touch.position = location
	touch.pressed = pressed
	rig._unhandled_input(touch)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
