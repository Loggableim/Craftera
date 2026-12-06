extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func crew(count: int = 4) -> Array:
	var rows := []
	for i in range(count):
		rows.append({"id":"p%d" % i, "displayName":"Crew %d" % i})
	return rows

func setup(count: int = 4) -> void:
	Last100RunState.reset()
	Last100RunState.set_crew_roster(crew(count), false)
	Last100RunState.survival_chips_seeded = true

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated profile")
		return
	setup()
	Last100RunState.flags["ventilation-shift-v1"] = {"operatorId":"p0", "lastDay":{"old":"preserved"}}
	if not Last100RunState.water_treatment_state().operatorId.is_empty() or not Last100RunState.set_water_treatment_operator("p1") or Last100RunState.ventilation_state().lastDay.get("old") != "preserved":
		fail("Legacy vent data must survive water assignment; water starts vacant")
		return
	var flags_before := Last100RunState.flags.duplicate(true)
	if Last100RunState.set_water_treatment_operator("p0") or Last100RunState.set_ventilation_operator("p1") or Last100RunState.flags != flags_before:
		fail("Both conflict directions must reject without transferring either assignment")
		return
	if Last100RunState.set_water_treatment_operator("unknown"):
		fail("Unknown crew must not be assigned")
		return
	var expected := {3:[false,false],4:[false,true],5:[true,false],6:[true,false],7:[true,true]}
	for power in range(3,8):
		setup()
		Last100RunState.survival_chips.power = power
		if not Last100RunState.set_ventilation_operator("p0") or not Last100RunState.set_water_treatment_operator("p1"):
			fail("Could not assign separate crew")
			return
		var vent := Last100RunState.ventilation_state()
		var water := Last100RunState.water_treatment_state()
		if vent.active != expected[power][0] or water.active != expected[power][1]:
			fail("Incorrect projection at power %d" % power)
			return
		var day := Last100RunState.advance_android_day(1)
		if not day.ok or day.shift.active != expected[power][0] or day.waterShift.active != expected[power][1] or int(day.waterShift.waterProduced) != (8 if expected[power][1] else 0) or int(Last100RunState.survival_chips.water) != (20 if expected[power][1] else 12):
			fail("Incorrect real dispatch or water ledger at power %d" % power)
			return
		if Last100RunState.advance_android_day(1).ok:
			fail("Duplicate day must not produce twice")
			return
		if not Last100RunState.load_from_disk() or int(Last100RunState.water_treatment_state().lastDay.get("waterProduced", -1)) != int(day.waterShift.waterProduced) or Last100RunState.water_treatment_state().lastDay.get("blocker") != day.waterShift.blocker or int(Last100RunState.ventilation_state().lastDay.waterShift.get("powerSpent", -1)) != int(day.waterShift.powerSpent):
			fail("Both receipts must persist through reload: %s vs %s / %s" % [str(Last100RunState.water_treatment_state().lastDay), str(day.waterShift), str(Last100RunState.ventilation_state().lastDay)])
			return
	setup()
	var vacant := Last100RunState.advance_android_day(1)
	if not vacant.ok or vacant.waterShift.blocker != "vacant" or vacant.waterShift.waterProduced != 0:
		fail("Unstaffed pumps must not produce")
		return
	setup(5)
	if not Last100RunState.set_water_treatment_operator("p1"):
		fail("Water operator assignment failed")
		return
	var five := Last100RunState.advance_android_day(1)
	if not five.ok or five.waterShift.waterProduced != 8 or five.deltas.water != 3 or five.deltas.power != -4 or five.shortages.water != 0 or five.waterShift.waterDelta != 3 or five.waterShift.waterNeeded != 5 or five.waterShift.waterShortage != 0:
		fail("Five crew should use five of eight water and four total power")
		return
	setup()
	Last100RunState.room_devices.devices["device.water-pumps"].onFire = true
	Last100RunState.room_devices.devices["device.water-pumps"].maintenance = 0
	if not Last100RunState.set_water_treatment_operator("p1"):
		fail("Could not staff burning pump")
		return
	var fire := Last100RunState.advance_android_day(1)
	if not fire.ok or fire.waterShift.blocker != "fire" or fire.waterShift.waterProduced != 0:
		fail("Burning pumps must report fire and not produce")
		return
	setup()
	Last100RunState.flags["ventilation-shift-v1"] = {"operatorId":"p0"}
	Last100RunState.flags["water-treatment-shift-v1"] = {"operatorId":"p0"}
	if Last100RunState.water_treatment_state().blocker != "operator-conflict":
		fail("Corrupt duplicate assignment must fail closed")
		return
	var conflict := Last100RunState.advance_android_day(1)
	if not conflict.ok or not conflict.shift.active or conflict.waterShift.active or conflict.waterShift.blocker != "operator-conflict":
		fail("Conflict must preserve vent priority without double work")
		return
	setup()
	Last100RunState.set_ventilation_operator("p0")
	Last100RunState.set_water_treatment_operator("p1")
	var before := {"day":Last100RunState.day,"flags":Last100RunState.flags.duplicate(true),"chips":Last100RunState.survival_chips.duplicate(true),"devices":Last100RunState.room_devices.duplicate(true),"morale":Last100RunState.morale,"attraction":Last100RunState.attraction,"deltas":Last100RunState.last_chip_deltas.duplicate(true)}
	var original := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Unable to arrange isolated save failure")
		return
	var failed := Last100RunState.advance_android_day(1)
	if failed.ok or failed.reason != "save-failed" or Last100RunState.day != before.day or Last100RunState.flags != before.flags or Last100RunState.survival_chips != before.chips or Last100RunState.room_devices != before.devices or Last100RunState.morale != before.morale or Last100RunState.attraction != before.attraction or Last100RunState.last_chip_deltas != before.deltas or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != original:
		fail("Failure must roll back both shifts and the entire day")
		return
	if Last100RunState.set_water_treatment_operator("p2") or Last100RunState.flags != before.flags:
		fail("Failed water assignment must retain previous assignments")
		return
	DirAccess.remove_absolute(temp)
	Last100RunState.kernel_materials_synced = true
	if Last100RunState.set_water_treatment_operator("p2") or Last100RunState.advance_android_day(1).ok:
		fail("Host-synced state must reject local water changes")
		return
	Last100RunState.kernel_materials_synced = false
	Last100RunState._scavenge_staging = true
	if Last100RunState.set_water_treatment_operator("p2") or Last100RunState.advance_android_day(1).ok:
		fail("Scavenge staging must reject water changes")
		return
	Last100RunState._scavenge_staging = false
	if not Last100RunState.remove_bewohner("p1") or not Last100RunState.water_treatment_state().operatorId.is_empty() or Last100RunState.ventilation_state().operatorId != "p0":
		fail("Removing water operator must free only water")
		return
	Last100RunState.upsert_bewohner({"id":"p1","displayName":"Replacement"})
	if not Last100RunState.water_treatment_state().operatorId.is_empty():
		fail("Reused identity must not silently fill water post")
		return
	setup()
	Last100RunState.crew_roster = [{"id":"dup"},{"id":"dup"}]
	Last100RunState.flags["water-treatment-shift-v1"] = {"operatorId":"dup"}
	if not Last100RunState.water_treatment_state().operatorId.is_empty() or not Last100RunState.remove_bewohner("dup") or not Last100RunState.water_treatment_state().operatorId.is_empty():
		fail("Removing a duplicate ID must never activate the remaining water worker")
		return
	setup()
	if not Last100RunState.set_water_treatment_operator("p1"):
		fail("Could not assign water worker before roster replacement")
		return
	Last100RunState.set_crew_roster(crew(), false)
	if not Last100RunState.water_treatment_state().operatorId.is_empty():
		fail("Replacement crew must not inherit water assignment")
		return
	print("PASS power 3–7 priority, 4/5 crew, conflict, vacant/fire, legacy/receipts, save rollback, duplicate day and identity")
	quit(0)
