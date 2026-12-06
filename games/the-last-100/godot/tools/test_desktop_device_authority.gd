extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")


func _initialize() -> void:
	call_deferred("_run")


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 15000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	Last100RunState.tick_room_devices(4)
	Last100RunState.save()
	if not Last100RunState.has_room_fire():
		_fail("The offline fixture must have fires.")
		return
	var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	current_scene = bunker
	var report := bunker.get_node("HostReportStub")
	var demo := bunker.get_node("ScavengeDemo")
	var client := report.get_node("HostSidecarClient") as Last100HostSidecarClient
	if demo.incident_button.text.contains("FIRE"):
		_fail("While connecting, the desktop button must stay out of the offline simulation.")
		return
	client.refresh_snapshot()
	if not await _until(func() -> bool: return client.connected and client.last_snapshot.get("generator", {}).get("status") == "up"):
		_fail("Expected a real, connected host with an operating generator.")
		return
	var hud := bunker.get_node("HUD")
	var alerts: Array = hud.get_snapshot().get("alerts", [])
	for alert: Dictionary in alerts:
		if str(alert.get("text", "")).contains("FIRE"):
			_fail("An offline fire must not appear in the live desktop HUD.")
			return
	if demo.incident_button.text.contains("FIRE") or bunker.has_node("RoomFireFx"):
		_fail("The live desktop scene must not visualize an offline fire.")
		return
	var tick := int(client.last_snapshot.tick)
	(report.get_node("DesktopDemoRow/AdvanceButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return int(client.last_snapshot.get("tick", -1)) == tick + 1):
		_fail("Advance must advance the host by exactly one tick.")
		return
	if FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
		_fail("A live tick must not age or save the local world.")
		return
	client.connected = false
	report._on_sidecar_unavailable("Simulated transport loss")
	(report.get_node("DesktopDemoRow/AdvanceButton") as Button).pressed.emit()
	if not await _until(func() -> bool: return client.connected) or int(client.last_snapshot.tick) != tick + 1 \
			or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before:
		_fail("The first action after losing the host must reconnect without advancing either clock.")
		return
	demo.incident_button.pressed.emit()
	if not await _until(func() -> bool: return current_scene != null and current_scene.scene_file_path == "res://scenes/event_decision.tscn"):
		_fail("Incident must open through the real bunker control.")
		return
	var incident := current_scene
	if not await _until(func() -> bool: return incident.title_label.text == "No active incident") or incident.choice_column.get_child_count() != 0:
		_fail("An empty host incident list must offer a return without local fire actions.")
		return
	incident._sidecar.post_command("event-draw")
	if not await _until(func() -> bool: return not str(incident._event.get("occurrenceId", "")).is_empty() and incident.choice_column.get_child_count() > 0):
		_fail("A real host incident must replace the empty view and offer choices.")
		return
	print("PASS real host tick ignores offline fire, leaves local save byte-identical, and displays only a confirmed incident")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
