extends SceneTree

const EXPAND := preload("res://scenes/expand_bay.tscn")
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const PROJECT := "infrastructure.floor-expansion"

func _initialize() -> void:
	call_deferred("_run")

func check(condition: bool, message: String) -> bool:
	if not condition:
		printerr("FAIL: ", message)
		quit(1)
	return condition

func _run() -> void:
	if not check(not FileAccess.file_exists(Last100RunState.SAVE_PATH), "Use an empty isolated profile"):
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	var menu = EXPAND.instantiate()
	menu._android_economy = true
	root.add_child(menu)
	await process_frame
	menu._checking_host = false
	menu._host_required = false
	menu._bootstrap_bag()
	menu._refresh()
	menu._on_build_pressed(PROJECT)
	menu._arm_floor_return_focus()
	if not check(Last100RunState.consume_pending_bay_fanfare() == "", "Rejected purchase must not focus"):
		return
	Last100RunState.set_materials({"metal":2,"wood":2,"construction-material":4})
	menu._refresh()
	menu._on_build_pressed(PROJECT)
	if not check(Last100RunState.floor_unlocked() and Last100RunState.consume_pending_bay_fanfare() == "", "Purchase must wait for explicit return"):
		return
	menu._arm_floor_return_focus()
	if not check(Last100RunState.consume_pending_bay_fanfare() == PROJECT, "Confirmed return must arm focus"):
		return
	menu._arm_floor_return_focus()
	if not check(Last100RunState.consume_pending_bay_fanfare() == "", "Return must arm only once"):
		return
	menu.queue_free()
	await process_frame
	var reopened = EXPAND.instantiate()
	reopened._android_economy = true
	root.add_child(reopened)
	await process_frame
	reopened._checking_host = false
	reopened._host_required = false
	reopened._refresh()
	if not check(not reopened._floor_built_this_session, "Opening an already unlocked floor must not mark a new purchase"):
		return
	reopened._arm_floor_return_focus()
	if not check(Last100RunState.consume_pending_bay_fanfare() == "", "Returning without purchase must not focus"):
		return
	reopened.queue_free()
	var bunker = BUNKER.instantiate()
	root.add_child(bunker)
	await process_frame
	Last100BunkerBayState.apply_floor_expansion(bunker, true)
	var rig = bunker.get_node("CameraRig")
	var camera: Camera3D = rig.get_node("Camera3D")
	var actions = bunker.get_node("ScavengeDemo")
	actions._offline_workshop = true
	rig.rotation_degrees = Vector3(-4, 5, 0)
	for dimensions in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(2400, 1080)]:
		root.size = dimensions
		await process_frame
		actions._layout_column()
		bunker._play_bay_expand_fanfare(PROJECT)
		rig.force_update_transform()
		var size := root.get_visible_rect().size
		var bay := camera.unproject_position(Vector3(14, 11.5, -3)) / size
		var stairs := camera.unproject_position(Vector3(20, 7.3, 4.75)) / size
		var goal_rect: Rect2 = actions._goal_backdrop.get_global_rect()
		var device_rect: Rect2 = actions._device_status_label.get_global_rect()
		print("FOCUS ", dimensions, " logical=", size, " bay=", bay, " stairs=", stairs, " goal=", goal_rect, " device=", device_rect)
		if not check(goal_rect.position.y >= size.y - 94 and goal_rect.end.y <= size.y and goal_rect.encloses(device_rect), "Mobile tips and device status must fit in the footer"):
			return
		if not check(goal_rect.position.x >= 460 and goal_rect.end.x <= size.x - 156, "The footer must clear crew cards and the day badge"):
			return
		if not check(not goal_rect.has_point(bay * size) and not goal_rect.has_point(stairs * size), "Bay and stairs must clear the actual goal backdrop"):
			return
		if not check(bay.x > 0.3 and bay.x < 0.98 and bay.y > 0.2 and bay.y < 0.9 and stairs.x > 0.3 and stairs.x < 0.98 and stairs.y > 0.2 and stairs.y < 0.9, "Bay and stairs must clear the top and left HUD zones"):
			return
	rig.pan_by(Vector2(-2, -1))
	rig.zoom_by(2)
	var pan = rig._pan_target
	var zoom = rig._zoom_target
	await create_timer(0.3).timeout
	if not check(rig._pan_target == pan and rig._zoom_target == zoom, "Manual pan/zoom must not be overwritten"):
		return
	Last100RunState.note_bay_fanfare(PROJECT)
	bunker._play_return_juice()
	if not check(Last100RunState.consume_pending_bay_fanfare() == "", "Bunker consumes focus on first entry"):
		return
	if OS.has_feature("android"):
		bunker.queue_free()
		await process_frame
		var button_menu = EXPAND.instantiate()
		root.add_child(button_menu)
		current_scene = button_menu
		await process_frame
		button_menu._checking_host = false
		button_menu._host_required = false
		button_menu._refresh()
		if not check(not button_menu._floor_built_this_session, "Reopened menu must not arm a purchase"):
			return
		button_menu.continue_button.pressed.emit()
		await scene_changed
		await process_frame
		var returned = current_scene
		if not check(returned != null and returned.scene_file_path == "res://scenes/bunker_cutaway.tscn", "Continue button must return to the bunker"):
			return
		var returned_rig = returned.get_node("CameraRig")
		if not check(Last100RunState.pending_bay_fanfare_id == "" and returned_rig.position.distance_to(Vector3(0, 7.5, 32)) < 0.01, "Normal Android return without purchase must not focus stairs"):
			return
		print("PASS Android continue button and scene return without purchase")
	print("PASS floor return focus: rejected purchase, explicit return, once, viewports, manual control")
	quit(0)
