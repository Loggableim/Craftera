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

func _select_id(options: OptionButton, id: String) -> bool:
	for index in range(options.item_count):
		if str(options.get_item_metadata(index)) == id:
			options.select(index)
			return true
	return false

func _run() -> void:
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	var report := bunker.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func() -> bool: return source.connected and source.last_snapshot.get("supplies") is Dictionary):
		_fail("A compatible live host did not connect.")
		return
	var before: Dictionary = source.last_snapshot.materials.duplicate(true)
	if int(before.get("metal",0)) < 8 or int(before.get("construction-material",0)) < 4:
		_fail("Prepare the isolated host with the specified reward fixture.")
		return
	var work := report.get_node("WorkDialog") as ConfirmationDialog
	(report.get_node("WorkButton") as Button).pressed.emit()
	var open := work.get_node("Fields/DailySuppliesButton") as Button
	if not open.visible or open.disabled:
		_fail("Daily supplies must be offered inside Assign work.")
		return
	open.pressed.emit()
	var dialog := report.get_node("SuppliesDialog")
	if not await _until(func() -> bool: return not dialog._refreshing):
		_fail("The supply snapshot did not arrive.")
		return
	var upgrade := dialog.get_node("Fields/Scroll/Body/WaterUpgrade") as Button
	if upgrade.disabled or not upgrade.text.contains("8 metal") or not upgrade.text.contains("4 building material") or not upgrade.text.contains("3 slots"):
		_fail("The enabled upgrade must show exact costs and new capacity.")
		return
	upgrade.pressed.emit()
	upgrade.pressed.emit()
	if not await _until(func() -> bool: return not dialog._pending):
		_fail("Upgrade did not settle.")
		return
	if not dialog.status.text.contains("upgraded to level 2"):
		_fail("Upgrade was not confirmed by the host.")
		return
	if not await _until(func() -> bool: return int(source.last_snapshot.get("supplies", {}).get("stations", [])[0].get("level",0)) == 2):
		_fail("Source snapshot did not refresh after upgrade.")
		return
	var after: Dictionary = source.last_snapshot.materials
	if int(after.metal) != int(before.metal) - 8 or int(after["construction-material"]) != int(before["construction-material"]) - 4:
		_fail("Host must charge the exact materials once.")
		return
	dialog.hide()
	(report.get_node("WorkButton") as Button).pressed.emit()
	var resident := work.get_node("Fields/Resident") as OptionButton
	var job := work.get_node("Fields/Job") as OptionButton
	if not _select_id(resident, "e5") or not _select_id(job, "job.treat-water"):
		_fail("Could not choose an available resident and water job.")
		return
	work.get_ok_button().pressed.emit()
	if not await _until(func() -> bool: return int(source.last_snapshot.get("supplies", {}).get("stations", [])[0].get("workers",0)) == 2):
		_fail("Worker assignment was not reflected in the host snapshot.")
		return
	(report.get_node("WorkButton") as Button).pressed.emit()
	open.pressed.emit()
	if not await _until(func() -> bool: return not dialog._refreshing):
		_fail("Updated supply snapshot did not arrive.")
		return
	if not dialog.stations_label.text.contains("workers 2/3"):
		_fail("The dialog must display the newly staffed slots.")
		return
	(dialog.get_node("Fields/Toggle") as Button).pressed.emit()
	if not await _until(func() -> bool: return not dialog._pending and dialog.status.text.contains("enabled")):
		_fail("Daily shifts were not confirmed.")
		return
	dialog.hide()
	var hud := bunker.get_node("HUD")
	var water := hud.find_child("Water", true, false).find_child("Value", true, false) as Label
	var initial_water := water.text
	var shell: Node = hud._mounted_shell()
	Last100HudBinder.find_time_button(shell, "PauseButton").pressed.emit()
	if not await _until(func() -> bool: return not source.paused):
		_fail("Resume did not reach the host.")
		return
	var advance := Last100HudBinder.find_time_button(shell, "SpeedButton")
	for expected in range(41,49):
		advance.pressed.emit()
		if not await _until(func() -> bool: return int(source.last_snapshot.get("tick", -1)) == expected):
			_fail("Advance did not reach tick %d." % expected)
			return
	var shifts: Array = source.last_snapshot.get("command", {}).get("detail", {}).get("supplyShifts", [])
	if shifts.size() != 2 or int(shifts[0].produced) != 24 or int(shifts[0].powerSpent) != 4:
		_fail("The staffed upgraded water station must produce 24 for 4 power.")
		return
	var expected_water := int(source.last_snapshot.materials.water)
	if not await _until(func() -> bool: return water.text.is_valid_float() and int(float(water.text)) == expected_water and water.text != initial_water):
		_fail("The visible water HUD must reflect the host after production and upkeep.")
		return
	print("PASS: upgrade level 1→2, exact cost, assign 2/3, water +24/−4 power, HUD water ", initial_water, "→", water.text)
	bunker.queue_free()
	await process_frame
	quit(0)
