extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func roster(count: int) -> Array:
	var rows := []
	for i in range(count):
		rows.append({"id":"p%d" % i, "displayName":"Crew %d" % i})
	return rows

func setup(count: int = 4, built: bool = true) -> void:
	Last100RunState.reset()
	Last100RunState.set_crew_roster(roster(count), false)
	if built:
		# Fixture only: the separate room-build flow is not exercised here.
		Last100RunState.set_built_room_ids(["room.hydroponics"])
	Last100RunState.survival_chips_seeded = true

func assign_all() -> bool:
	return Last100RunState.set_ventilation_operator("p0") and Last100RunState.set_water_treatment_operator("p1") and Last100RunState.set_hydroponics_operator("p2")

func snapshot() -> Dictionary:
	return {"day":Last100RunState.day,"flags":Last100RunState.flags.duplicate(true),
		"chips":Last100RunState.survival_chips.duplicate(true),"seeded":Last100RunState.survival_chips_seeded,
		"devices":Last100RunState.room_devices.duplicate(true),"morale":Last100RunState.morale,
		"attraction":Last100RunState.attraction,"deltas":Last100RunState.last_chip_deltas.duplicate(true)}

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated Godot profile")
		return
	setup(4, false)
	var unbuilt := Last100RunState.hydroponics_state()
	if unbuilt.blocker != "not-built" or not unbuilt.operatorId.is_empty() or Last100RunState.set_hydroponics_operator("p2"):
		fail("Unbuilt hydroponics must be unavailable and cannot accept a worker")
		return
	setup()
	var initial := Last100RunState.hydroponics_state()
	if initial.blocker != "vacant" or not initial.operatorId.is_empty():
		fail("A built room in a legacy save must start unstaffed")
		return
	if not assign_all():
		fail("Three distinct crew must be assignable")
		return
	var before_flags := Last100RunState.flags.duplicate(true)
	if Last100RunState.set_ventilation_operator("p1") or Last100RunState.set_ventilation_operator("p2") or Last100RunState.set_water_treatment_operator("p0") or Last100RunState.set_water_treatment_operator("p2") or Last100RunState.set_hydroponics_operator("p0") or Last100RunState.set_hydroponics_operator("p1") or Last100RunState.flags != before_flags:
		fail("Each of the three post assignments must reject both occupied IDs without transfers")
		return
	for power in [6, 7, 8, 9]:
		setup()
		Last100RunState.survival_chips.power = power
		Last100RunState.survival_chips.water = 0
		Last100RunState.survival_chips.food = 0
		if not assign_all():
			fail("Could not assign all three roles")
			return
		var forecast := Last100RunState.hydroponics_state()
		var expected: bool = power >= 9
		if forecast.active != expected or (not expected and forecast.blocker != "power"):
			fail("Hydroponics must follow reserved base/ventilation/pump power at %d" % power)
			return
		var result := Last100RunState.advance_android_day(1)
		if not result.ok or result.foodShift.active != expected or int(result.foodShift.foodProduced) != (6 if expected else 0):
			fail("Actual hydroponics shift diverged from its projection at %d power" % power)
			return
		if expected and (int(Last100RunState.survival_chips.water) != 2 or int(Last100RunState.survival_chips.food) != 2 or int(result.foodShift.waterSpent) != 2 or int(result.foodShift.powerSpent) != 2):
			fail("Pump water must fund the food shift before four-person consumption")
			return
		if Last100RunState.advance_android_day(1).ok:
			fail("A duplicate day must not repeat food production")
			return
		if not Last100RunState.load_from_disk() or int(Last100RunState.hydroponics_state().lastDay.get("foodProduced", -1)) != (6 if expected else 0):
			fail("The food shift receipt must survive reload")
			return
	setup(4)
	Last100RunState.survival_chips.water = 1
	Last100RunState.survival_chips.power = 72
	if not Last100RunState.set_hydroponics_operator("p2") or Last100RunState.hydroponics_state().blocker != "water":
		fail("Without a working pump, less than two water must block food production")
		return
	var dry := Last100RunState.advance_android_day(1)
	if not dry.ok or dry.foodShift.active or dry.foodShift.blocker != "water" or dry.foodShift.foodProduced != 0:
		fail("Water-starved crops must not produce food or spend shift power")
		return
	setup(4)
	Last100RunState.survival_chips.water = 2
	Last100RunState.survival_chips.power = 4
	if not Last100RunState.set_hydroponics_operator("p2"):
		fail("Could not assign crop worker for exact resource boundary")
		return
	var boundary := Last100RunState.advance_android_day(1)
	if not boundary.ok or not boundary.foodShift.active or boundary.foodShift.waterSpent != 2 or boundary.shortages.water != 4 or Last100RunState.survival_chips.power != 0:
		fail("Exactly two water and four power run crops while reporting subsequent crew water shortage")
		return
	setup(5)
	Last100RunState.survival_chips.water = 0
	Last100RunState.survival_chips.food = 0
	Last100RunState.survival_chips.power = 9
	if not assign_all():
		fail("Could not assign three workers in five-person crew")
		return
	var five := Last100RunState.advance_android_day(1)
	if not five.ok or five.foodShift.foodProduced != 6 or five.foodShift.foodNeeded != 5 or five.foodShift.foodDelta != 1 or Last100RunState.survival_chips.food != 1 or Last100RunState.survival_chips.water != 1:
		fail("Five residents must consume five food and water after three productive shifts")
		return
	setup()
	if not assign_all():
		fail("Could not prepare removal test")
		return
	if not Last100RunState.remove_bewohner("p2") or not Last100RunState.hydroponics_state().operatorId.is_empty() or Last100RunState.ventilation_state().operatorId != "p0" or Last100RunState.water_treatment_state().operatorId != "p1":
		fail("Removing crop worker must clear only their post")
		return
	Last100RunState.upsert_bewohner({"id":"p2","displayName":"Replacement"})
	if not Last100RunState.hydroponics_state().operatorId.is_empty():
		fail("Reusing an ID may not silently fill the crop post")
		return
	setup()
	if not assign_all():
		fail("Could not prepare save failure")
		return
	var before := snapshot()
	var disk_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force an isolated save error")
		return
	var failed := Last100RunState.advance_android_day(1)
	if failed.ok or failed.reason != "save-failed" or snapshot() != before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before:
		fail("A failed save must roll back all three shifts and the entire day")
		return
	if Last100RunState.set_hydroponics_operator("p3") or snapshot() != before:
		fail("A failed worker assignment must retain the saved worker")
		return
	DirAccess.remove_absolute(temp)
	setup(7)
	if not assign_all():
		fail("Could not prepare radio delivery ordering")
		return
	Last100RunState.day = 4
	Last100RunState.survival_chips.food = 0
	Last100RunState.survival_chips.water = 20
	Last100RunState.survival_chips.power = 72
	if not Last100RunState.choose_offline_radio("quiet-call").ok or not Last100RunState.choose_offline_radio("trade").ok:
		fail("Could not schedule real radio delivery")
		return
	var radio := Last100RunState.advance_android_day(4)
	if not radio.ok or radio.radioDelivery.get("food") != 4 or radio.foodShift.foodProduced != 6 or radio.shortages.food != 0 or Last100RunState.survival_chips.food != 3:
		fail("Radio +4 and hydroponics +6 must both arrive before seven-person food consumption")
		return
	Last100RunState.kernel_materials_synced = true
	if Last100RunState.set_hydroponics_operator("p3") or Last100RunState.advance_android_day(5).ok:
		fail("Desktop authority must block local crops")
		return
	print("PASS hydroponics built/vacant, three-way staffing, power/water priority, 4/5 crew, radio, rollback, duplicate and reload")
	quit(0)

