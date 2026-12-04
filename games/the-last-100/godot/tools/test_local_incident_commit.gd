extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var save_path := Last100RunState.SAVE_PATH
	if FileAccess.file_exists(save_path):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.tick_room_devices(4)
	Last100RunState.set_materials({"spare-parts": 2})
	var scene := (load("res://scenes/event_decision.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	var opened := Last100RunState.pending_fire_or_wear_incident(false)
	scene.call("apply_event", opened)
	var target := str(opened.get("deviceId", ""))
	var fires := Last100RoomDevices.list_burning(Last100RunState.room_devices)
	if target == "" or fires.size() < 2:
		_fail("The probe requires two unrelated fires.")
		return
	var other := str(fires[1].id)
	Last100RunState.room_devices["lastIncidentDeviceId"] = other
	if not Last100RunState.save():
		_fail("Could not save starting inventory.")
		return
	var unchanged := FileAccess.get_file_as_string(save_path)
	var before := _equipment_state()
	var temp := ProjectSettings.globalize_path(save_path + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		_fail("Could not block the temporary save file.")
		return
	scene.call("_on_choice_pressed", "extinguish-parts")
	if DirAccess.remove_absolute(temp) != OK:
		_fail("Could not unblock the temporary save file.")
		return
	if _equipment_state() != before or FileAccess.get_file_as_string(save_path) != unchanged:
		_fail("A failed save must not spend any supplies or change either fire.")
		return
	if scene.get("_chose") or not (scene.get("consequence_label") as Label).text.contains("saved"):
		_fail("A failed save must leave the choice retriable and show why.")
		return
	scene.call("_on_choice_pressed", "extinguish-parts")
	var devices: Dictionary = Last100RunState.room_devices.devices
	if devices[target].onFire or not devices[other].onFire or not Last100RunState.flags.get("flag.room-fire") or Last100RunState.material_amount("spare-parts") != 1:
		_fail("Retry must extinguish only the pictured device and preserve the other warning.")
		return
	var fire_result := (scene.get("consequence_label") as Label).text
	if not fire_result.contains("Condition ") or not fire_result.contains("other fires") or not fire_result.contains("service"):
		_fail("A fire receipt must distinguish extinguishing from service and mention the remaining fires.")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.material_amount("spare-parts") != 1:
		_fail("Retry must survive loading.")
		return
	var committed := _equipment_state()
	scene.call("apply_event", opened)
	scene.call("_on_choice_pressed", "extinguish-parts")
	if _equipment_state() != committed or scene.get("_chose"):
		_fail("A stale incident must not spend again or act on a different fire.")
		return
	if not Last100RunState.service_room_device(target):
		_fail("The extinguished device must be serviceable.")
		return
	var serviced := _equipment_state()
	if Last100RunState.apply_event_tags(["device-serviced", "spare-parts-spend"], "event.device-wear", target) or _equipment_state() != serviced:
		_fail("An already serviced device must not charge for a stale wear incident.")
		return
	Last100RunState.room_devices = Last100RoomDevices.force_wear(Last100RoomDevices.create_state([]), "device.generator", 90.0)
	Last100RunState.set_materials({"spare-parts": 1})
	Last100RunState.survival_chips["power"] = 1
	var service := Last100RunState.pending_fire_or_wear_incident(false)
	scene.call("apply_event", service)
	var hint: String = scene.call("_choice_hint", scene.call("_find_choice", "service-parts"), true)
	if not hint.contains("1 power") or not hint.contains("100%"):
		_fail("The service offer must show the power cost and restored condition.")
		return
	scene.call("_on_choice_pressed", "service-parts")
	var result := (scene.get("consequence_label") as Label).text
	if not result.contains("100%") or not result.contains("1 power") or result.contains("appliedToKernel") \
			or int(Last100RunState.get_survival_chips().power) != 0 or Last100RunState.material_amount("spare-parts") != 0 \
			or int(Last100RunState.room_devices.devices["device.generator"].maintenance) != 100:
		_fail("The service receipt must match the part, power, and condition actually booked.")
		return
	scene.queue_free()
	await process_frame
	print("PASS: fixed incident target, save rollback, one paid retry, and stale choice rejection.")
	quit(0)


func _equipment_state() -> Dictionary:
	return {"devices": Last100RunState.room_devices.duplicate(true), "flags": Last100RunState.flags.duplicate(true),
		"materials": Last100RunState.materials.duplicate(true), "chips": Last100RunState.survival_chips.duplicate(true),
		"deltas": Last100RunState.last_chip_deltas.duplicate(true), "morale": Last100RunState.morale,
		"attraction": Last100RunState.attraction}


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
