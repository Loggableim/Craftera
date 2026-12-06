extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func setup(count: int) -> void:
	Last100RunState.reset()
	var roster := []
	for index in range(count):
		roster.append({"id":"p%d" % index, "displayName":"Crew %d" % index})
	Last100RunState.set_crew_roster(roster, false)
	Last100RunState.survival_chips_seeded = true

func maintenance(id: String) -> float:
	return float(Last100RunState.room_devices.devices[id].maintenance)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated Godot profile")
		return
	setup(4)
	var initial := Last100RunState.room_devices.duplicate(true)
	var vacant := Last100RunState.advance_android_day(1)
	if not vacant.ok or vacant.shift.active or vacant.waterShift.active:
		fail("Unstaffed shifts must remain inactive")
		return
	if maintenance("device.vent-heater") != float(initial.devices["device.vent-heater"].maintenance) or maintenance("device.water-pumps") != float(initial.devices["device.water-pumps"].maintenance) or maintenance("device.generator") != 100:
		fail("Unstaffed vent and pumps must not wear just because a day passed")
		return
	setup(4)
	if not Last100RunState.set_ventilation_operator("p0") or not Last100RunState.set_water_treatment_operator("p1"):
		fail("Could not assign two different crew")
		return
	Last100RunState.survival_chips.power = 4
	var vent_before := maintenance("device.vent-heater")
	var water_before := maintenance("device.water-pumps")
	var low := Last100RunState.advance_android_day(1)
	if not low.ok or low.shift.active or not low.waterShift.active or maintenance("device.vent-heater") != vent_before or maintenance("device.water-pumps") != water_before - 16 or maintenance("device.generator") != 100:
		fail("At four power only the working pump may incur shift wear")
		return
	var after_low := Last100RunState.room_devices.duplicate(true)
	if Last100RunState.advance_android_day(1).ok or Last100RunState.room_devices != after_low:
		fail("A duplicate day must not add wear")
		return
	for power in [3, 5, 6, 7]:
		setup(4)
		Last100RunState.set_ventilation_operator("p0")
		Last100RunState.set_water_treatment_operator("p1")
		Last100RunState.survival_chips.power = power
		var limited := Last100RunState.advance_android_day(1)
		var expected_vent := 82 if power >= 5 else 100
		var expected_pump := 84 if power >= 7 else 100
		if not limited.ok or maintenance("device.vent-heater") != expected_vent or maintenance("device.water-pumps") != expected_pump:
			fail("Only actually supplied shifts may wear at starting power %d" % power)
			return
	setup(5)
	if not Last100RunState.set_ventilation_operator("p0") or not Last100RunState.set_water_treatment_operator("p1"):
		fail("Could not assign the five-person crew")
		return
	Last100RunState.survival_chips.power = 200
	for index in range(5):
		var vent_pre := maintenance("device.vent-heater")
		var water_pre := maintenance("device.water-pumps")
		var result := Last100RunState.advance_android_day(index + 1)
		if not result.ok:
			fail("An eligible day must commit")
			return
		if not result.shift.active or maintenance("device.vent-heater") != vent_pre - 18:
			fail("Every productive air shift must cost exactly 18 condition")
			return
		if not result.waterShift.active or maintenance("device.water-pumps") != water_pre - 16:
			fail("Every productive water shift must cost exactly 16 condition")
			return
		if maintenance("device.generator") != 100:
			fail("Generator must not wear without its own productive use")
			return
		var vent_fire: bool = bool(Last100RunState.room_devices.devices["device.vent-heater"].onFire)
		var pump_fire: bool = bool(Last100RunState.room_devices.devices["device.water-pumps"].onFire)
		if index < 4 and (vent_fire or pump_fire):
			fail("Fresh devices should not ignite before the fifth continuous shift")
			return
		if index == 4 and (not vent_fire or not pump_fire or maintenance("device.vent-heater") != 10 or maintenance("device.water-pumps") != 20):
			fail("Both devices must ignite on the fifth shift at condition 10 and 20")
			return
		if result.shift.active and (result.shift.airProduced != 8 or result.shortages.air != 0):
			fail("Five crew must receive the real air output and demand")
			return
		if result.waterShift.active and result.waterShift.waterProduced != 8:
			fail("Working water shift must preserve production")
			return
		if not Last100RunState.load_from_disk():
			fail("Daily wear must persist")
			return
	setup(4)
	Last100RunState.set_ventilation_operator("p0")
	Last100RunState.set_water_treatment_operator("p1")
	var before_failure := Last100RunState.room_devices.duplicate(true)
	var chips_before_failure := Last100RunState.survival_chips.duplicate(true)
	var flags_before_failure := Last100RunState.flags.duplicate(true)
	var disk_before_failure := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force an isolated day save error")
		return
	var failed := Last100RunState.advance_android_day(1)
	if failed.ok or failed.reason != "save-failed" or Last100RunState.day != 1 or Last100RunState.room_devices != before_failure or Last100RunState.survival_chips != chips_before_failure or Last100RunState.flags != flags_before_failure or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before_failure:
		fail("Failed save must roll back productive wear and resources")
		return
	DirAccess.remove_absolute(temp)
	setup(4)
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.room_devices.devices["device.vent-heater"].maintenance = 12
	if not Last100RunState.set_ventilation_operator("p0"):
		fail("Could not staff a legacy burning vent")
		return
	var fire := Last100RunState.advance_android_day(1)
	if not fire.ok or fire.shift.active or fire.shift.blocker != "fire" or not Last100RunState.room_devices.devices["device.vent-heater"].onFire or maintenance("device.vent-heater") != 0:
		fail("Existing fire must remain visible and block the shift")
		return
	setup(4)
	Last100RunState.advance_day(1, {"consume_chips":false})
	if maintenance("device.generator") != 68 or maintenance("device.water-pumps") != 78 or maintenance("device.vent-heater") != 74:
		fail("Desktop legacy day-device ticking must remain unchanged")
		return
	print("PASS vacant/blocked/working shifts, five days, 4/5 crew, duplicate, save failure, existing fire, reload and desktop")
	quit(0)
