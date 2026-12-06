extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())

func _run() -> void:
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge = scene.get_node("HostReportStub")
	var client: Last100HostSidecarClient = bridge.get_node("HostSidecarClient")
	if not await _until(func(): return client.connected and client.last_snapshot.get("manualCheckpoints") == true and not client._busy):
		_fail("Isolated persistent clock host unavailable.")
		return
	if int(client.last_snapshot.tick) > 47:
		_fail("Fixture must start no later than tick 47.")
		return
	if client.paused:
		client.post_command("resume")
		if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "resume"):
			_fail("Fixture resume failed.")
			return
	var remaining := 47 - int(client.last_snapshot.tick)
	if remaining > 0:
		client.post_command("advance", {"ticks":remaining})
		if not await _until(func(): return not client._busy and int(client.last_snapshot.tick) == 47):
			_fail("Normal advance to tick 47 failed.")
			return
	client.post_command("pause")
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "pause"):
		_fail("Fixture pause failed.")
		return
	var before: Dictionary = client.last_snapshot.duplicate(true)
	if int(before.materials.food) != 16 or int(before.materials.water) != 16 or not before.get("sessionEpoch") is String:
		_fail("Seed-11 fixture requires tick 47, food/water 16 and epoch.")
		return
	client.post_command("save-checkpoint", {"name":"clock-epoch-probe"})
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Clock checkpoint save failed.")
		return
	client.post_command("restore-checkpoint", {"name":"clock-epoch-probe"})
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Clock checkpoint restore failed.")
		return
	var restored: Dictionary = client.last_snapshot.duplicate(true)
	if restored.bunkerId != before.bunkerId or restored.stateHash != before.stateHash or restored.sessionEpoch == before.sessionEpoch:
		_fail("Restore must retain bunker/hash but rotate epoch.")
		return
	var verifier := Last100HostSidecarClient.new()
	verifier.fetch_snapshot_on_ready = false
	root.add_child(verifier)
	verifier.base_url = client.base_url
	var rejected := {"message":""}
	verifier.command_failed.connect(func(message): rejected.message = message)
	verifier.post_command("advance", {"ticks":1,"expectedSessionEpoch":before.sessionEpoch})
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Old epoch Advance was not rejected: " + rejected.message)
		return
	client.refresh_snapshot()
	if not await _until(func(): return not client._busy and not client.last_snapshot.has("command")):
		_fail("Could not inspect restored clock state.")
		return
	var checked: Dictionary = client.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials:
		_fail("Rejected old Advance changed restored host state.")
		return
	bridge._on_advance_pressed()
	if not await _until(func(): return not client._busy and int(client.last_snapshot.tick) == 48):
		_fail("Fresh paused +1 did not resume and advance exactly one tick.")
		return
	var after: Dictionary = client.last_snapshot
	if int(after.materials.food) != 8 or int(after.materials.water) != 8 or after.sessionEpoch != restored.sessionEpoch or after.commandCount != restored.commandCount + 2:
		_fail("Confirmed tick 48 must consume food/water 16→8 with one Resume and Advance.")
		return
	print("PASS real clock: restore, stale Advance rejected unchanged, paused UI +1 tick 47→48, food/water 16→8.")
	quit(0)
