extends SceneTree

const DIALOG := preload("res://scenes/desktop_generator.tscn")
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if OS.get_cmdline_user_args().has("--integrated"):
		await _integrated()
		return
	var source := Last100HostSidecarClient.new()
	source.fetch_snapshot_on_ready = false
	root.add_child(source)
	source.connected = true
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var confirmations := {"count": 0}
	dialog.action_confirmed.connect(func() -> void: confirmations["count"] += 1)
	var open := fields.get_node("GeneratorButton") as Button
	source.snapshot_received.emit({"tick": 10, "generator": {"installed": true}})
	if not open.visible or open.disabled:
		_fail("The generator must be offered by a compatible connected host.")
		return
	open.pressed.emit()
	var client: Last100HostSidecarClient = dialog.get("_client")
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Initial generator snapshot did not arrive.")
		return
	var run := dialog.get_node("Fields/Run") as Button
	var repair := dialog.get_node("Fields/Repair") as Button
	if run.disabled or repair.disabled:
		_fail("The reported damaged running generator needs both actions.")
		return
	run.pressed.emit()
	run.pressed.emit()
	if not run.disabled or not repair.disabled:
		_fail("Pending actions must block duplicate input.")
		return
	if not await _until(func() -> bool: return dialog.get("_pending") == ""):
		_fail("Run response did not settle.")
		return
	if not dialog.get_node("Fields/Status").text.contains("ran") or dialog.get("_tick") != 11:
		_fail("A confirmed run must show feedback and the new tick.")
		return
	repair.pressed.emit()
	if not await _until(func() -> bool: return dialog.get("_pending") == ""):
		_fail("Repair response did not settle.")
		return
	if not dialog.get_node("Fields/Status").text.contains("unconfirmed") or not run.disabled or not repair.disabled:
		_fail("An ambiguous response must disable actions and say unconfirmed.")
		return
	if confirmations["count"] != 1:
		_fail("Only a confirmed response may trigger a bunker refresh.")
		return
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS: generator offer, run and ambiguous repair response.")
	quit()


func _integrated() -> void:
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	var report := bunker.get_node("HostReportStub")
	var source := report.get_node("HostSidecarClient") as Last100HostSidecarClient
	if not await _until(func() -> bool: return source.connected):
		_fail("The real bunker did not connect.")
		return
	var hud := bunker.get_node("HUD")
	var chip := hud.find_child("Power", true, false).find_child("Value", true, false) as Label
	var before := chip.text
	report.get_node("WorkButton").pressed.emit()
	var work := report.get_node("WorkDialog")
	work.get_node("Fields/GeneratorButton").pressed.emit()
	var dialog := report.get_node("GeneratorDialog")
	if not await _until(func() -> bool: return not dialog.get("_refreshing")):
		_fail("Generator snapshot missing.")
		return
	(dialog.get_node("Fields/Run") as Button).pressed.emit()
	if not await _until(func() -> bool: return dialog.get("_pending") == ""):
		_fail("Generator request did not settle.")
		return
	var expected := int(dialog.get("_client").last_snapshot["hud"]["chips"]["hud.chip.power"])
	dialog.hide()
	if not await _until(func() -> bool: return chip.text.is_valid_float() and int(float(chip.text)) == expected and chip.text != before):
		_fail("The visible power chip did not reach the confirmed host value.")
		return
	print("PASS: bunker power label %s → %s after confirmed generator run." % [before, chip.text])
	bunker.queue_free()
	await process_frame
	quit()

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 6500
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return condition.call()

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
