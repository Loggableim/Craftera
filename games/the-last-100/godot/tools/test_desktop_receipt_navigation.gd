extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _until(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _bunker() -> Node:
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("bunker_cutaway.tscn")):
		return null
	var report: Node = current_scene.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func(): return source.connected and source.last_snapshot.get("supplies", {}).get("lastDay") is Dictionary):
		return null
	return report

func _open_supplies(report: Node, expected: Dictionary) -> bool:
	(report.get_node("WorkButton") as Button).pressed.emit()
	var open := report.get_node("WorkDialog/Fields/DailySuppliesButton") as Button
	if open.disabled or not open.is_visible_in_tree():
		return false
	open.pressed.emit()
	var dialog = report.get_node("SuppliesDialog")
	if not await _until(func(): return dialog.visible and not dialog._refreshing):
		return false
	if dialog._client.last_snapshot.get("supplies", {}).get("lastDay") != expected or not dialog.last_day.text.contains("LAST DAY · confirmed") or not dialog.last_day.text.contains("no supply production"):
		return false
	dialog.get_ok_button().pressed.emit()
	return await _until(func(): return not dialog.visible)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.size = Vector2i(800, 450)
	if change_scene_to_file("res://scenes/bunker_cutaway.tscn") != OK:
		_fail("Bunker scene could not load")
		return
	await scene_changed
	var report: Node = await _bunker()
	if report == null:
		_fail("Long-term host unavailable")
		return
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	var baseline: Dictionary = source.last_snapshot.duplicate(true)
	var receipt: Dictionary = baseline.supplies.lastDay.duplicate(true)
	if int(baseline.tick) != 144 or int(receipt.tick) != 144 or not receipt.shifts.is_empty() or baseline.get("trade", {}).get("active") != true or baseline.get("pendingEvent") != null:
		_fail("Expected saved long-term trade-active fixture with no active incident")
		return
	if not await _open_supplies(report, receipt):
		_fail("Initial saved receipt not visible")
		return
	(report.get_node("WorkButton") as Button).pressed.emit()
	var trade_button := report.get_node("WorkDialog/Fields/TradeButton") as Button
	if trade_button.disabled or not trade_button.is_visible_in_tree():
		_fail("Trade action unavailable")
		return
	trade_button.pressed.emit()
	var trade = report.get_node("TradeDialog")
	if not await _until(func(): return trade.visible and not trade._refreshing and trade._trade.get("active") == true):
		_fail("Real trade view did not open")
		return
	trade.get_ok_button().pressed.emit()
	if not await _until(func(): return not trade.visible) or not await _open_supplies(report, receipt):
		_fail("Receipt missing after trade view")
		return
	var scout := current_scene.find_child("ScavengeButton", true, false) as Button
	if scout == null or scout.disabled:
		_fail("Scout action unavailable")
		return
	scout.pressed.emit()
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("scavenge_sweep.tscn")):
		_fail("Scout scene did not open")
		return
	var sweep: Node = current_scene
	if not await _until(func(): return sweep.get_node("ScavengeSidecarClient").connected):
		_fail("Scout host did not connect")
		return
	(sweep.get("close_button") as Button).pressed.emit()
	report = await _bunker()
	if report == null or not await _open_supplies(report, receipt):
		_fail("Receipt missing after scout return")
		return
	var incident := current_scene.find_child("IncidentButton", true, false) as Button
	if incident == null or incident.disabled:
		_fail("Incident action unavailable")
		return
	incident.pressed.emit()
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("event_decision.tscn")):
		_fail("Incident scene did not open")
		return
	var event: Node = current_scene
	if not await _until(func(): return event.get("continue_button").visible and event.get("prompt_label").text.contains("no incident")):
		_fail("Expected honest no-active-incident state")
		return
	(event.get("continue_button") as Button).pressed.emit()
	report = await _bunker()
	if report == null or not await _open_supplies(report, receipt):
		_fail("Receipt missing after incident return")
		return
	source = report.get_node("HostSidecarClient")
	if source.last_snapshot.stateHash != baseline.stateHash or source.last_snapshot.materials != baseline.materials or source.last_snapshot.commandCount != baseline.commandCount:
		_fail("Navigation changed host state or stocks")
		return
	print("PASS saved day receipt survives trade, scout and no-active-incident navigation; no host mutation")
	quit(0)
