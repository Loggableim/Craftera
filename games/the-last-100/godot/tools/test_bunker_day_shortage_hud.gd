extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func refresh(scene: Node) -> String:
	var host: Variant = scene.get_node("HostReportStub")
	host._using_sidecar = false
	host._awaiting_initial_sidecar = false
	scene._merge_run_state_hud_summary()
	await process_frame
	await process_frame
	var label: Label = scene.get_node("HUD").find_child("AlertStrip", true, false).get_node("Row/Message")
	return label.text

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	for resource in ["air", "water", "food", "power"]:
		Last100RunState.survival_chips[resource] = 0
	if not Last100RunState.save():
		fail("Could not save pre-day fixture")
		return
	var scene: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	scene._offline_shortage_projection = true
	root.add_child(scene)
	for i in range(8):
		await process_frame
	var before: String = await refresh(scene)
	var disk_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force save failure")
		return
	var failed := Last100RunState.advance_android_day(1)
	DirAccess.remove_absolute(temp)
	var after_failed: String = await refresh(scene)
	if failed.ok or failed.reason != "save-failed" or after_failed != before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before:
		fail("An uncommitted day may not publish a shortage warning or alter disk")
		return
	var day := Last100RunState.advance_android_day(1)
	if not day.ok or int(day.shortages.air) != 4 or int(day.shortages.water) != 4 or int(day.shortages.food) != 4:
		fail("Expected four-resident confirmed shortage")
		return
	var warning: String = await refresh(scene)
	print("CHECK warning=", warning, " alerts=", scene.get_node("HUD").get_snapshot().get("alerts"))
	if not warning.contains("Day 2") or not warning.contains("Air 4") or not warning.contains("Water 4") or not warning.contains("Food 4"):
		fail("Normal bunker refresh must show all actual shortages")
		return
	if not Last100RunState.load_from_disk():
		fail("Reload failed")
		return
	var reloaded: String = await refresh(scene)
	if reloaded != warning:
		fail("Confirmed shortage warning must survive reload")
		return
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.flags["flag.room-fire"] = true
	var fire: String = await refresh(scene)
	print("CHECK fire priority=", fire)
	if not fire.to_lower().contains("fire"):
		fail("Fire warning must take priority over shortage")
		return
	scene._offline_shortage_projection = false
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = false
	Last100RunState.flags.erase("flag.room-fire")
	var desktop: String = await refresh(scene)
	if desktop == warning:
		fail("Desktop authority must not receive the Android shortage projection")
		return
	print("PASS real day shortage, normal bunker HUD refresh, failure rollback, reload, fire priority and desktop gate")
	quit(0)
