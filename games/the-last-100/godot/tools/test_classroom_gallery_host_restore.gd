extends SceneTree

# Eight explicit test reward grants fund construction; they are not played runs.
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const EXPAND := preload("res://scenes/expand_bay.tscn")
const ROOM := "room.classroom"
var failure := ""
var reply: Dictionary = {}

func _initialize() -> void:
	call_deferred("_run")

func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and failure.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
		OS.delay_msec(5)
	return failure.is_empty() and bool(predicate.call())

func _fail(message: String) -> void:
	push_error("FAIL classroom gallery: " + message + " " + failure)
	quit(1)

func _command(client: Last100HostSidecarClient, kind: String, data: Dictionary = {}) -> bool:
	reply = {}
	client.post_command(kind, data)
	return await _until(func() -> bool: return reply.get("command", {}).get("type") == kind and reply.get("command", {}).get("ok") == true)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH) or OS.get_environment("LAST100_SIDECAR_URL").is_empty():
		_fail("Need an isolated profile and sidecar")
		return
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	current_scene = bunker
	var main := bunker.get_node("HostReportStub/HostSidecarClient") as Last100HostSidecarClient
	main.snapshot_received.connect(func(value): reply = value if value.has("command") else reply)
	main.command_failed.connect(func(message): failure = message)
	if not await _until(func() -> bool:
		if not main.connected and not main._busy: main.refresh_snapshot()
		return main.connected and main.last_snapshot.has("builtRoomIds")):
		_fail("Initial host snapshot unavailable")
		return
	var shell := bunker.get_node("BunkerShell")
	var room := shell.get_node("Rooms/room.classroom") as Node3D
	var annex := room.get_node("CrewGalleryAnnex") as CSGBox3D
	var upper := shell.get_node("CrewGalleryUpper") as CSGBox3D
	if room.is_visible_in_tree() or annex.is_visible_in_tree() or main.last_snapshot.builtRoomIds.has(ROOM):
		_fail("Unbuilt room or annex visible")
		return
	var grant := Last100HostSidecarClient.new()
	grant.fetch_snapshot_on_ready = false
	root.add_child(grant)
	var received := {"count": 0}
	grant.snapshot_received.connect(func(_value): received.count += 1)
	grant.command_failed.connect(func(message): failure = message)
	for i in range(8):
		grant.apply_minigame_reward(Last100ScavengeDemoState.HOST_RUIN_ID, 80)
	if not await _until(func() -> bool: return received.count == 8):
		_fail("Eight test rewards not confirmed")
		return
	grant.queue_free()
	main.refresh_snapshot()
	if not await _until(func() -> bool: return main.last_snapshot.get("materials", {}).get("wood", 0) >= 8):
		_fail("Funded snapshot missing")
		return
	if not await _command(main, "save-checkpoint", {"name": "classroom-before"}):
		_fail("Checkpoint not confirmed")
		return
	var before := reply.duplicate(true)
	var viewport := SubViewport.new()
	viewport.size = Vector2i(1080, 490)
	root.add_child(viewport)
	var expand := EXPAND.instantiate()
	viewport.add_child(expand)
	var build_client := expand.get_node("ExpandSidecarClient") as Last100HostSidecarClient
	if not await _until(func() -> bool: return build_client.connected and not expand.get("_checking_host")):
		_fail("Expand client not connected")
		return
	var button: Button = null
	for candidate in (expand.get("room_column") as VBoxContainer).get_children():
		if candidate is Button and candidate.get_meta("room_id", "") == ROOM:
			button = candidate
	if button == null:
		_fail("Classroom offer missing")
		return
	button.pressed.emit()
	var confirm := expand.find_child("ConfirmBuild", true, false) as Button
	if confirm == null or confirm.disabled:
		_fail("Funded build button disabled")
		return
	confirm.pressed.emit()
	if not await _until(func() -> bool: return build_client.last_snapshot.get("builtRoomIds", []).has(ROOM)):
		_fail("Host build not confirmed")
		return
	var built := build_client.last_snapshot.duplicate(true)
	if built.get("command", {}).get("type") != "expand-spend" or built.get("command", {}).get("ok") != true or int(before.materials.wood) - int(built.materials.wood) != 8 or int(before.materials["construction-material"]) - int(built.materials["construction-material"]) != 6:
		_fail("Build reply or material costs differ")
		return
	main.refresh_snapshot()
	if not await _until(func() -> bool: return room.is_visible_in_tree() and annex.is_visible_in_tree() and main.last_snapshot.get("builtRoomIds", []).has(ROOM)):
		_fail("Confirmed build did not reach active bunker")
		return
	var upper_end := upper.to_global(Vector3(upper.size.x * 0.5, upper.size.y * 0.5, 0.0))
	var annex_start := annex.to_global(Vector3(-annex.size.x * 0.5, annex.size.y * 0.5, 0.0))
	if upper_end.distance_to(annex_start) > 0.001:
		_fail("Upper gallery and annex do not meet")
		return
	if not await _command(main, "restore-checkpoint", {"name": "classroom-before"}):
		_fail("Host restore not confirmed")
		return
	if reply.get("stateHash") != before.get("stateHash") or reply.get("sessionEpoch") == before.get("sessionEpoch") or reply.get("builtRoomIds", []).has(ROOM):
		_fail("Restore did not restore saved host state")
		return
	if not await _until(func() -> bool: return not room.is_visible_in_tree() and not annex.is_visible_in_tree()):
		_fail("Restored unbuilt room or annex still visible")
		return
	print("PASS real host classroom build/restore and active gallery connection: upper=%s annex=%s; test rewards=8" % [upper_end, annex_start])
	quit(0)
