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

func snapshot() -> Dictionary:
	return {"day":Last100RunState.day, "chips":Last100RunState.survival_chips.duplicate(true), "seeded":Last100RunState.survival_chips_seeded, "flags":Last100RunState.flags.duplicate(true), "devices":Last100RunState.room_devices.duplicate(true), "deltas":Last100RunState.last_chip_deltas.duplicate(true), "morale":Last100RunState.morale, "attraction":Last100RunState.attraction}

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	if not Last100RunState.save():
		fail("Cannot save test fixture")
		return
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	launch._offline_workshop = true
	root.add_child(scene)
	for i in range(8):
		await process_frame
	launch._desktop_device_snapshot = {}
	launch.refresh_device_status()
	var status: Label = scene.get_node("ScavengeDemo/DeviceStatusLabel")
	var host: Variant = scene.get_node("HostReportStub")
	if not status.is_visible_in_tree():
		fail("DeviceStatusLabel must be visible")
		return
	if host._android_day_failure_message("stale-day") != "Day changed. Check bunker status." or host._android_day_failure_message("unknown-test") != "Day could not advance. Try again.":
		fail("Stale and unknown failures must be distinguishable")
		return
	var baseline := snapshot()
	var saved := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	Last100RunState._scavenge_staging = true
	host._advance_android_presentation_day()
	var staging_text := status.text
	if snapshot() != baseline or staging_text != "Another action is finishing. Try Next day again.":
		fail("Staging refusal must be visible and not claim a save failure")
		return
	Last100RunState._scavenge_staging = false
	await process_frame
	Last100RunState.kernel_materials_synced = true
	host._advance_android_presentation_day()
	var owner_text := status.text
	Last100RunState.kernel_materials_synced = false
	if snapshot() != baseline or owner_text != "Day unavailable in this session.":
		fail("Host-owned refusal must be visible and not claim a save failure")
		return
	await process_frame
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Cannot force save failure")
		return
	host._advance_android_presentation_day()
	var save_text := status.text
	if DirAccess.remove_absolute(temp) != OK:
		fail("Cannot release forced save failure")
		return
	if snapshot() != baseline or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != saved or save_text != "Day could not be saved. Try Next day again.":
		fail("Save failure must show saving problem and roll back all state/disk")
		return
	await process_frame
	host._advance_android_presentation_day()
	host._advance_android_presentation_day()
	if Last100RunState.day != 2:
		fail("Immediate double invocation must advance only once")
		return
	await process_frame
	host._advance_android_presentation_day()
	if Last100RunState.day != 3:
		fail("A deliberate subsequent day after unlock must work")
		return
	await process_frame
	root.size = Vector2i(800, 360)
	Input.emulate_mouse_from_touch = true
	var hud: Variant = scene.get_node("HUD")
	hud.set_sidecar_controls(true, false, null, "presentation")
	if hud.advance_pressed.is_connected(host._on_advance_pressed):
		hud.advance_pressed.disconnect(host._on_advance_pressed)
	# Explicit test-only simulation of Android's dispatch; OS feature remains desktop.
	hud.advance_pressed.connect(host._advance_android_presentation_day)
	for i in range(4):
		await process_frame
	var next: Button = Last100HudBinder.find_time_button(hud._mounted_shell(), "SpeedButton")
	if next == null or next.disabled or not next.is_visible_in_tree():
		fail("HUD Next day must be visible and enabled for touch")
		return
	var scale := Vector2(root.size) / root.get_visible_rect().size
	var point := next.get_global_rect().get_center() * scale
	var day_before: int = Last100RunState.day
	Last100RunState._scavenge_staging = true
	await tap(point)
	Last100RunState._scavenge_staging = false
	if Last100RunState.day != day_before or status.text != "Another action is finishing. Try Next day again.":
		fail("Real HUD touch during staging must show the refusal without advancing")
		return
	await tap(point)
	if Last100RunState.day != day_before + 1:
		fail("Real HUD touch after staging must advance one day")
		return
	print("CHECK actual HUD touch=", point, " button=", next.get_global_rect(), " staging and next day passed")
	print("CHECK staging=", staging_text, " host=", owner_text, " save=", save_text)
	print("PASS unavailable, save failure rollback, double invocation and simulated Android HUD touches")
	quit(0)
