extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.set_crew_roster([
		{"id": "ash", "displayName": "Ash"}, {"id": "mira", "displayName": "Mira"},
		{"id": "holt", "displayName": "Holt"}, {"id": "rook", "displayName": "Rook"},
	])
	var bunker: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var view: CanvasLayer = bunker._attach_ventilation_view()
	var water_view: CanvasLayer = bunker._attach_water_treatment_view()
	var demo: CanvasLayer = bunker.get_node("ScavengeDemo")
	var clock := bunker.get_node("HostReportStub")
	await process_frame
	Last100RunState.get_survival_chips()
	Last100RunState.survival_chips.air = 0
	var alerts: Dictionary = clock.call("_with_android_supply_alerts", {"alerts": ["room.ventilation power dark", "room.water-treatment power dark", "e2 power dark", "other warning"]})
	if alerts.alerts.size() != 2 or not str(alerts.alerts[0].text).contains("Assign a crew member") or alerts.alerts[1] != "other warning":
		_fail("Offline HUD must replace the baked alert with the current air cause and action.")
		return
	demo.ventilation_requested.emit()
	if not view._screen.visible or not view._readiness.text.contains("Assign"):
		_fail("The bunker action must open the unstaffed ventilation room.")
		return
	view._operator.item_selected.emit(1)
	if Last100RunState.ventilation_state().operatorId != "ash" or not view._readiness.text.contains("Ready"):
		_fail("Selecting Ash must persist the actual crew ID and show the shift is ready.")
		return
	view.close()
	demo.water_treatment_requested.emit()
	if not water_view._screen.visible or water_view._title.text != "Water treatment":
		_fail("The second bunker action must open the water treatment room.")
		return
	water_view._operator.item_selected.emit(1)
	if not Last100RunState.water_treatment_state().operatorId.is_empty() or not water_view._readiness.text.contains("Free that post first"):
		_fail("The same person must not be assigned to both rooms.")
		return
	water_view._operator.item_selected.emit(2)
	if Last100RunState.water_treatment_state().operatorId != "mira" or not water_view._readiness.text.contains("Ready"):
		_fail("The second operator must be persisted without changing the existing assignment.")
		return
	water_view.close()
	var starting_day := Last100RunState.day
	var starting_air := int(Last100RunState.get_survival_chips().air)
	var starting_water := int(Last100RunState.get_survival_chips().water)
	var starting_power := int(Last100RunState.get_survival_chips().power)
	clock.call("_advance_android_presentation_day")
	clock.call("_advance_android_presentation_day")
	var chips := Last100RunState.get_survival_chips()
	if Last100RunState.day != starting_day + 1 or int(chips.air) != starting_air + 4 or int(chips.water) != starting_water + 4 or int(chips.power) != starting_power - 7:
		_fail("One committed day must run both shifts and apply actual demand.")
		return
	await process_frame
	demo.ventilation_requested.emit()
	if not view._result.visible or not view._result.text.contains("+8 air"):
		_fail("Reopening the room must show the confirmed last shift.")
		return
	if not view._need.text.contains("Condition 82%") or not view._cost.text.contains("Wear 18"):
		_fail("Ventilation must expose the current wear and the cost per working shift.")
		return
	view.close()
	demo.water_treatment_requested.emit()
	if not water_view._result.visible or not water_view._result.text.contains("+8 water"):
		_fail("The water room must show its own confirmed result.")
		return
	if not water_view._need.text.contains("Condition 84%") or not water_view._cost.text.contains("Wear 16"):
		_fail("Water treatment must expose its distinct condition and wear.")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.ventilation_state().lastDay.day != starting_day + 1 or Last100RunState.water_treatment_state().lastDay.day != starting_day + 1:
		_fail("The result must survive reloading the saved bunker.")
		return
	bunker.queue_free()
	await process_frame
	print("PASS: room shortcuts, distinct crew assignments, one day commit and two persisted reports")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
