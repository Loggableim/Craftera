extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")


func _initialize() -> void:
	call_deferred("_run")


func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(condition.call())


func _run() -> void:
	root.gui_embed_subwindows = true
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	var report := bunker.get_node("HostReportStub")
	var client := report.get_node("HostSidecarClient") as Last100HostSidecarClient
	client.sidecar_unavailable.connect(func(message: String) -> void: print(message))
	client.refresh_snapshot()
	if not await _until(func() -> bool: return client.connected and client.last_snapshot.get("supplies", {}).get("salvage", {}).get("built", false)):
		_fail("Expected a real host with a paid storage bay.")
		return
	var work := report.get_node("WorkDialog") as ConfirmationDialog
	var work_button := report.get_node("WorkButton") as Button
	work_button.pressed.emit()
	if not _select(work.get_node("Fields/Resident"), "e5") or not _select(work.get_node("Fields/Job"), "job.store-goods"):
		_fail("The storage job must be selectable from Assign work.")
		return
	work.get_ok_button().pressed.emit()
	if not await _until(func() -> bool: return int(client.last_snapshot.get("supplies", {}).get("salvage", {}).get("workers", 0)) == 1):
		_fail("The host must confirm a living salvage worker.")
		return
	var before := client.last_snapshot.materials.duplicate(true) as Dictionary
	var shell: Node = bunker.get_node("HUD")._mounted_shell()
	var advance := Last100HudBinder.find_time_button(shell, "SpeedButton")
	for expected in range(41, 49):
		advance.pressed.emit()
		if not await _until(func() -> bool: return int(client.last_snapshot.get("tick", -1)) == expected):
			_fail("The day must advance through the bunker control.")
			return
	var after := client.last_snapshot.materials as Dictionary
	if int(after.get("metal", 0)) != int(before.get("metal", 0)) + 2 or int(after["construction-material"]) != int(before["construction-material"]) + 1:
		_fail("The storage job must credit the displayed resources.")
		return
	work_button.pressed.emit()
	(work.get_node("Fields/DailySuppliesButton") as Button).pressed.emit()
	var dialog := report.get_node("SuppliesDialog")
	if not await _until(func() -> bool: return dialog.stations_label.text.contains("Last salvage · Day 2: +2 metal, +1 construction material, −1 power.")):
		_fail("The actual salvage receipt must be readable in Daily supplies.")
		return
	print("PASS real host work assignment, day change, paid salvage and visible receipt")
	var capture := OS.get_environment("LAST100_SALVAGE_CAPTURE")
	if not capture.is_empty():
		await RenderingServer.frame_post_draw
		root.get_texture().get_image().save_png(capture)
	bunker.queue_free()
	await process_frame
	quit(0)


func _select(options: OptionButton, id: String) -> bool:
	for index in options.item_count:
		if str(options.get_item_metadata(index)) == id:
			options.select(index)
			return true
	return false


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
