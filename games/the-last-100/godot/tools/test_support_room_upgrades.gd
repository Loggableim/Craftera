extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"])
	Last100RunState.set_materials({"wood": 900, "metal": 900, "construction-material": 900})
	for room in ["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"]:
		for level in range(1, 4):
			if not Last100RunState.upgrade_support_room(room) or Last100RunState.support_room_level(room) != level:
				push_error("Failed support room %s level %d" % [room, level])
				quit(1)
				return
		if Last100RunState.upgrade_support_room(room):
			push_error("Upgrade exceeded maximum")
			quit(1)
			return
	Last100RunState.survival_chips.merge({"food": 20, "water": 20, "air": 20, "power": 100}, true)
	Last100RunState.survival_chips_seeded = true
	var materials_before := Last100RunState.materials.duplicate(true)
	var day_before: int = Last100RunState.day
	var flags_before := Last100RunState.flags.duplicate(true)
	var chips_before := Last100RunState.survival_chips.duplicate(true)
	var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	assert(DirAccess.make_dir_absolute(blocked) == OK)
	var failed := Last100RunState.advance_android_day(day_before)
	DirAccess.remove_absolute(blocked)
	if failed.ok or Last100RunState.materials != materials_before or Last100RunState.flags != flags_before or Last100RunState.survival_chips != chips_before:
		push_error("Failed day must restore materials, flags and chips")
		quit(1)
		return
	var result := Last100RunState.advance_android_day(Last100RunState.day)
	if not result.ok or result.get("supportBonuses", {}).size() != 6 or Last100RunState.material_amount("construction-material") != materials_before["construction-material"] + 6 or Last100RunState.material_amount("spare-parts") != materials_before["spare-parts"] + 6:
		push_error("Missing daily support benefits")
		quit(1)
		return
	Last100RunState.ensure_room_devices()
	Last100RunState.room_devices.devices["device.workshop-bench"].onFire = true
	var spare_before := Last100RunState.material_amount("spare-parts")
	var fire_result := Last100RunState.advance_android_day(Last100RunState.day)
	if not fire_result.ok or fire_result.supportBonuses.has("room.workshop") or Last100RunState.material_amount("spare-parts") != spare_before:
		push_error("Burning workshop must not produce spare parts")
		quit(1)
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.support_room_level("room.security") != 3:
		push_error("Support upgrade did not survive reload")
		quit(1)
		return
	print("PASS support room levels, benefits and reload")
	quit()
