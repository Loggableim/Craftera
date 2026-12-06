extends SceneTree
const DIALOG := preload("res://scenes/desktop_trade.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _until(func() -> bool: return source.connected):
		_fail("Sidecar not connected."); return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	(fields.get_node("TradeButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Trade snapshot not received."); return
	var offers := dialog.get_node("Fields/Scroll/Content/Offers")
	if offers.get_child_count() < 1:
		_fail("The live merchant did not provide offers."); return
	var buy := offers.get_child(0) as Button
	if buy.disabled or not buy.text.contains("40 Gold"):
		_fail("The live purchase offer is not available at its actual price."); return
	buy.pressed.emit()
	if not await _until(func() -> bool: return not dialog.get("_busy")):
		_fail("Trade did not settle."); return
	var balance: Label = dialog.get_node("Fields/Scroll/Content/Balance")
	if not balance.text.contains("Gold 20") or not balance.text.contains("Spare parts 4") or not dialog.get("_pending").is_empty():
		_fail("Confirmed trade did not update gold and materials."); return
	for i in range(4): await process_frame
	var last: Button = offers.get_child(offers.get_child_count()-1)
	var status: Label = dialog.get_node("Fields/Status")
	if not status.text.contains("Bought 4 spare parts for 40 Gold."):
		_fail("Confirmed trade must show the purchased quantity and price."); return
	var gap := status.get_global_rect().position.y - last.get_global_rect().end.y
	if gap < 0 or gap > 70:
		_fail("The confirmed live offer list must stay close to its feedback: %s" % gap); return
	print("PASS: live sidecar, 40-Gold purchase, 20 Gold and 4 spare parts.")
	quit(0)

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 7000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(condition.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
