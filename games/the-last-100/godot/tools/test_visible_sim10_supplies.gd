extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const CAPTURE_SIZE := Vector2i(800, 450)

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

func _capture(directory: String, name: String) -> bool:
	await process_frame
	await RenderingServer.frame_post_draw
	var image := root.get_texture().get_image()
	if image.get_size() != CAPTURE_SIZE:
		_fail("Expected a real %s render, got %s." % [CAPTURE_SIZE, image.get_size()])
		return false
	if image.save_png(directory.path_join(name)) != OK:
		_fail("Could not capture %s." % name)
		return false
	return true

func _hud_matches(shell: Node, snapshot: Dictionary) -> bool:
	for pair in [["Food", "food"], ["Water", "water"], ["Power", "power"]]:
		var label := Last100HudBinder._chip_label(shell, pair[0])
		if label == null or not label.is_visible_in_tree() or label.text != str(snapshot.hud.resources[pair[1]]):
			_fail("Bunker HUD does not show the confirmed %s stock." % pair[0])
			return false
	return true

func _run() -> void:
	var directory := OS.get_environment("LAST100_SIM10_CAPTURE")
	if directory.is_empty():
		_fail("No capture directory was configured.")
		return
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	if change_scene_to_packed(BUNKER) != OK:
		_fail("The bunker scene could not be opened.")
		return
	await scene_changed
	# Scene startup requests fullscreen. Set the native size after that startup.
	root.mode = Window.MODE_WINDOWED
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(CAPTURE_SIZE)
	var bunker := current_scene
	var report := bunker.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	source.sidecar_unavailable.connect(func(message: String): print("Supply host: ", message))
	source.refresh_snapshot()
	if not await _until(func() -> bool: return source.connected and source.last_snapshot.get("supplies") is Dictionary):
		_fail("A compatible live supply host did not connect.")
		return
	if int(source.last_snapshot.get("tick", -1)) != 144 or source.last_snapshot.supplies.enabled:
		_fail("Expected separate baseline checkpoint at tick 144 with shifts off.")
		return
	var identity := str(source.last_snapshot.get("bunkerId", ""))
	var epoch := str(source.last_snapshot.get("sessionEpoch", ""))
	if identity.is_empty() or epoch.is_empty():
		_fail("Missing host identity or epoch.")
		return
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
	dialog.hide()
	var hud := bunker.get_node("HUD")
	var shell: Node = hud._mounted_shell()
	var resume := Last100HudBinder.find_time_button(shell, "PauseButton")
	var advance := Last100HudBinder.find_time_button(shell, "SpeedButton")
	if source.paused:
		resume.pressed.emit()
	if not await _until(func() -> bool: return not source.paused):
		_fail("The visible Resume control did not resume the host.")
		return
	var before: Dictionary = {}
	for expected in range(145,169):
		before = source.last_snapshot.duplicate(true)
		if expected == 168:
			if not _hud_matches(shell, before) or not await _capture(directory, "supplies-before-pending.png"):
				return
		advance.pressed.emit()
		if not await _until(func() -> bool: return int(source.last_snapshot.get("tick", -1)) == expected):
			_fail("The visible Advance control did not reach tick %d." % expected)
			return
	var snap: Dictionary = source.last_snapshot
	var detail: Dictionary = snap.get("command", {}).get("detail", {})
	var shifts: Array = detail.get("supplyShifts", [])
	if str(snap.get("bunkerId", "")) != identity or str(snap.get("sessionEpoch", "")) != epoch or str(before.get("sessionEpoch", "")) != epoch or snap.get("command", {}).get("type") != "advance" or snap.get("command", {}).get("ok") != true or int(detail.get("daysApplied", 0)) != 1:
		_fail("Day advance was not confirmed in the original host session.")
		return
	if shifts.size() != 2 or shifts[0].resource != "water" or shifts[1].resource != "food" or int(shifts[0].produced) != 12 or int(shifts[1].produced) != 12 or int(shifts[0].powerSpent) != 2 or int(shifts[1].powerSpent) != 2:
		_fail("Tick 168 did not report both confirmed supply shifts.")
		return
	if not dialog.last_day.text.contains("Water +12") or not dialog.last_day.text.contains("Food +12"):
		_fail("Daily supplies must show the actual confirmed advance outcome.")
		return
	if not _hud_matches(shell, snap) or not await _capture(directory, "supplies-after-pending.png"):
		return
	work_button.pressed.emit()
	open.pressed.emit()
	if not await _until(func() -> bool: return not dialog._refreshing and dialog.visible):
		_fail("Could not reopen the confirmed daily outcome.")
		return
	var scroll: ScrollContainer = dialog.get_node("Fields/Scroll")
	scroll.ensure_control_visible(dialog.last_day)
	if not await _capture(directory, "supplies-day-pending.png"):
		return
	var marker := FileAccess.open(directory.path_join("supplies-pending.json"), FileAccess.WRITE)
	if marker == null:
		_fail("Could not write supplies evidence.")
		return
	marker.store_string(JSON.stringify({"before": before, "after": snap, "screenshot": "supplies-day-pending.png"}))
	marker.close()
	print("PASS: separate visible supplies branch, tick 167 to 168; before=", before.get("hud"), " after=", snap.get("hud"), " shifts=", shifts)
	bunker.queue_free()
	await process_frame
	quit(0)

