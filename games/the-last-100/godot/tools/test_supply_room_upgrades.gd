extends SceneTree

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_crew_roster([{"id": "a", "displayName": "Ash"}, {"id": "b", "displayName": "Mira"}, {"id": "c", "displayName": "Holt"}])
	Last100RunState.survival_chips.merge({"food": 20, "water": 20, "air": 20, "power": 100}, true)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.set_materials({"wood": 0, "metal": 0, "construction-material": 0})
	var before := Last100RunState.materials.duplicate(true)
	if Last100RunState.upgrade_supply_room("room.ventilation") or Last100RunState.materials != before:
		push_error("Insufficient material changed the save")
		quit(1)
		return
	Last100RunState.set_materials({"wood": 500, "metal": 500, "construction-material": 500})
	var flags_before := Last100RunState.flags.duplicate(true)
	var chips_before := Last100RunState.survival_chips.duplicate(true)
	var deltas_before := Last100RunState.last_chip_deltas.duplicate(true)
	before = Last100RunState.materials.duplicate(true)
	var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	assert(DirAccess.make_dir_absolute(blocked) == OK)
	var saved := Last100RunState.upgrade_supply_room("room.ventilation")
	DirAccess.remove_absolute(blocked)
	if saved or Last100RunState.flags != flags_before or Last100RunState.materials != before or Last100RunState.survival_chips != chips_before or Last100RunState.last_chip_deltas != deltas_before:
		push_error("Failed save did not roll back")
		quit(1)
		return
	for room in ["room.ventilation", "room.water-treatment", "room.hydroponics"]:
		if room == "room.hydroponics":
			Last100RunState.built_room_ids.append(room)
		for level in range(1, 4):
			if not Last100RunState.upgrade_supply_room(room) or Last100RunState.supply_room_level(room) != level:
				push_error("Failed %s upgrade %d" % [room, level])
				quit(1)
				return
		if Last100RunState.upgrade_supply_room(room):
			push_error("Exceeded maximum level")
			quit(1)
			return
	assert(Last100RunState.set_ventilation_operator("a"))
	assert(Last100RunState.set_water_treatment_operator("b"))
	assert(Last100RunState.set_hydroponics_operator("c"))
	Last100RunState.survival_chips.merge({"food": 20, "water": 20, "air": 20, "power": 100}, true)
	Last100RunState.survival_chips_seeded = true
	var day_result := Last100RunState.advance_android_day(Last100RunState.day)
	assert(day_result.ok)
	assert(day_result.shift.airProduced == 32)
	assert(day_result.waterShift.waterProduced == 32)
	assert(day_result.foodShift.foodProduced == 24)
	Last100RunState.reset()
	assert(Last100RunState.load_from_disk())
	for room in ["room.ventilation", "room.water-treatment", "room.hydroponics"]:
		assert(Last100RunState.supply_room_level(room) == 3)
	print("PASS supply room upgrades persist")
	quit()

