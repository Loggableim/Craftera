extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _until(test: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not test.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(test.call())

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.size = Vector2i(800, 450)
	if change_scene_to_file("res://scenes/bunker_cutaway.tscn") != OK:
		_fail("Bunker could not load")
		return
	await scene_changed
	var report: Node = current_scene.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func(): return source.connected and source.last_snapshot.get("pendingEvent") is Dictionary):
		_fail("Natural arrival is not active")
		return
	var initial: Dictionary = source.last_snapshot.duplicate(true)
	var receipt: Dictionary = initial.get("supplies", {}).get("lastDay", {}).duplicate(true)
	if initial.pendingEvent.get("eventId") != "event.refugee-at-door" or initial.pendingEvent.get("occurrenceId") != "event-drawn-0" or initial.work.residents.size() != 8 or int(receipt.get("tick", -1)) != 48:
		_fail("Natural arrival fixture or saved day receipt differs")
		return
	var incident := current_scene.find_child("IncidentButton", true, false) as Button
	if incident == null or incident.disabled:
		_fail("Arrival navigation unavailable")
		return
	incident.pressed.emit()
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("event_decision.tscn")):
		_fail("Arrival view did not open")
		return
	var event: Node = current_scene
	if not await _until(func(): return event.get("_loaded_from_sidecar")):
		_fail("Host arrival was not displayed")
		return
	var prompt: Label = event.get("prompt_label")
	if not prompt.text.contains("8 / 100") or not prompt.text.contains("Traveler:") or not prompt.text.contains("Admitting them increases daily consumption by 3 food and 3 water."):
		_fail("Arrival capacity, interviews, or consumption preview missing")
		return
	var buttons: Array = event.get("_choice_buttons")
	(buttons[0] as Button).pressed.emit()
	if not await _until(func(): return event.get("_last_applied_to_kernel")):
		_fail("Arrival admission was not confirmed")
		return
	var client: Last100HostSidecarClient = event.get_node("EventSidecarClient")
	var confirmed: Dictionary = client.last_snapshot
	if confirmed.get("command", {}).get("type") != "event-choose" or confirmed.get("command", {}).get("detail", {}).get("choiceId") != "admit" or confirmed.work.residents.size() != 11 or confirmed.supplies.lastDay != receipt:
		_fail("Confirmed admission or day receipt differs")
		return
	var consequence: String = (event.get("consequence_label") as Label).text
	if not consequence.contains("8 → 11") or not consequence.contains("Daily consumption: +3 food, +3 water."):
		_fail("Confirmed population and consumption consequence not shown")
		return
	(event.get("continue_button") as Button).pressed.emit()
	if not await _until(func(): return is_instance_valid(current_scene) and current_scene.scene_file_path.ends_with("bunker_cutaway.tscn")):
		_fail("Did not return to bunker")
		return
	report = current_scene.get_node("HostReportStub")
	source = report.get_node("HostSidecarClient")
	if not await _until(func(): return source.connected and source.last_snapshot.get("work", {}).get("residents", []).size() == 11):
		_fail("Confirmed bunker did not reconnect")
		return
	if source.last_snapshot.stateHash != confirmed.stateHash or source.last_snapshot.supplies.lastDay != receipt:
		_fail("Bunker state or receipt changed after arrival")
		return
	(report.get_node("WorkButton") as Button).pressed.emit()
	(report.get_node("WorkDialog/Fields/DailySuppliesButton") as Button).pressed.emit()
	var supplies: Node = report.get_node("SuppliesDialog")
	if not await _until(func(): return supplies.visible and not supplies.get("_refreshing")):
		_fail("Supplies dialog did not reopen")
		return
	if not supplies.get("last_day").text.contains("Water +12") or not supplies.get("last_day").text.contains("Food +12"):
		_fail("Confirmed prior supply day is not shown")
		return
	print("PASS natural arrival 8 -> 11, only admission, prior day receipt survives bunker return")
	quit(0)
