extends SceneTree
const OUTBOX := "user://desktop_defense_outbox.json"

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
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty profile.")
		return
	var controller := Last100HostSidecarClient.new()
	root.add_child(controller)
	if not await _until(func(): return controller.connected and controller.last_snapshot.get("defense", {}).get("persistent") == true and not controller._busy):
		_fail("Persistent localhost defense host unavailable.")
		return
	var scene = load("res://scenes/raid_hold.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return scene._desktop_phase == "playing"):
		_fail("Initial defense wave did not start.")
		return
	controller.post_command("save-checkpoint", {"name":"receipt-before-finish"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Pre-finish checkpoint failed.")
		return
	var client: Last100HostSidecarClient = scene._sidecar
	client.snapshot_received.disconnect(scene._on_sidecar_snapshot)
	for action in ["place_turret","reinforce","hold_fire","place_turret","reinforce"]:
		scene._submit_choice(action)
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "finish-defense"):
		_fail("Real finish did not settle.")
		return
	var finished: Dictionary = client.last_snapshot.duplicate(true)
	if not FileAccess.file_exists(OUTBOX) or finished.defense.lastResult.get("inputHash", "") == "":
		_fail("Lost UI reply fixture needs persisted outbox and host fingerprint.")
		return
	client.snapshot_received.connect(scene._on_sidecar_snapshot)
	controller.post_command("save-checkpoint", {"name":"receipt-after-finish"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Post-finish checkpoint failed.")
		return
	for slot in ["receipt-before-finish", "receipt-after-finish"]:
		controller.post_command("restore-checkpoint", {"name":slot})
		if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
			_fail("Could not restore " + slot)
			return
		var restored: Dictionary = controller.last_snapshot.duplicate(true)
		scene._on_sidecar_snapshot(restored)
		var check := scene.find_child("CheckDefenseReceipt", true, false) as Button
		if scene._desktop_phase != "error" or check == null or check.disabled or not check.visible:
			_fail("Old outbox must lock and offer receipt lookup.")
			return
		check.pressed.emit()
		if not await _until(func(): return not scene._receipt_checking_snapshot and not scene._receipt_busy):
			_fail("Receipt lookup did not finish.")
			return
		if scene._receipt_hash != finished.defense.lastResult.inputHash:
			_fail("Godot canonical input fingerprint differs from host.")
			return
		if slot == "receipt-before-finish":
			if scene._desktop_phase != "error" or not FileAccess.file_exists(OUTBOX) or not scene.reward_label.text.to_lower().contains("unconfirmed"):
				_fail("Missing finish receipt must retain the locked outbox.")
				return
		else:
			if scene._desktop_phase != "confirmed" or FileAccess.file_exists(OUTBOX):
				_fail("Exact finish receipt must confirm and clear outbox.")
				return
		controller.refresh_snapshot()
		if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
			_fail("Could not inspect post-GET state.")
			return
		var checked: Dictionary = controller.last_snapshot
		if checked.stateHash != restored.stateHash or checked.tick != restored.tick or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.defense != restored.defense:
			_fail("Receipt GET must not retry or mutate defense.")
			return
	print("PASS real defense receipt: lost reply, restore before/after finish, equal fingerprint, read-only GET.")
	quit(0)
