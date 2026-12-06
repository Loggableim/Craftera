extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _until(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _run() -> void:
	root.gui_embed_subwindows = true
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _until(func(): return source.connected and source.last_snapshot.get("benchmark", {}).get("status") == "failed"):
		push_error("Real failed worker not available through HTTP")
		quit(1)
		return
	var bunker: String = source.last_snapshot.bunkerId
	var frozen: String = source.last_snapshot.benchmark.checkpointHash
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_benchmark.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._open_button.pressed.emit()
	if not await _until(func(): return dialog.visible and not dialog._ranking_waiting and dialog._benchmark_state == "failed"):
		push_error("Failed benchmark was not shown in the dialog")
		quit(1)
		return
	if dialog.submit.disabled or not dialog.submit.text.to_lower().contains("retry"):
		push_error("Missing explicit retry for the real failed frozen job")
		quit(1)
		return
	var receipt := {"seen": false, "hash": "", "id": "", "state": ""}
	dialog._client.snapshot_received.connect(func(snapshot):
		if snapshot.get("command", {}).get("type") == "submit-benchmark":
			receipt.seen = true
			receipt.hash = str(snapshot.get("benchmark", {}).get("checkpointHash", ""))
			receipt.id = str(snapshot.get("bunkerId", ""))
			receipt.state = str(snapshot.get("benchmark", {}).get("status", ""))
	)
	dialog.submit.pressed.emit()
	if not dialog.submit.disabled:
		push_error("Retry must wait for host confirmation")
		quit(1)
		return
	if not await _until(func(): return receipt.seen):
		push_error("Retry did not receive a host response")
		quit(1)
		return
	if receipt.hash != frozen or receipt.id != bunker or receipt.state != "pending":
		push_error("Retry changed frozen job or was not confirmed pending")
		quit(1)
		return
	print("PASS real failed worker -> explicit retry -> confirmed pending; frozen=", frozen, " bunker=", bunker)
	quit(0)
