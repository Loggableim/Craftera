extends SceneTree

const LAUNCH := preload("res://scripts/scavenge_demo_launch.gd")

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated fresh profile.")
		return
	Last100RunState.reset()
	Last100RunState.built_room_ids.append(Last100RunState.WORKSHOP_ROOM_ID)
	Last100RunState.ensure_room_devices()
	Last100RunState.ensure_survival_chips()
	Last100RunState.survival_chips.power = 50
	Last100RunState.add_item_instance(Last100RoomDevices.extinguisher_item_stub())
	if not Last100RunState.save():
		fail("Could not save reserve fixture.")
		return
	var launch := LAUNCH.new()
	launch._offline_workshop = true
	for name in ["ScavengeButton", "PipePatchButton", "PowerBalanceButton", "RuinCrawlButton", "CacheCrackButton", "IncidentButton", "LootButton", "ExpandButton"]:
		var button := Button.new()
		button.name = name
		launch.add_child(button)
	root.add_child(launch)
	for iteration in range(2):
		if iteration == 1:
			Last100RunState.reset()
			if not Last100RunState.load_from_disk():
				fail("Reserve reload failed.")
				return
		launch._refresh_goal_label()
		if Last100RunState.has_room_fire() or not Last100RunState.has_extinguisher_item() or not launch.goal_label.text.to_lower().contains("reserve") or launch.goal_label.text.contains("Incident"):
			fail("Without fire, owned extinguisher must be described as a reserve: " + launch.goal_label.text)
			return
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	if not Last100RunState.save():
		fail("Could not save fire fixture.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or not Last100RunState.has_room_fire():
		fail("Fire reload failed.")
		return
	launch._refresh_goal_label()
	if not launch.goal_label.text.contains("Incident") or not launch.goal_label.text.to_lower().contains("extinguisher"):
		fail("Real fire must prioritize the extinguisher Incident path: " + launch.goal_label.text)
		return
	print("PASS: extinguisher reserve and real fire guidance survive save/reload")
	quit(0)
