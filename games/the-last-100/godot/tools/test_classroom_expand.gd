extends SceneTree
## Run headless in an empty Godot user profile.
## Set LAST100_SIDECAR_URL and pass -- --host for the real Desktop build path.

const EXPAND := preload("res://scenes/expand_bay.tscn")
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const CLASSROOM := "room.classroom"
const DEADLINE_MS := 6500


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		push_error("Use an isolated, empty user profile.")
		quit(2)
		return
	var use_host := OS.get_cmdline_user_args().has("--host")
	if use_host and OS.get_environment("LAST100_SIDECAR_URL").is_empty():
		push_error("Set LAST100_SIDECAR_URL to a fresh sidecar.")
		quit(2)
		return
	if not use_host:
		OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var viewport := SubViewport.new()
	viewport.size = Vector2i(1080, 490)
	root.add_child(viewport)
	var scene := EXPAND.instantiate()
	viewport.add_child(scene)
	var bunker := BUNKER.instantiate()
	if bunker.get_node_or_null("BunkerShell/Rooms/" + CLASSROOM) == null:
		bunker.free()
		viewport.free()
		_fail("The cutaway needs a separate classroom bay.")
		return
	var ran := false
	if use_host:
		ran = await _host_build(scene, bunker)
	else:
		ran = await _offline_save(scene, bunker)
	bunker.free()
	viewport.queue_free()
	await process_frame
	if ran:
		print("PASS: Classroom scope and Expand flow (%s)." % ("live host" if use_host else "offline save"))
		quit()


func _host_build(scene: Control, bunker: Node3D) -> bool:
	var client := scene.get_node("ExpandSidecarClient") as Last100HostSidecarClient
	if not await _wait_until(func() -> bool: return client.connected):
		return _fail("The live Expand snapshot never arrived.")
	var row := _classroom_row(scene)
	if row == null:
		return _fail("A classroom offer from the host should create a Build row.")
	var legacy := client.last_snapshot.duplicate()
	legacy.erase("classroomBuild")
	scene.call("_on_sidecar_snapshot", legacy)
	if _classroom_row(scene) != null:
		return _fail("A legacy desktop snapshot must keep the original build options.")
	scene.set("_pending_room_id", CLASSROOM)
	scene.call("_refresh")
	var unconfirmed := client.last_snapshot.duplicate()
	unconfirmed["command"] = null
	scene.call("_on_sidecar_snapshot", unconfirmed)
	var continue_button := scene.find_child("ContinueButton", true, false) as Button
	if continue_button.disabled or Last100RunState.has_built_room(CLASSROOM):
		return _fail("An unconfirmed build must release Continue without claiming success.")
	row = _classroom_row(scene)
	var confirm := scene.find_child("ConfirmBuild", true, false) as Button
	row.pressed.emit()
	if not confirm.disabled:
		return _fail("A fresh host should be short on classroom materials.")
	# A fresh Slice A host starts with Hydroponics built. Exercise the longest list too.
	var all_unbuilt := client.last_snapshot.duplicate()
	all_unbuilt["builtRoomIds"] = []
	scene.call("_on_sidecar_snapshot", all_unbuilt)
	await process_frame
	var column := scene.get("room_column") as VBoxContainer
	if column.get_child_count() != 7 or not await _classroom_row_fits(scene):
		return _fail("The seventh Build row and Continue must both be reachable at 1080 × 490.")
	scene.call("_on_sidecar_snapshot", client.last_snapshot)
	var room := bunker.get_node("BunkerShell/Rooms/" + CLASSROOM) as Node3D
	Last100BunkerBayState.apply_bay_progress(bunker, client.last_snapshot["builtRoomIds"])
	if room.visible:
		return _fail("The desktop-only annex should be hidden before it is built.")

	var grant_client := Last100HostSidecarClient.new()
	grant_client.fetch_snapshot_on_ready = false
	root.add_child(grant_client)
	var granted := {"count": 0}
	grant_client.snapshot_received.connect(func(_snapshot: Dictionary) -> void: granted["count"] += 1)
	for i in range(8):
		grant_client.apply_minigame_reward(Last100ScavengeDemoState.HOST_RUIN_ID, 80)
	var all_granted := await _wait_until(func() -> bool: return granted["count"] == 8)
	grant_client.queue_free()
	if not all_granted:
		return _fail("The fresh host did not grant the eight Ruin Crawl rewards.")
	client.refresh_snapshot()
	if not await _wait_until(func() -> bool:
		var candidate := _classroom_row(scene)
		return candidate != null and not confirm.disabled
	):
		return _fail("The funded classroom should be buildable.")

	row = _classroom_row(scene)
	if not await _classroom_row_fits(scene):
		return _fail("The classroom Build and Continue buttons must fit the viewport.")
	var materials_before: Dictionary = client.last_snapshot["materials"]
	row.pressed.emit()
	if client.last_snapshot["materials"] != materials_before or Last100RunState.has_built_room(CLASSROOM):
		return _fail("Selecting the classroom must not build or spend anything.")
	confirm.pressed.emit()
	confirm.pressed.emit()
	if not await _wait_until(func() -> bool: return client.last_snapshot.get("builtRoomIds", []).has(CLASSROOM)):
		return _fail("The Build button did not produce an authoritative classroom.")
	var snapshot := client.last_snapshot
	var materials: Dictionary = snapshot["materials"]
	if (
		int(materials_before["wood"]) - int(materials["wood"]) != 8
		or int(materials_before["construction-material"]) - int(materials["construction-material"]) != 6
		or snapshot.get("builtRoomIds", []).count(CLASSROOM) != 1
		or _classroom_row(scene) != null
		or continue_button.disabled
	):
		return _fail("Wrong material debit, duplicate room or locked Continue.")
	Last100BunkerBayState.apply_bay_progress(bunker, snapshot["builtRoomIds"])
	var props := room.get_node("Props") as Node3D
	var light := room.get_node("RoomLight") as OmniLight3D
	if not room.visible or not props.visible or light.light_energy <= Last100BunkerBayState.UNBUILT_LIGHT_ENERGY:
		return _fail("A confirmed build must light and furnish the classroom.")
	Last100BunkerBayState.apply_bay_progress(bunker, [])
	if room.visible or props.visible:
		return _fail("A snapshot before construction must hide the annex again.")
	print("Classroom: wood %d → %d, construction material %d → %d; annex restores with host progress." % [
		materials_before["wood"], materials["wood"], materials_before["construction-material"], materials["construction-material"],
	])
	await create_timer(0.9).timeout
	return true


func _offline_save(scene: Control, bunker: Node3D) -> bool:
	if not await _wait_until(func() -> bool: return not scene.get("_checking_host")):
		return _fail("Offline Expand did not settle.")
	Last100RunState.set_built_room_ids(Last100BunkerBayState.EXPANDABLE_ROOM_IDS)
	if Last100RunState.get_built_room_ids().size() != 6 or not Last100PresentationGoals._all_bays_built():
		return _fail("The existing mobile objective must still count six bays.")
	Last100RunState.add_material("wood", 8)
	Last100RunState.add_material("construction-material", 6)
	var before := Last100RunState.get_materials()
	Last100RunState.save()
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		return _fail("The existing save did not reload.")
	scene.call("_refresh")
	scene.call("_on_build_pressed", CLASSROOM)
	if (
		_classroom_row(scene) != null
		or Last100RunState.get_materials() != before
		or Last100RunState.get_built_room_ids().size() != 6
		or Last100RunState.has_built_room(CLASSROOM)
	):
		return _fail("Offline saves must have six bays and cannot purchase a classroom.")
	Last100BunkerBayState.apply_bay_progress(bunker, Last100RunState.get_built_room_ids())
	if (bunker.get_node("BunkerShell/Rooms/" + CLASSROOM) as Node3D).visible:
		return _fail("The annex must stay hidden for a legacy offline save.")
	print("Offline save: six existing bays, identical inventories, annex unavailable.")
	return true


func _classroom_row(scene: Control) -> Button:
	for row in (scene.get("room_column") as VBoxContainer).get_children():
		if row is Button and row.get_meta("room_id", "") == CLASSROOM:
			return row
	return null


func _classroom_row_fits(scene: Control) -> bool:
	var row := _classroom_row(scene)
	if row == null:
		return false
	var scroll := row.get_parent().get_parent() as ScrollContainer
	if scroll == null:
		return false
	scroll.ensure_control_visible(row)
	await process_frame
	var continue_button := scene.find_child("ContinueButton", true, false) as Button
	return (
		scroll.get_global_rect().encloses(row.get_global_rect())
		and scene.get_global_rect().encloses(continue_button.get_global_rect())
		and scene.get_global_rect().encloses((scene.find_child("ConfirmBuild", true, false) as Button).get_global_rect())
	)


func _wait_until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + DEADLINE_MS
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return condition.call()


func _fail(message: String) -> bool:
	push_error(message)
	quit(1)
	return false
