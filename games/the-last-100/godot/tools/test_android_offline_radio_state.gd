extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func setup(day_number: int = 4) -> void:
	Last100RunState.reset()
	Last100RunState.set_crew_roster([
		{"id":"a","displayName":"A"},{"id":"b","displayName":"B"},
		{"id":"c","displayName":"C"},{"id":"d","displayName":"D"},
	], false)
	Last100RunState.day = day_number
	Last100RunState.survival_chips = {"food":6,"water":28,"air":12,"power":53,"gold":60}
	Last100RunState.survival_chips_seeded = true
	Last100RunState.morale = 50
	Last100RunState.save()

func snapshot() -> Dictionary:
	return {"day":Last100RunState.day, "chips":Last100RunState.survival_chips.duplicate(true),
		"seeded":Last100RunState.survival_chips_seeded, "flags":Last100RunState.flags.duplicate(true),
		"devices":Last100RunState.room_devices.duplicate(true), "morale":Last100RunState.morale,
		"attraction":Last100RunState.attraction, "deltas":Last100RunState.last_chip_deltas.duplicate(true)}

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated user profile")
		return
	setup(3)
	var state := Last100RunState.offline_radio_state()
	if state.phase != "call" or state.blocker != "too-early" or not state.callChoice.is_empty() or not state.dealChoice.is_empty():
		fail("Legacy must expose only a too-early unchosen call")
		return
	var before := snapshot()
	var early := Last100RunState.choose_offline_radio("open-call")
	if early.ok or early.reason != "too-early" or snapshot() != before:
		fail("Early calls must have no effect")
		return
	setup()
	Last100RunState.room_devices.devices["device.generator"].onFire = true
	before = snapshot()
	if Last100RunState.offline_radio_state().blocker != "fire" or Last100RunState.choose_offline_radio("quiet-call").get("reason") != "fire" or snapshot() != before:
		fail("An active fire must block new choices without mutation")
		return
	Last100RunState.room_devices.devices["device.generator"].onFire = false
	Last100RunState.kernel_materials_synced = true
	if Last100RunState.offline_radio_state().blocker != "host" or Last100RunState.choose_offline_radio("quiet-call").get("reason") != "host":
		fail("The host-owned state must block radio choices")
		return
	Last100RunState.kernel_materials_synced = false
	Last100RunState._scavenge_staging = true
	if Last100RunState.offline_radio_state().blocker != "busy" or Last100RunState.choose_offline_radio("quiet-call").get("reason") != "busy":
		fail("Scavenge staging must block radio choices")
		return
	Last100RunState._scavenge_staging = false
	Last100RunState.survival_chips.power = 1
	before = snapshot()
	var no_power := Last100RunState.choose_offline_radio("open-call")
	if no_power.ok or no_power.reason != "power" or snapshot() != before:
		fail("Open call must require two actual power")
		return
	Last100RunState.survival_chips.power = 0
	before = snapshot()
	if Last100RunState.choose_offline_radio("quiet-call").get("reason") != "power" or snapshot() != before:
		fail("Quiet call must require one actual power")
		return
	setup()
	Last100RunState.morale = 99
	Last100RunState.save()
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force a call save failure")
		return
	before = snapshot()
	var disk_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var failed_call := Last100RunState.choose_offline_radio("open-call")
	if failed_call.ok or failed_call.reason != "save-failed" or snapshot() != before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before:
		fail("Failed first call must restore power, morale, flags and disk")
		return
	DirAccess.remove_absolute(temp)
	var initial_attraction := Last100RunState.attraction
	var opened := Last100RunState.choose_offline_radio("open-call")
	if not opened.ok or opened.reason != "" or Last100RunState.survival_chips.power != 51 or Last100RunState.morale != 100 or Last100RunState.attraction != initial_attraction:
		fail("Open call must cost exactly two power and clamp the two-morale gain")
		return
	state = Last100RunState.offline_radio_state()
	if state.phase != "deal" or state.callChoice != "open-call" or state.dealChoice != "":
		fail("Open call must persist the first decision")
		return
	before = snapshot()
	if Last100RunState.choose_offline_radio("open-call").get("reason") != "invalid-choice" or snapshot() != before:
		fail("Duplicate first choice must not charge again")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.offline_radio_state().callChoice != "open-call":
		fail("First choice must survive reload")
		return
	Last100RunState.survival_chips.water = 3
	before = snapshot()
	if Last100RunState.choose_offline_radio("trade").get("reason") != "water" or snapshot() != before:
		fail("Trade must not spend nonexistent water")
		return
	Last100RunState.survival_chips.water = 10
	Last100RunState.save()
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force a decision save failure")
		return
	before = snapshot()
	var old_file := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var failed := Last100RunState.choose_offline_radio("trade")
	if failed.ok or failed.reason != "save-failed" or snapshot() != before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != old_file:
		fail("Failed trade save must restore RAM and disk")
		return
	DirAccess.remove_absolute(temp)
	var traded := Last100RunState.choose_offline_radio("trade")
	state = Last100RunState.offline_radio_state()
	if not traded.ok or state.phase != "waiting" or state.dealChoice != "trade" or int(state.dueDay) != 5 or Last100RunState.survival_chips.water != 6:
		fail("Trade must spend four water once and schedule food for the next day")
		return
	before = snapshot()
	if Last100RunState.choose_offline_radio("trade").get("reason") != "invalid-choice" or snapshot() != before:
		fail("Duplicate trade must not charge again")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.offline_radio_state().phase != "waiting":
		fail("The paid and undelivered trade must survive reload")
		return
	Last100RunState.survival_chips.food = 1
	Last100RunState.room_devices.devices["device.generator"].onFire = true
	Last100RunState.save()
	before = snapshot()
	old_file = FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force a day save failure")
		return
	var failed_day := Last100RunState.advance_android_day(4)
	if failed_day.ok or failed_day.reason != "save-failed" or snapshot() != before or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != old_file:
		fail("Failed delivery/day save must fully restore its pending state and disk")
		return
	DirAccess.remove_absolute(temp)
	var day := Last100RunState.advance_android_day(4)
	if not day.ok or int(day.radioDelivery.get("food", -1)) != 4 or int(day.radioDelivery.get("day", -1)) != 5 or Last100RunState.survival_chips.food != 1 or day.shortages.food != 0:
		fail("The promised food must arrive once before four-person consumption, despite fire")
		return
	state = Last100RunState.offline_radio_state()
	if state.phase != "delivered" or int(state.deliveredDay) != 5 or int(Last100RunState.ventilation_state().lastDay.radioDelivery.food) != 4:
		fail("Confirmed delivery and day receipt must be persisted")
		return
	before = snapshot()
	if Last100RunState.advance_android_day(4).get("reason") != "stale-day" or snapshot() != before:
		fail("Repeated day command must not redeliver")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.offline_radio_state().phase != "delivered":
		fail("Delivery receipt must survive reload")
		return
	var following := Last100RunState.advance_android_day(5)
	if not following.ok or not following.radioDelivery.is_empty() or Last100RunState.survival_chips.food != 0:
		fail("Subsequent days must not deliver the same food again")
		return
	setup()
	var quiet := Last100RunState.choose_offline_radio("quiet-call")
	if not quiet.ok or Last100RunState.survival_chips.power != 52 or Last100RunState.morale != 50 or Last100RunState.attraction != 0:
		fail("Quiet call costs one power and does not change morale or attraction")
		return
	var water_before: int = int(Last100RunState.survival_chips.water)
	if not Last100RunState.choose_offline_radio("decline").ok or Last100RunState.offline_radio_state().phase != "closed" or Last100RunState.survival_chips.water != water_before:
		fail("Declining must close without water cost")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.offline_radio_state().phase != "closed":
		fail("Declined contact must survive reload")
		return
	var declined_day := Last100RunState.advance_android_day(4)
	if not declined_day.ok or not declined_day.radioDelivery.is_empty():
		fail("A declined trade must never generate food")
		return
	setup()
	var corrupt := {"callChoice":"", "dealChoice":"trade", "dueDay":5, "deliveredDay":0}
	Last100RunState.flags["offline-radio-v1"] = corrupt.duplicate(true)
	Last100RunState.save()
	if Last100RunState.offline_radio_state().phase != "closed" or Last100RunState.choose_offline_radio("trade").get("reason") != "invalid-choice":
		fail("A malformed contact cannot be resumed or charged")
		return
	var corrupt_day := Last100RunState.advance_android_day(4)
	if not corrupt_day.ok or not corrupt_day.radioDelivery.is_empty() or Last100RunState.survival_chips.food != 2 or Last100RunState.flags["offline-radio-v1"] != corrupt:
		fail("A malformed contact must not yield a delivery or rewrite its record")
		return
	print("PASS legacy, gates, both calls, trade/decline, costs, save failures, resume, corruption, fire and exactly-once pre-consumption delivery")
	quit(0)
