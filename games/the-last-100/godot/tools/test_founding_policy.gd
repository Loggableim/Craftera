extends SceneTree
## Run only under an empty isolated Godot APPDATA profile.
const STATE := preload("res://scripts/run_state.gd")
const SAVE := "user://last100_run_state.json"

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(SAVE):
		_fail("Use an empty isolated Godot profile.")
		return
	Last100RunState.ensure_loaded()
	var state: Variant = STATE
	var before := Last100RunState.get_survival_chips()
	var no_leader: Dictionary = state.call("commit_founding_policy")
	if bool(no_leader.get("ok", false)) or Last100RunState.get_survival_chips() != before:
		_fail("A new run without a leader must not spend or grant anything.")
		return

	_set_people("repair")
	Last100RunState.add_item_instance(Last100RoomDevices.extinguisher_item_stub())
	var stock := Last100RunState.item_instances.duplicate(true)
	var first: Dictionary = state.call("commit_founding_policy")
	if not bool(first.get("ok", false)) or Last100RunState.get_survival_chips()["food"] != 14 \
			or Last100RunState.get_survival_chips()["power"] != 72 \
			or Last100RunState.material_amount("spare-parts") != 1 \
			or Last100RunState.item_instances != stock:
		_fail("Repair leadership must spend two food and add exactly one spare part, preserving items.")
		return
	var again: Dictionary = state.call("commit_founding_policy")
	if not bool(again.get("ok", false)) or Last100RunState.material_amount("spare-parts") != 1 \
			or Last100RunState.get_survival_chips()["food"] != 14:
		_fail("Repeated confirmation must not grant or charge twice.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.material_amount("spare-parts") != 1 \
			or Last100RunState.get_survival_chips()["food"] != 14 or not Last100RunState.has_extinguisher_item() or Last100RunState.item_instances.size() != 1:
		_fail("Repair package and inventory must survive save and reload.")
		return
	if not Last100RunState.set_crew_leader("b"):
		_fail("Could not save the second crew member as leader.")
		return
	state.call("commit_founding_policy")
	if Last100RunState.get_survival_chips()["food"] != 14 or Last100RunState.get_survival_chips()["power"] != 72 or Last100RunState.material_amount("spare-parts") != 1:
		_fail("Changing the leader after confirmation must not grant a second package.")
		return
	var repair_day_transition := Last100RunState.advance_android_day(1)
	var repair_day := Last100RunState.get_survival_chips()
	if not repair_day_transition.get("ok", false) or not Last100RunState.load_from_disk() \
			or Last100RunState.day != 2 or Last100RunState.ventilation_state().lastDay.get("day") != 2 \
			or Last100RunState.get_survival_chips() != repair_day:
		_fail("The confirmed Android day and its stock changes must survive reload.")
		return
	if repair_day["food"] != 10 or repair_day["water"] != 12 or repair_day["power"] != 70:
		_fail("First-day consumption must follow the committed repair package.")
		return

	Last100RunState.reset()
	Last100RunState.flags["founding-policy-v1"] = {"status": "pending"}
	_set_people("scavenge")
	var supply: Dictionary = state.call("commit_founding_policy")
	if not bool(supply.get("ok", false)) or Last100RunState.get_survival_chips()["food"] != 18 \
			or Last100RunState.get_survival_chips()["power"] != 70 \
			or Last100RunState.material_amount("spare-parts") != 0:
		_fail("Supply leadership must add two food and spend two power.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.get_survival_chips()["food"] != 18 \
			or Last100RunState.get_survival_chips()["power"] != 70:
		_fail("Supply package must survive reload.")
		return

	var day_chips_transition := Last100RunState.advance_android_day(1)
	var day_chips := Last100RunState.get_survival_chips()
	if not day_chips_transition.get("ok", false) or not Last100RunState.load_from_disk() \
			or Last100RunState.day != 2 or Last100RunState.ventilation_state().lastDay.get("day") != 2 \
			or Last100RunState.get_survival_chips() != day_chips:
		_fail("The confirmed Android day and its stock changes must survive reload.")
		return
	if day_chips["food"] != 14 or day_chips["water"] != 12 or day_chips["power"] != 68:
		_fail("First-day consumption must follow the committed supply package.")
		return

	Last100RunState.reset()
	Last100RunState.flags["founding-policy-v1"] = {"status": "pending"}
	_set_people("repair")
	Last100RunState.survival_chips["food"] = 1
	before = Last100RunState.get_survival_chips()
	var no_food: Dictionary = state.call("commit_founding_policy")
	if bool(no_food.get("ok", false)) or Last100RunState.get_survival_chips() != before \
			or Last100RunState.material_amount("spare-parts") != 0:
		_fail("Insufficient food must not issue parts or charge anything.")
		return

	Last100RunState.reset()
	Last100RunState.flags["founding-policy-v1"] = {"status": "pending"}
	_set_people("scavenge")
	Last100RunState.survival_chips["power"] = 1
	before = Last100RunState.get_survival_chips()
	var blocked: Dictionary = state.call("commit_founding_policy")
	if bool(blocked.get("ok", false)) or Last100RunState.get_survival_chips() != before \
			or Last100RunState.material_amount("spare-parts") != 0:
		_fail("Insufficient power must block confirmation without partial changes.")
		return

	Last100RunState.reset()
	Last100RunState.flags["founding-policy-v1"] = {"status": "pending"}
	_set_people("repair")
	before = Last100RunState.get_survival_chips()
	var before_seeded := Last100RunState.survival_chips_seeded
	var temp_path := ProjectSettings.globalize_path(SAVE + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Could not create isolated save-failure fixture.")
		return
	var save_failed: Dictionary = state.call("commit_founding_policy")
	var remove_result := DirAccess.remove_absolute(temp_path)
	if remove_result != OK or bool(save_failed.get("ok", false)) 			or Last100RunState.get_survival_chips() != before 			or Last100RunState.material_amount("spare-parts") != 0 			or Last100RunState.survival_chips_seeded != before_seeded 			or Last100RunState.flags.get("founding-policy-v1", {}).get("status") != "pending":
		_fail("Failed save must roll back chips, parts, seeding and commitment.")
		return

	var legacy := FileAccess.open(SAVE, FileAccess.WRITE)
	if legacy == null:
		_fail("Cannot create isolated legacy fixture.")
		return
	legacy.store_string(JSON.stringify({"schemaVersion": 1, "crewRoster": [{"id":"old","displayName":"Old","roleTag":"repair"}], "crewLeaderId":"old", "day": 7, "survivalChips":{"food":9,"water":8,"air":0,"power":30,"gold":0}, "survivalChipsSeeded":true, "flags":{}}))
	legacy.close()
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		_fail("Legacy save must load.")
		return
	before = Last100RunState.get_survival_chips()
	var legacy_result: Dictionary = state.call("commit_founding_policy")
	if not bool(legacy_result.get("ok", false)) or Last100RunState.get_survival_chips() != before \
			or Last100RunState.material_amount("spare-parts") != 0:
		_fail("Existing saves without the marker must not receive retroactive packages.")
		return
	print("PASS: both packages, first day, repeat, reload, leader change, missing resources, failed-save rollback, legacy and inventory.")
	quit(0)

func _set_people(role: String) -> void:
	Last100RunState.crew_roster = [{"id":"lead","displayName":"Lead","roleTag":role}, {"id":"b","displayName":"B","roleTag":"scavenge"}, {"id":"c","displayName":"C","roleTag":"scavenge"}, {"id":"d","displayName":"D","roleTag":"scavenge"}]
	Last100RunState.crew_leader_id = "lead"

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
