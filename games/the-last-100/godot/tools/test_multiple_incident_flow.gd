extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func choice(scene: Node, id: String) -> Button:
	for button in scene._choice_buttons:
		if button.get_meta("incident_choice_id", "") == id:
			return button
	return null

func open_incident() -> Node:
	var scene: Node = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	current_scene = scene
	# Simulate Android offline selection: desktop headless must not provision the demo kit.
	scene._loaded_from_sidecar = false
	scene._host_required = false
	scene.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	return scene

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.room_devices.devices["device.water-pumps"].onFire = true
	Last100RunState.flags["flag.room-fire"] = true
	var first_event := Last100RunState.pending_fire_or_wear_incident(false)
	var first: String = first_event.deviceId
	var second := "device.vent-heater" if first == "device.water-pumps" else "device.water-pumps"
	Last100RunState.room_devices.devices[first].maintenance = 50.0
	Last100RunState.room_devices.devices[second].maintenance = 10.0
	Last100RunState.item_instances = []
	Last100RunState.set_materials({"spare-parts": 2})
	var scene := open_incident()
	# Undo desktop-only kit provisioning on entering the scene, then rebind the real fire.
	Last100RunState.item_instances = []
	Last100RunState.set_materials({"spare-parts": 2})
	scene.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	await process_frame
	var button := choice(scene, "extinguish-parts")
	if button == null or button.disabled or scene._event.deviceId != first:
		fail("First fire and available parts choice must be displayed")
		return
	var before: Dictionary = Last100RunState.room_devices.duplicate(true)
	var disk_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force save failure")
		return
	button.pressed.emit()
	DirAccess.remove_absolute(temp)
	if scene._chose or Last100RunState.room_devices != before or Last100RunState.material_amount("spare-parts") != 2 or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before:
		fail("Save failure must leave both fires, supplies and disk unchanged")
		return
	button = choice(scene, "extinguish-parts")
	button.pressed.emit()
	var first_result: String = scene.consequence_label.text
	if not scene._chose or Last100RunState.room_devices.devices[first].onFire or not Last100RunState.room_devices.devices[second].onFire or float(Last100RunState.room_devices.devices[first].maintenance) < 55.0 or Last100RunState.material_amount("spare-parts") != 1 or not first_result.contains("1 fire remains"):
		fail("First confirmation must put out just its target, report the remaining fire and spend one part")
		return
	if not Last100RunState.load_from_disk() or not Last100RunState.has_room_fire():
		fail("Remaining fire must persist")
		return
	if not scene.continue_button.visible or scene.continue_button.disabled:
		fail("Return to bunker must be available")
		return
	scene.continue_button.pressed.emit()
	var deadline := Time.get_ticks_msec() + 5000
	while Time.get_ticks_msec() < deadline and (current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn"):
		await process_frame
	if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn":
		fail("Continue must actually return to bunker")
		return
	print("CHECK first=", first, " condition=", Last100RunState.room_devices.devices[first].maintenance, " remaining=", second, " receipt=", first_result.replace("\n", " | "))
	current_scene.queue_free()
	current_scene = null
	await process_frame
	scene = open_incident()
	# No demo kit: preserve the one remaining paid part after desktop-only setup.
	Last100RunState.item_instances = []
	Last100RunState.set_materials({"spare-parts": 1})
	scene.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	await process_frame
	button = choice(scene, "extinguish-parts")
	if button == null or button.disabled or scene._event.deviceId != second:
		fail("Reopened incident must target the remaining fire")
		return
	button.pressed.emit()
	var last_result: String = scene.consequence_label.text
	if not scene._chose or Last100RunState.has_room_fire() or Last100RunState.material_amount("spare-parts") != 0 or not last_result.contains("All fires are out") or not last_result.to_lower().contains("service"):
		fail("Last confirmation must clear all fire, spend last part and mention servicing worn equipment")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.has_room_fire() or Last100RunState.material_amount("spare-parts") != 0:
		fail("Last fire and paid cost must survive reload")
		return
	print("CHECK last=", second, " condition=", Last100RunState.room_devices.devices[second].maintenance, " receipt=", last_result.replace("\n", " | "))
	print("PASS real incident choices, failed save, return to bunker, remaining fire and last fire")
	quit(0)
