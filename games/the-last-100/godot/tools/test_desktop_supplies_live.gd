extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 10000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(condition.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	var report := bunker.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func() -> bool: return source.connected and source.last_snapshot.get("supplies") is Dictionary):
		_fail("A compatible live supply host did not connect.")
		return
	if int(source.last_snapshot.get("tick", -1)) != 40 or source.last_snapshot.supplies.enabled:
		_fail("Expected fresh seed-975 host at tick 40 with shifts off.")
		return
	var before: Dictionary = source.last_snapshot.materials.duplicate(true)
	var work_button := report.get_node("WorkButton") as Button
	if not work_button.visible:
		_fail("Assign work must be visible.")
		return
	work_button.pressed.emit()
	var work := report.get_node("WorkDialog") as ConfirmationDialog
	var open := work.get_node("Fields/DailySuppliesButton") as Button
	if not open.visible or open.disabled:
		_fail("Daily supplies must be offered inside Assign work.")
		return
	open.pressed.emit()
	var dialog := report.get_node("SuppliesDialog")
	if not await _until(func() -> bool: return not dialog._refreshing):
		_fail("Supply dialog did not receive its snapshot.")
		return
	if not dialog.get_node("Fields/Scroll/Body/Overview").text.contains("Food 16") or not dialog.get_node("Fields/Scroll/Body/Overview").text.contains("Power 72"):
		_fail("The visible dialog did not display current host stocks.")
		return
	var toggle := dialog.get_node("Fields/Toggle") as Button
	if toggle.disabled:
		_fail("Enabling shifts is unavailable.")
		return
	toggle.pressed.emit()
	if not await _until(func() -> bool: return not dialog._pending and dialog.status.text.contains("enabled")):
		_fail("The host did not confirm enabling daily shifts.")
		return
	if not await _until(func() -> bool: return source.last_snapshot.get("supplies", {}).get("enabled", false)):
		_fail("The bunker source did not refresh after confirmation.")
		return
	for frame in range(5):
		await process_frame
	var water: Button = dialog.get_node("Fields/Scroll/Body/WaterUpgrade")
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	if not dialog.overview.text.contains("Daily shifts: ON") or not water.text.contains("8 metal") or not water.text.contains("4 building material") or water.get_theme_font_size("font_size") * scale < 13.0 or water.size.y * scale < 48.0:
		_fail("Confirmed shift or readable water upgrade cost missing at 800x450.")
		return
	print("PASS: confirmed shifts ON at 800x450, cost font=", water.get_theme_font_size("font_size") * scale, "px, action height=", water.size.y * scale, "px, cost=", water.text)
	dialog.hide()
	var hud := bunker.get_node("HUD")
	var shell: Node = hud._mounted_shell()
	var resume := Last100HudBinder.find_time_button(shell, "PauseButton")
	var advance := Last100HudBinder.find_time_button(shell, "SpeedButton")
	resume.pressed.emit()
	if not await _until(func() -> bool: return not source.paused):
		_fail("The visible Resume control did not resume the host.")
		return
	for expected in range(41,49):
		advance.pressed.emit()
		if not await _until(func() -> bool: return int(source.last_snapshot.get("tick", -1)) == expected):
			_fail("The visible Advance control did not reach tick %d." % expected)
			return
	var snap: Dictionary = source.last_snapshot
	var detail: Dictionary = snap.get("command", {}).get("detail", {})
	var shifts: Array = detail.get("supplyShifts", [])
	if shifts.size() != 2 or shifts[0].resource != "water" or shifts[1].resource != "food" or int(shifts[0].produced) != 12 or int(shifts[1].produced) != 12 or int(shifts[0].powerSpent) != 2 or int(shifts[1].powerSpent) != 2:
		_fail("Tick 48 did not report both confirmed supply shifts.")
		return
	if not dialog.last_day.text.contains("Water +12") or not dialog.last_day.text.contains("Food +12"):
		_fail("Daily supplies must show the actual confirmed advance outcome.")
		return
	print("PASS: visible Assign work → Daily supplies → enable → Resume → 8 Advances; tick 48 shifts=", shifts, " stocks before=", before, " after=", snap.materials)
	advance.pressed.emit()
	if not await _until(func() -> bool: return int(source.last_snapshot.get("tick", -1)) == 49):
		_fail("Next normal advance did not complete.")
		return
	work_button.pressed.emit()
	open.pressed.emit()
	if not await _until(func() -> bool: return dialog.visible and not dialog._refreshing):
		_fail("Could not reopen daily supplies.")
		return
	if not dialog.overview.text.begins_with("STOCKS") or not dialog.overview.text.contains("NEXT DAY") or not dialog.last_day.text.begins_with("LAST DAY · confirmed") or not dialog.last_day.text.contains("Water +12") or not dialog.last_day.text.contains("Food +12"):
		_fail("Stocks, forecast and confirmed day receipt must remain distinct after reopen: %s | %s" % [dialog.overview.text, dialog.last_day.text])
		return
	for frame in range(3):
		await process_frame
	var scroll: ScrollContainer = dialog.get_node("Fields/Scroll")
	var clip := scroll.get_global_rect().intersection(Rect2(Vector2.ZERO, root.get_visible_rect().size))
	if not clip.encloses(dialog.overview.get_global_rect()) or not clip.encloses(dialog.last_day.get_global_rect()):
		_fail("Stocks, forecast or day receipt clipped at 800×450: overview %s receipt %s clip %s" % [dialog.overview.get_global_rect(), dialog.last_day.get_global_rect(), clip])
		return
	if dialog.last_day.get_index() > dialog.stations_label.get_index():
		_fail("Confirmed day receipt must precede station details.")
		return
	print("PASS reopened at tick 49: ", dialog.overview.text, " | ", dialog.last_day.text)

	bunker.queue_free()
	await process_frame
	quit(0)

