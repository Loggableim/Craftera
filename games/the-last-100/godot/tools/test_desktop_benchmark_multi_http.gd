extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.size = Vector2i(800, 450)
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	var deadline := Time.get_ticks_msec() + 15000
	while (not source.connected or not source.last_snapshot.get("benchmark") is Dictionary) and Time.get_ticks_msec() < deadline:
		await process_frame
	if not source.connected:
		push_error("Synthetic fixture host unavailable")
		quit(1)
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_benchmark.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var replies := {"ranking": 0}
	dialog._client.snapshot_received.connect(func(snapshot):
		if snapshot.get("command", {}).get("type") == "benchmark-ranking":
			replies.ranking += 1
	)
	dialog._open_button.pressed.emit()
	while (not dialog.visible or replies.ranking == 0 or dialog._ranking_waiting) and Time.get_ticks_msec() < deadline:
		await process_frame
	var own: String = source.last_snapshot.bunkerId
	var first := "Rank 1 · Bunker %s · 96 ticks%s" % [dialog._short_id(own), " · YOUR BUNKER"]
	var second := "Rank 1 · Bunker fixture-b · 96 ticks"
	if own > "fixture-b":
		var swap := first
		first = second
		second = swap
	var expected := PackedStringArray(["Local ranking · last100-survival-v2", first, second, "Rank 3 · Bunker fixture-c · 48 ticks"])
	if not dialog.visible or replies.ranking == 0 or dialog.ranking.text.split("\n") != expected or dialog.ranking.text.contains("fixture-old"):
		push_error("HTTP fixture ranking order/version mismatch: " + dialog.ranking.text)
		quit(1)
		return
	print("PASS synthetic fixtures: HTTP -> Godot, 96/96/48, ranks 1/1/3, older version omitted")
	quit(0)
