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

func _open_dialog(source: Last100HostSidecarClient, work: ConfirmationDialog):
	var dialog = load("res://scenes/desktop_trade.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._open()
	return dialog

func _run() -> void:
	root.gui_embed_subwindows = true
	var outbox := "user://rival_trade_pending.json"
	if FileAccess.file_exists(outbox):
		_fail("Use an isolated Godot profile without a trade outbox.")
		return
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _until(func(): return source.connected and source.last_snapshot.get("trade", {}).get("active") == true and not source._busy):
		_fail("Prepared isolated trade sidecar unavailable.")
		return
	var before: Dictionary = source.last_snapshot.duplicate(true)
	if before.trade.offers.is_empty() or not before.get("sessionEpoch") is String:
		_fail("Trade fixture needs an affordable offer and session epoch.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = source.base_url
	controller.post_command("save-checkpoint", {"name":"receipt-before"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Could not save pre-purchase state.")
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = _open_dialog(source, work)
	if not await _until(func(): return not dialog._refreshing and dialog._trade.get("active") == true):
		_fail("Trade panel did not load.")
		return
	# Controlled lost response: retain real HTTP command, suppress only its UI
	# callback. The client and host still process the real response.
	dialog._client.snapshot_received.disconnect(dialog._on_snapshot)
	var offer_id: String = before.trade.offers[0].id
	dialog._choose(offer_id)
	var pending: Dictionary = dialog._pending.duplicate(true)
	if pending.is_empty() or not FileAccess.file_exists(outbox):
		_fail("UI did not persist its request before sending.")
		return
	if not await _until(func(): return not dialog._client._busy and dialog._client.last_snapshot.get("command", {}).get("type") == "trade-rival"):
		_fail("Real purchase did not commit.")
		return
	var purchased: Dictionary = dialog._client.last_snapshot.duplicate(true)
	if purchased.command.get("ok") != true or purchased.command.detail.transactionId != pending.transactionId:
		_fail("Committed purchase did not match persisted transaction.")
		return
	dialog._command_failed("Simulated lost UI response")
	if dialog._pending != pending or not FileAccess.file_exists(outbox):
		_fail("Lost UI response must retain the saved request.")
		return
	dialog.queue_free()
	await process_frame
	controller.post_command("save-checkpoint", {"name":"receipt-after"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Could not save purchased state.")
		return
	for slot in ["receipt-after", "receipt-before"]:
		if slot == "receipt-before":
			# Recreate byte-for-byte equivalent original outbox only for this
			# independent missing-receipt branch after the found branch cleared it.
			var file := FileAccess.open(outbox, FileAccess.WRITE)
			if file == null:
				_fail("Could not restore isolated outbox fixture.")
				return
			file.store_string(JSON.stringify(pending))
			file.close()
		controller.post_command("restore-checkpoint", {"name":slot})
		if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
			_fail("Could not restore " + slot)
			return
		var restored: Dictionary = controller.last_snapshot.duplicate(true)
		if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch:
			_fail("Restore must retain bunker ID and rotate epoch.")
			return
		source.refresh_snapshot()
		if not await _until(func(): return not source._busy and source.last_snapshot.get("sessionEpoch") == restored.sessionEpoch):
			_fail("Launcher did not load restored epoch.")
			return
		dialog = _open_dialog(source, work)
		if not await _until(func(): return not dialog._refreshing and dialog._receipt_button.visible and not dialog._receipt_button.disabled):
			_fail("Outbox receipt lookup was not offered: " + dialog.status_label.text)
			return
		dialog._receipt_button.pressed.emit()
		if not await _until(func(): return not dialog._receipt_busy):
			_fail("Receipt lookup did not finish.")
			return
		if slot == "receipt-after":
			if not dialog._pending.is_empty() or FileAccess.file_exists(outbox) or not dialog.status_label.text.to_lower().contains("confirmed"):
				_fail("Existing exact receipt must confirm and clear the outbox.")
				return
		else:
			if dialog._pending != pending or not FileAccess.file_exists(outbox) or not dialog.status_label.text.to_lower().contains("unconfirmed"):
				_fail("Missing current receipt must retain the historical request unconfirmed.")
				return
		controller.refresh_snapshot()
		if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
			_fail("Could not inspect state after receipt GET.")
			return
		var after: Dictionary = controller.last_snapshot
		if after.stateHash != restored.stateHash or after.tick != restored.tick or after.commandCount != restored.commandCount or after.materials != restored.materials:
			_fail("Receipt GET must not retry the POST or mutate state.")
			return
		dialog.queue_free()
		await process_frame
	if FileAccess.file_exists(outbox):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(outbox))
	print("PASS real trade UI lost response, checkpoint restore, GET receipt found/missing, no POST retry or mutation.")
	quit(0)
