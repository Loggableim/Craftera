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
	if FileAccess.file_exists("user://rival_trade_pending.json"):
		_fail("Use an isolated Godot profile without a trade outbox.")
		return
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _until(func(): return source.connected and source.last_snapshot.get("trade", {}).get("active") == true and not source._busy):
		_fail("Prepared isolated trade host unavailable.")
		return
	var before: Dictionary = source.last_snapshot.duplicate(true)
	if not before.get("sessionEpoch") is String or before.trade.offers.is_empty():
		_fail("Fixture needs an epoch and an affordable open offer.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = source.base_url
	controller.post_command("save-checkpoint", {"name":"trade-epoch-before"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Could not save pre-trade checkpoint.")
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_trade.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._open()
	if not await _until(func(): return not dialog._refreshing and dialog._trade.get("active") == true):
		_fail("Trade dialog failed to load.")
		return
	var offer_id: String = before.trade.offers[0].id
	dialog._choose(offer_id)
	var sent: Dictionary = dialog._pending.duplicate(true)
	if sent.get("expectedSessionEpoch") != before.sessionEpoch:
		_fail("UI did not persist the displayed epoch.")
		return
	if not await _until(func(): return not dialog._busy and dialog._pending.is_empty() and dialog.status_label.text.to_lower().contains("confirmed")):
		_fail("UI trade was not confirmed: " + dialog.status_label.text)
		return
	var bought: Dictionary = dialog._client.last_snapshot.duplicate(true)
	controller.post_command("save-checkpoint", {"name":"trade-epoch-after"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Could not save post-trade checkpoint.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	for slot in ["trade-epoch-after", "trade-epoch-before"]:
		controller.post_command("restore-checkpoint", {"name":slot})
		if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
			_fail("Could not restore " + slot)
			return
		var restored: Dictionary = controller.last_snapshot.duplicate(true)
		if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch:
			_fail("Restore must retain bunker ID and rotate epoch.")
			return
		rejected.message = ""
		controller.post_command("trade-rival", sent)
		if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
			_fail("Old epoch trade was not rejected: " + rejected.message)
			return
		controller.refresh_snapshot()
		if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
			_fail("Could not inspect restored trade state.")
			return
		var checked: Dictionary = controller.last_snapshot
		if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.trade != restored.trade:
			_fail("Rejected old trade changed the restored host state.")
			return
		if slot == "trade-epoch-after":
			# Diagnostic only: this explicit host retry proves that the restored
			# checkpoint contains this exact receipt; product UI must not retag.
			var receipt_probe := sent.duplicate(true)
			receipt_probe.expectedSessionEpoch = restored.sessionEpoch
			controller.post_command("trade-rival", receipt_probe)
			if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "trade-rival"):
				_fail("Could not verify the exact restored transaction receipt.")
				return
			var receipt: Dictionary = controller.last_snapshot
			if not receipt.feedback.contains("already confirmed") or receipt.stateHash != restored.stateHash or receipt.commandCount != restored.commandCount or receipt.materials != restored.materials:
				_fail("Restored trade receipt must deduplicate without mutation.")
				return
		else:
			if restored.stateHash != before.stateHash or restored.materials != before.materials or bought.stateHash == before.stateHash:
				_fail("Pre-trade restore must reproduce its original inventory and hash.")
				return
	print("PASS live trade: UI purchase; before/after restore rejects old epoch; post-trade receipt deduplicates; pre-trade state restored without mutation.")
	quit(0)
