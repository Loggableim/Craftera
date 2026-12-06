extends SceneTree

# Requires a disposable live sidecar fixture at tick 40, power 0, fuel 1.
const DIALOG := preload("res://scenes/desktop_supplies.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _until(check: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 12000
	while not check.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(check.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	var source := Last100HostSidecarClient.new()
	source.fetch_snapshot_on_ready = false
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	source.refresh_snapshot()
	if not await _until(func() -> bool: return source.connected and source.last_snapshot.get("supplies", {}).get("powerDispatch", {}).get("ready") == true):
		_fail("Live sidecar fixture is missing the ready generator projection.")
		return
	var before: Dictionary = source.last_snapshot
	var dispatch: Dictionary = before.supplies.powerDispatch
	if int(dispatch.powerReserve) != 0 or int(dispatch.powerDemand) != 4 or int(before.materials.fuel) != 1:
		_fail("Expected isolated fixture: reserve 0, demand 4, fuel 1.")
		return
	(fields.get_node("DailySuppliesButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog._refreshing):
		_fail("Live dialog snapshot did not arrive.")
		return
	if not dialog.overview.text.contains("automatic +42") or not dialog.stations_label.text.contains("forecast supplied"):
		_fail("Dialog must show the generator forecast and forecast powered stations.")
		return
	source.post_command("advance", {"ticks": 8, "drawEvent": false})
	if not await _until(func() -> bool: return int(source.last_snapshot.get("tick", -1)) == 48):
		_fail("Live advance did not reach tick 48.")
		return
	var after: Dictionary = source.last_snapshot
	var actual: Variant = after.get("command", {}).get("detail", {}).get("powerDispatch")
	if not actual is Dictionary or int(actual.potentialPower) != 42 or int(after.materials.fuel) != 0 or int(after.materials.power) != 38 or int(after.generator.condition) != int(before.generator.condition) - 1:
		_fail("Actual dispatch must produce 42, consume 1 fuel and spend 4 power on shifts.")
		return
	if not dialog.last_day.text.contains("Generator ran:") or not dialog.last_day.text.contains("+42 power") or not dialog.last_day.text.contains("1 fuel"):
		_fail("Dialog must report the confirmed generator run.")
		return
	print("PASS live fixture: tick 40→48, generator +42 power/-1 fuel/-1 condition, shifts -4 power; reserve 0→38")
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	quit(0)
