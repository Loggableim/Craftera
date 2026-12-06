extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene: Control = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	current_scene = scene
	var client := scene.get_node("EventSidecarClient") as Last100HostSidecarClient
	if not await _until(func() -> bool: return scene.get("_loaded_from_sidecar")):
		_fail("The natural arrival was not shown."); return
	var prompt: Label = scene.get("prompt_label")
	if not prompt.text.contains("8 / 100") or not prompt.text.contains("Traveler:") or not prompt.text.contains("3 food"):
		_fail("Capacity, public interviews and upkeep must be visible."); return
	var pending: Dictionary = client.last_snapshot.get("pendingEvent", {}).duplicate(true)
	var full := pending.duplicate(true)
	full["arrival"]["canAdmit"] = false
	scene.call("apply_event", full)
	if not (scene.get("_choice_buttons")[0] as Button).disabled:
		_fail("Admission must be disabled when the host reports no capacity."); return
	scene.call("apply_event", pending)
	var choices: Array = scene.get("_choice_buttons")
	choices[0].pressed.emit()
	if not await _until(func() -> bool: return scene.get("_last_applied_to_kernel")):
		_fail("Arrival decision was not confirmed."); return
	if not (scene.get("consequence_label") as Label).text.contains("8 → 11"):
		_fail("The confirmed population change must be visible."); return
	(scene.get("continue_button") as Button).pressed.emit()
	await scene_changed
	var bunker := current_scene
	var main_client := bunker.get_node("HostReportStub/HostSidecarClient") as Last100HostSidecarClient
	if not await _until(func() -> bool: return main_client.connected):
		_fail("The bunker did not connect."); return
	var food := bunker.get_node("HUD").find_child("Food", true, false).find_child("Value", true, false) as Label
	if not await _until(func() -> bool: return food.text.is_valid_float() and float(food.text) == 12.0):
		_fail("Bunker did not display the initial food stock."); return
	main_client.advance_tick(24)
	if not await _until(func() -> bool: return food.text.is_valid_float() and float(food.text) == 1.0):
		_fail("Bunker HUD did not show the eleven residents' food consumption."); return
	print("PASS: arrival interviews, confirmed 8 → 11; bunker HUD food 12 → 1.")
	await create_timer(1.0).timeout
	quit()

func _until(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 7000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return condition.call()

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
