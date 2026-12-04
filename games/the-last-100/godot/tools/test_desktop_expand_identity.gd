extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func refresh_snapshot() -> void:
		pass
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type, "payload":payload.duplicate(true)})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if OS.get_environment("LAST100_EXPAND_LIVE") == "1":
		await _run_live()
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var scene = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(scene)
	var original: Node = scene.get_node("ExpandSidecarClient")
	scene.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	scene.add_child(client)
	scene._sidecar = client
	var first := {"bunkerId":"bunker-a", "live":true, "materials":{"wood":8,"construction-material":16}, "builtRoomIds":[], "classroomBuild":{"roomId":"room.classroom","name":"Classroom","materials":{"wood":8,"construction-material":6}}}
	scene._on_sidecar_snapshot(first)
	scene._on_build_pressed("room.classroom")
	if client.sent.size() != 1 or client.sent[0].get("type") != "expand-spend" or client.sent[0].get("payload", {}).get("expectedBunkerId") != "bunker-a":
		_fail("Desktop build must include the displayed bunker identity.")
		return
	var other := first.duplicate(true)
	other.bunkerId = "bunker-b"
	other.builtRoomIds = ["room.classroom"]
	other.command = {"type":"expand-spend","ok":true,"detail":{"roomId":"room.classroom","appliedToKernel":true}}
	scene._on_sidecar_snapshot(other)
	if not scene.status_label.text.to_lower().contains("bunker changed") or scene._last_applied_to_kernel or scene.continue_button.disabled:
		_fail("Foreign response must not confirm a build and must allow return.")
		return
	var count: int = client.sent.size()
	scene._on_build_pressed("room.storage")
	if client.sent.size() != count:
		_fail("A changed bunker must not accept another build in this panel.")
		return
	scene.queue_free()
	await process_frame
	var legacy_scene = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(legacy_scene)
	var old_client: Node = legacy_scene.get_node("ExpandSidecarClient")
	legacy_scene.remove_child(old_client)
	old_client.queue_free()
	var legacy_client := MockSidecar.new()
	legacy_scene.add_child(legacy_client)
	legacy_scene._sidecar = legacy_client
	var legacy := first.duplicate(true)
	legacy.erase("bunkerId")
	legacy_scene._on_sidecar_snapshot(legacy)
	legacy_scene._on_build_pressed("room.classroom")
	if legacy_client.sent.size() != 1 or (legacy_client.sent[0].payload.has("expectedBunkerId") or legacy_client.sent[0].payload.has("expectedSessionEpoch")):
		_fail("A legacy host without bunker identity must retain the existing request contract.")
		return
	var confirmed := legacy.duplicate(true)
	confirmed.builtRoomIds = ["room.classroom"]
	confirmed.command = {"type":"expand-spend","ok":true,"detail":{"roomId":"room.classroom","appliedToKernel":true}}
	legacy_scene._on_sidecar_snapshot(confirmed)
	if not legacy_scene._last_applied_to_kernel or not legacy_scene.status_label.text.contains("Built Classroom"):
		_fail("A matching legacy response must still confirm a real build.")
		return
	legacy_scene.queue_free()
	await process_frame
	var epoch_scene = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(epoch_scene)
	var epoch_original: Node = epoch_scene.get_node("ExpandSidecarClient")
	epoch_scene.remove_child(epoch_original)
	epoch_original.queue_free()
	var epoch_client := MockSidecar.new()
	epoch_scene.add_child(epoch_client)
	epoch_scene._sidecar = epoch_client
	var epoch_a := first.duplicate(true)
	epoch_a.sessionEpoch = "epoch-a"
	epoch_scene._on_sidecar_snapshot(epoch_a)
	epoch_scene._on_build_pressed("room.classroom")
	if epoch_client.sent.size() != 1 or epoch_client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
		_fail("Build must carry the epoch of the displayed snapshot.")
		return
	var epoch_b := epoch_a.duplicate(true)
	epoch_b.sessionEpoch = "epoch-b"
	epoch_scene._on_sidecar_snapshot(epoch_b)
	var late := epoch_a.duplicate(true)
	late.builtRoomIds = ["room.classroom"]
	late.command = {"type":"expand-spend","ok":true,"detail":{"roomId":"room.classroom","appliedToKernel":true}}
	epoch_scene._on_sidecar_snapshot(late)
	if epoch_scene._last_applied_to_kernel or not epoch_scene.status_label.text.to_lower().contains("unconfirmed") or epoch_scene.continue_button.disabled:
		_fail("Same-bunker epoch change must leave pending construction unconfirmed and permit return.")
		return
	var sent_count := epoch_client.sent.size()
	epoch_scene._on_build_pressed("room.classroom")
	if epoch_client.sent.size() != sent_count:
		_fail("An outdated construction panel must stay locked.")
		return
	epoch_scene.queue_free()
	await process_frame
	var reopened = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(reopened)
	var reopened_original: Node = reopened.get_node("ExpandSidecarClient")
	reopened.remove_child(reopened_original)
	reopened_original.queue_free()
	var reopened_client := MockSidecar.new()
	reopened.add_child(reopened_client)
	reopened._sidecar = reopened_client
	reopened._on_sidecar_snapshot(epoch_b)
	reopened._on_build_pressed("room.classroom")
	if reopened_client.sent.size() != 1 or reopened_client.sent[0].payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("A deliberate new panel must use its current epoch.")
		return
	reopened._on_sidecar_command_failed("[session-epoch-mismatch] Session changed")
	sent_count = reopened_client.sent.size()
	reopened._on_build_pressed("room.classroom")
	if reopened_client.sent.size() != sent_count or not reopened.status_label.text.to_lower().contains("unconfirmed"):
		_fail("Host epoch rejection must keep the construction unconfirmed and locked.")
		return
	reopened.queue_free()
	await process_frame
	print("PASS desktop expansion epoch pending, restore, late reply, reopen, rejection and legacy.")
	print("PASS desktop build carries identity, rejects foreign confirmation and supports legacy hosts.")
	quit(0)


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _run_live() -> void:
	var scene = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(scene)
	var client: Last100HostSidecarClient = scene.get_node("ExpandSidecarClient")
	if not await _until(func(): return client.connected and client.last_snapshot.get("classroomBuild") is Dictionary and not scene._checking_host):
		_fail("Funded isolated classroom sidecar is unavailable.")
		return
	var before: Dictionary = client.last_snapshot.duplicate(true)
	if before.get("builtRoomIds", []).has("room.classroom") or before.get("materials", {}).get("wood", 0) < 8 or before.materials.get("construction-material", 0) < 6 or not before.get("sessionEpoch") is String:
		_fail("Fixture must have an unbuilt classroom, 8 wood, 6 construction materials and an epoch.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = client.base_url
	controller.post_command("save-checkpoint", {"name":"expand-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Construction checkpoint save failed.")
		return
	controller.post_command("restore-checkpoint", {"name":"expand-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Construction checkpoint restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch or restored.stateHash != before.stateHash:
		_fail("Restore must retain bunker and kernel hash but rotate session epoch.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	controller.post_command("expand-spend", {"roomId":"room.classroom", "expectedBunkerId":before.bunkerId, "expectedSessionEpoch":before.sessionEpoch})
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Old construction epoch was not rejected: " + rejected.message)
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect restored construction state.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.builtRoomIds != restored.builtRoomIds:
		_fail("Rejected construction changed host state or costs.")
		return
	client.refresh_snapshot()
	if not await _until(func(): return scene._host_identity_changed):
		_fail("Old panel did not lock after the real restore.")
		return
	scene.queue_free()
	await process_frame
	var reopened = load("res://scenes/expand_bay.tscn").instantiate()
	root.add_child(reopened)
	var fresh_client: Last100HostSidecarClient = reopened.get_node("ExpandSidecarClient")
	if not await _until(func(): return fresh_client.connected and not reopened._checking_host and fresh_client.last_snapshot.get("sessionEpoch") == restored.sessionEpoch):
		_fail("Reopened panel did not load the restored epoch.")
		return
	reopened._on_build_pressed("room.classroom")
	if not await _until(func(): return reopened._last_applied_to_kernel):
		_fail("Reopened classroom construction was not confirmed: " + reopened.status_label.text)
		return
	var built: Dictionary = fresh_client.last_snapshot
	if not built.builtRoomIds.has("room.classroom") or built.materials.wood != restored.materials.wood - 8 or built.materials["construction-material"] != restored.materials["construction-material"] - 6:
		_fail("Confirmed classroom or charged costs differ from host contract.")
		return
	print("PASS live expansion: same-bunker restore, stale rejection without mutation, deliberate classroom construction with 8 wood and 6 materials.")
	quit(0)
