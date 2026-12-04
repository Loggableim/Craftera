extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _wait(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.size = Vector2i(800, 450)
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var report: Node = bunker.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _wait(func(): return source.connected and source.last_snapshot.get("supplies", {}).get("lastDay") is Dictionary):
		push_error("Reopened host did not project persisted day")
		quit(1)
		return
	var receipt: Dictionary = source.last_snapshot.supplies.lastDay
	if int(receipt.get("tick", -1)) != 48 or int(source.last_snapshot.get("tick", -1)) != 49:
		push_error("Unexpected persisted receipt identity")
		quit(1)
		return
	(report.get_node("WorkButton") as Button).pressed.emit()
	var open := report.get_node("WorkDialog/Fields/DailySuppliesButton") as Button
	open.pressed.emit()
	var dialog = report.get_node("SuppliesDialog")
	if not await _wait(func(): return dialog.visible and not dialog._refreshing):
		push_error("Supplies did not reopen")
		quit(1)
		return
	if not dialog.last_day.text.contains("LAST DAY · confirmed") or not dialog.last_day.text.contains("Water +12") or not dialog.last_day.text.contains("Food +12"):
		push_error("Fresh dialog did not show persisted host receipt: " + dialog.last_day.text)
		quit(1)
		return
	print("PASS fresh Godot dialog shows persisted HTTP receipt tick 48 at tick 49")
	quit(0)
