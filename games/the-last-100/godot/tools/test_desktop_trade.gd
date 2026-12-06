extends SceneTree
const DIALOG := preload("res://scenes/desktop_trade.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var source := Last100HostSidecarClient.new()
	source.fetch_snapshot_on_ready = false
	root.add_child(source)
	source.connected = true
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	source.snapshot_received.emit({"trade": {"active": true}})
	(fields.get_node("TradeButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Trade snapshot did not arrive."); return
	if not dialog.get_node("Fields/Scroll/Content/Balance").text.contains("Gold 60"):
		_fail("Gold balance missing."); return
	var offers := dialog.get_node("Fields/Scroll/Content/Offers")
	var buy := offers.get_child(0) as Button
	if not buy.text.contains("40 Gold") or buy.disabled:
		_fail("Purchase price or availability is wrong."); return
	buy.pressed.emit()
	buy.pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_busy")):
		_fail("First request did not settle."); return
	var pending: Dictionary = dialog.get("_pending")
	if pending.is_empty() or not dialog.get_node("Fields/Retry").visible:
		_fail("Unconfirmed request must be retained for retry."); return
	var tx := str(pending["transactionId"])
	dialog.queue_free()
	await process_frame
	dialog = DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	if dialog.get("_pending").get("transactionId") != tx:
		_fail("The unconfirmed transaction must survive reopening the scene."); return
	source.snapshot_received.emit({"trade": {"active": true}})
	(fields.get_node("TradeButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Reopened trade snapshot did not arrive."); return
	(dialog.get_node("Fields/Retry") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_busy")):
		_fail("Retry did not settle."); return
	if not dialog.get("_pending").is_empty() or not dialog.get_node("Fields/Status").text.contains("confirmed"):
		_fail("A matching confirmation must clear the request."); return
	print("PASS: gold, offer, unconfirmed request and same-ID retry %s." % tx)
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	quit()

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 6500
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return condition.call()

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
