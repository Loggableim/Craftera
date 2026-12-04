extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func crew() -> Array:
	return [{"id":"a","displayName":"A"},{"id":"b","displayName":"B"},{"id":"c","displayName":"C"},{"id":"d","displayName":"D"}]

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use isolated empty profile")
		return
	Last100RunState.reset()
	if Last100RunState.ventilation_state().operatorId != "":
		fail("Legacy must start vacant")
		return
	Last100RunState.set_crew_roster(crew(), false)
	if Last100RunState.set_ventilation_operator("missing") or not Last100RunState.set_ventilation_operator("a"):
		fail("Only a unique existing crew ID may be assigned")
		return
	if not Last100RunState.ventilation_state().active:
		fail("Fresh staffed vent should be ready")
		return
	var first := Last100RunState.advance_android_day(1)
	if not first.ok or first.day != 2 or first.shift.airProduced != 8 or first.shift.powerSpent != 3 or first.deltas.air != 4 or first.deltas.power != -5 or first.deltas.food != -4 or first.deltas.water != -4:
		fail("The first day must apply actual production and four-person consumption")
		return
	if Last100RunState.advance_android_day(1).ok or Last100RunState.day != 2:
		fail("Duplicate day input must not run twice")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.ventilation_state().operatorId != "a" or int(Last100RunState.ventilation_state().lastDay.day) != 2:
		fail("Assignment and confirmed receipt must persist")
		return
	var before := {"day":Last100RunState.day, "chips":Last100RunState.survival_chips.duplicate(true), "devices":Last100RunState.room_devices.duplicate(true), "flags":Last100RunState.flags.duplicate(true), "morale":Last100RunState.morale, "attraction":Last100RunState.attraction, "deltas":Last100RunState.last_chip_deltas.duplicate(true)}
	var original := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not prepare isolated save failure")
		return
	var failed := Last100RunState.advance_android_day(2)
	if failed.ok or failed.reason != "save-failed" or Last100RunState.day != before.day or Last100RunState.survival_chips != before.chips or Last100RunState.room_devices != before.devices or Last100RunState.flags != before.flags or Last100RunState.morale != before.morale or Last100RunState.attraction != before.attraction or Last100RunState.last_chip_deltas != before.deltas or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != original:
		fail("A save error must roll back all changes and preserve disk")
		return
	if Last100RunState.set_ventilation_operator("b") or Last100RunState.ventilation_state().operatorId != "a":
		fail("Assignment save failure must roll back")
		return
	Last100RunState.survival_chips = {}
	Last100RunState.survival_chips_seeded = false
	if Last100RunState.set_ventilation_operator("b") or not Last100RunState.survival_chips.is_empty() or Last100RunState.survival_chips_seeded:
		fail("Assignment failure must restore even unseeded chips")
		return
	Last100RunState.survival_chips = before.chips.duplicate(true)
	Last100RunState.survival_chips_seeded = true
	DirAccess.remove_absolute(temp)
	Last100RunState.kernel_materials_synced = true
	if Last100RunState.advance_android_day(2).ok or Last100RunState.set_ventilation_operator("b"):
		fail("Desktop authority must block local day and assignment")
		return
	Last100RunState.kernel_materials_synced = false
	Last100RunState._scavenge_staging = true
	if Last100RunState.advance_android_day(2).ok or Last100RunState.set_ventilation_operator("b"):
		fail("Scavenge staging must block both transactions")
		return
	Last100RunState._scavenge_staging = false
	Last100RunState.survival_chips.power = 4
	var blocked := Last100RunState.advance_android_day(2)
	if not blocked.ok or blocked.blocker != "power" or blocked.shift.airProduced != 0 or blocked.shift.powerSpent != 0:
		fail("Insufficient power must block production without spending shift power")
		return
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.survival_chips.power = 72
	var fire := Last100RunState.advance_android_day(3)
	if not fire.ok or fire.blocker != "fire" or fire.shift.airProduced != 0:
		fail("A burning vent must not produce")
		return
	if not Last100RunState.remove_bewohner("a") or Last100RunState.ventilation_state().operatorId != "":
		fail("Removing the worker must clear the assignment")
		return
	Last100RunState.upsert_bewohner({"id":"a","displayName":"New A"})
	if not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("A reused ID must not reassign the post")
		return
	if not Last100RunState.set_ventilation_operator("a"):
		fail("Reassignment should be explicit")
		return
	Last100RunState.set_crew_roster(crew(), false)
	if not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("A replacement crew may not inherit the post")
		return
	Last100RunState.reset()
	Last100RunState.set_crew_roster(crew(), false)
	Last100RunState.survival_chips = {"food":14,"water":16,"air":0,"power":72,"gold":60}
	Last100RunState.survival_chips_seeded = true
	if not Last100RunState.set_ventilation_operator("a"):
		fail("Could not assign five-day scenario")
		return
	var expected := [[10,12,4,67],[6,8,8,62],[2,4,12,57],[0,0,16,52],[0,0,20,47]]
	for index in range(expected.size()):
		var result := Last100RunState.advance_android_day(index + 1)
		var chips: Dictionary = Last100RunState.get_survival_chips()
		var values := [chips.food,chips.water,chips.air,chips.power]
		if not result.ok or values != expected[index]:
			fail("Five-day ledger differs on day %d: %s" % [index + 1, str(values)])
			return
		if index == 4 and (not result.shift.active or not result.ignited.has("device.vent-heater") or result.shortages.food != 4 or result.shortages.water != 4):
			fail("Fifth productive shift must ignite after production and report shortages")
			return
	var after_fire := Last100RunState.advance_android_day(6)
	if not after_fire.ok or after_fire.blocker != "fire" or after_fire.shift.airProduced != 0:
		fail("The next shift must report the fire and produce no air")
		return
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"bewohner.1","displayName":"Old"}], false)
	if not Last100RunState.set_ventilation_operator("bewohner.1"):
		fail("Could not assign old person")
		return
	Last100RunState.set_crew_roster([{"displayName":"Replacement"}], true)
	if not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("Generated replacement ID must not inherit the shift")
		return
	Last100RunState.reset()
	Last100RunState.crew_roster = [{"id":"dup","displayName":"One"},{"id":"dup","displayName":"Two"}]
	Last100RunState.flags["ventilation-shift-v1"] = {"operatorId":"dup"}
	if not Last100RunState.ventilation_state().operatorId.is_empty() or not Last100RunState.remove_bewohner("dup") or not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("Removing a duplicate ID must never activate the remaining person")
		return
	if not Last100RunState.load_from_disk() or not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("The cleared duplicate assignment must persist")
		return
	Last100RunState.reset()
	var larger := crew()
	larger.append({"id":"e","displayName":"E"})
	Last100RunState.set_crew_roster(larger, false)
	var vacant := Last100RunState.advance_android_day(1)
	if not vacant.ok or vacant.blocker != "vacant" or vacant.shift.airProduced != 0 or vacant.shortages.air != 5:
		fail("An unstaffed post must produce nothing and report five missing air")
		return
	if not Last100RunState.set_ventilation_operator("e"):
		fail("Fifth crew member must be assignable")
		return
	var five := Last100RunState.advance_android_day(2)
	if not five.ok or five.deltas.air != 3 or five.deltas.food != -5 or five.deltas.water != -5:
		fail("Five crew must consume five, leaving three of eight fresh air")
		return
	if not Last100RunState.set_ventilation_operator("") or not Last100RunState.ventilation_state().operatorId.is_empty():
		fail("The post must be explicitly clearable")
		return
	print("PASS legacy, assignment, five-day ledger, five-person demand, shortage/fire gates, atomic failure, duplicate, reload and roster identity")
	quit(0)
