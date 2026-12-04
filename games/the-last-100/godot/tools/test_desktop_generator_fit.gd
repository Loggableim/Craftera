extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _until(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 12000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _run() -> void:
	root.gui_embed_subwindows = true
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	root.mode = Window.MODE_WINDOWED
	var report = bunker.get_node("HostReportStub")
	var source = report.get_node("HostSidecarClient")
	source.refresh_snapshot()
	if not await _until(func(): return source.connected and source.last_snapshot.get("generator") is Dictionary):
		_fail("Live generator host unavailable")
		return
	for viewport_size in [Vector2i(1100, 600), Vector2i(1600, 900)]:
		root.size = viewport_size
		for i in range(4):
			await process_frame
		(report.get_node("WorkButton") as Button).pressed.emit()
		await process_frame
		(report.get_node("WorkDialog/Fields/GeneratorButton") as Button).pressed.emit()
		var dialog = report.get_node("GeneratorDialog")
		if not await _until(func(): return dialog.visible and not dialog._refreshing):
			_fail("Generator dialog failed to open")
			return
		for i in range(6):
			await process_frame
		var viewport := Rect2i(Vector2i.ZERO, Vector2i(root.get_visible_rect().size))
		var popup := Rect2i(dialog.position, dialog.size)
		if not viewport.encloses(popup):
			_fail("Dialog outside viewport %s: %s vs %s" % [viewport_size, popup, viewport])
			return
		if not dialog.details_label.text.contains("spare parts") or not dialog.repair_button.disabled:
			_fail("Repair cost must be readable independently of disabled button")
			return
		var content := Rect2(Vector2.ZERO, Vector2(dialog.size))
		for button in [dialog.run_button, dialog.repair_button, dialog.get_ok_button()]:
			if not button.is_visible_in_tree() or not content.encloses(button.get_global_rect()):
				_fail("Action outside dialog: %s rect=%s dialog=%s" % [button.name, button.get_global_rect(), content])
				return
		print("PASS generator fit physical=", viewport_size, " logical=", viewport.size, " dialog=", popup, " cost=", dialog.details_label.text)
		if DisplayServer.get_name() != "headless":
			await RenderingServer.frame_post_draw
			root.get_texture().get_image().save_png(OS.get_environment("TEMP") + "/craftera-generator-fit-%dx%d.png" % [viewport_size.x, viewport_size.y])
		var original_text: String = dialog.details_label.text
		dialog.details_label.text = (original_text + "\n").repeat(30)
		for i in range(4):
			await process_frame
		var scroll: ScrollContainer = dialog.get_node("Fields/Scroll")
		var bar := scroll.get_v_scroll_bar()
		if bar.max_value <= bar.page:
			_fail("Long generator details must be scrollable")
			return
		scroll.scroll_vertical = int(bar.max_value)
		await process_frame
		if scroll.scroll_vertical <= 0 or not content.encloses(dialog.get_ok_button().get_global_rect()):
			_fail("Scrolling must not hide the close action")
			return
		dialog.details_label.text = original_text
		dialog.hide()
	bunker.queue_free()
	await process_frame
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
