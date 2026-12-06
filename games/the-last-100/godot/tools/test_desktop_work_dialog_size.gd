extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size = Vector2i(1280, 720)
	root.gui_embed_subwindows = true
	root.mode = Window.MODE_WINDOWED
	var bunker := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	root.add_child(bunker)
	var bridge := bunker.get_node("HostReportStub")
	var client: Variant = bridge.get("_sidecar")
	client.set_process(false)
	client.connected = true
	client.last_snapshot = {"bunkerId":"test", "sessionEpoch":"test", "work":{"residents":[{"id":"e1", "archetype":"generalist", "jobId":null}], "jobs":[{"id":"job.generator", "name":"Operate generator"}]}}
	for extent in [Vector2i(960, 540), Vector2i(1280, 720)]:
		root.size = extent
		for i in range(3): await process_frame
		var dialog: ConfirmationDialog = bridge.get("work_dialog")
		var status: Label = bridge.get("work_status")
		status.size.x = 1.0
		dialog.size = Vector2i(200, 100)
		bridge.call("_open_work_dialog")
		for i in range(5): await process_frame
		var viewport_bounds := Rect2(Vector2.ZERO, root.get_visible_rect().size)
		var window_bounds := Rect2(Vector2(dialog.position), Vector2(dialog.size))
		print("CHECK extent=", extent, " viewport=", viewport_bounds, " dialog=", window_bounds, " min=", dialog.get_contents_minimum_size())
		_check(dialog.visible, "Work dialog should open")
		_check(viewport_bounds.encloses(window_bounds), "Work dialog must fit viewport at %s: %s" % [extent, window_bounds])
		for button in [dialog.get_ok_button(), dialog.get_cancel_button()]:
			var button_rect: Rect2 = button.get_global_rect()
			button_rect.position += Vector2(dialog.position)
			_check(button.is_visible_in_tree() and viewport_bounds.encloses(button_rect), "%s must be fully visible at %s: %s" % [button.text, extent, button_rect])
		for name in ["Resident", "Job", "Status"]:
			var control := dialog.get_node("Fields/" + name) as Control
			var control_rect := control.get_global_rect()
			control_rect.position += Vector2(dialog.position)
			_check(control.is_visible_in_tree() and viewport_bounds.encloses(control_rect), "%s must be visible at %s" % [name, extent])
		dialog.hide()
		await process_frame
	if failures.is_empty(): print("PASS desktop work dialog fits at 960x540 and 1280x720")
	quit(0 if failures.is_empty() else 1)
