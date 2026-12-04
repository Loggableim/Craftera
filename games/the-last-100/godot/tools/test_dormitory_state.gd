extends SceneTree
## Use a fresh, isolated APPDATA profile.
const STATE := preload("res://scripts/run_state.gd")
const SAVE := "user://last100_run_state.json"

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(SAVE):
		_fail("Use an isolated Godot profile.")
		return
	var state: Variant = STATE
	if not state.has_method("dormitory_state") or not state.has_method("set_dormitory_bed") or not state.has_method("upgrade_dormitory"):
		_fail("Dormitory state, bed assignment and upgrade API must exist.")
		return
	Last100RunState.ensure_loaded()
	var initial: Dictionary = state.call("dormitory_state")
	if initial.get("capacity") != 4 or initial.get("upgraded") != false or initial.get("beds") != ["", "", "", ""]:
		_fail("A new or legacy run starts with four unassigned beds.")
		return
	var crew := [
		{"id": "a", "displayName": "Ash"},
		{"id": "b", "displayName": "Mira"},
		{"id": "c", "displayName": "Rook"},
		{"id": "d", "displayName": "Holt"},
		{"id": "e", "displayName": "Ivy"},
		{"id": "f", "displayName": "Reed"},
	]
	Last100RunState.set_crew_roster(crew)
	var before_roster := Last100RunState.get_crew_roster()
	if bool(state.call("set_dormitory_bed", -1, "a")) or bool(state.call("set_dormitory_bed", 4, "a")) or bool(state.call("set_dormitory_bed", 0, "missing")):
		_fail("Invalid slots and unknown IDs must be rejected.")
		return
	if not bool(state.call("set_dormitory_bed", 0, "a")) or not bool(state.call("set_dormitory_bed", 1, "b")):
		_fail("Known residents must be assignable.")
		return
	if not bool(state.call("set_dormitory_bed", 2, "a")):
		_fail("Assigning an occupied resident to another bed must move them.")
		return
	var current: Dictionary = state.call("dormitory_state")
	if current.get("beds") != ["", "b", "a", ""]:
		_fail("A resident must occupy at most one bed.")
		return
	if not bool(state.call("set_dormitory_bed", 1, "")):
		_fail("An assignment can be cleared.")
		return
	Last100RunState.set_materials({"wood": 3, "metal": 2})
	if bool(state.call("upgrade_dormitory")) or Last100RunState.material_amount("wood") != 3 or Last100RunState.material_amount("metal") != 2:
		_fail("Upgrade with missing wood must not spend any material.")
		return
	Last100RunState.set_materials({"wood": 4, "metal": 2})
	if not bool(state.call("upgrade_dormitory")):
		_fail("Exact materials must unlock the upgrade.")
		return
	current = state.call("dormitory_state")
	if current.get("capacity") != 6 or current.get("upgraded") != true or current.get("beds") != ["", "", "a", "", "", ""] or Last100RunState.material_amount("wood") != 0 or Last100RunState.material_amount("metal") != 0:
		_fail("Upgrade must add two empty beds and spend exactly 4 wood + 2 metal.")
		return
	if bool(state.call("upgrade_dormitory")) or Last100RunState.get_crew_roster() != before_roster:
		_fail("Repeated upgrade must be rejected and never create residents.")
		return
	if not bool(state.call("set_dormitory_bed", 5, "f")):
		_fail("The sixth bed must accept an existing resident.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		_fail("Dormitory save must load.")
		return
	current = state.call("dormitory_state")
	if current.get("capacity") != 6 or current.get("beds")[2] != "a" or current.get("beds")[5] != "f":
		_fail("Upgrade and assignments must survive save and reload.")
		return
	var renamed := Last100RunState.get_crew_roster()
	renamed[0]["displayName"] = "Ash renamed"
	Last100RunState.set_crew_roster(renamed)
	if (state.call("dormitory_state") as Dictionary).get("beds")[2] != "a":
		_fail("Renaming the same ID must retain its bed.")
		return
	var reduced := Last100RunState.get_crew_roster()
	reduced.remove_at(0)
	Last100RunState.set_crew_roster(reduced)
	if (state.call("dormitory_state") as Dictionary).get("beds")[2] != "":
		_fail("Removing an ID must clear its assignment.")
		return
	Last100RunState.set_crew_roster(crew, false)
	current = state.call("dormitory_state")
	for bed in current.get("beds"):
		if bed != "":
			_fail("Replacing a preset must clear all assignments, even reused IDs.")
			return
	if not bool(state.call("set_dormitory_bed", 5, "f")):
		_fail("The resident must be assigned before testing direct removal.")
		return
	var failure_path := ProjectSettings.globalize_path(SAVE + ".tmp")
	if DirAccess.make_dir_absolute(failure_path) != OK:
		_fail("Cannot make isolated remove failure fixture.")
		return
	var removed_on_failure := Last100RunState.remove_bewohner("f")
	var failure_cleanup := DirAccess.remove_absolute(failure_path)
	if removed_on_failure or failure_cleanup != OK or (state.call("dormitory_state") as Dictionary).get("beds")[5] != "f" or Last100RunState.get_crew_roster().size() != 6:
		_fail("Failed removal must restore the resident and bed together.")
		return
	if not Last100RunState.remove_bewohner("f") or (state.call("dormitory_state") as Dictionary).get("beds")[5] != "":
		_fail("Direct removal must clear the resident's assignment.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or (state.call("dormitory_state") as Dictionary).get("beds")[5] != "" or Last100RunState.get_crew_roster().size() != 5:
		_fail("Direct removal and cleared bed must persist together.")
		return
	var duplicates := [{"id": "dup", "displayName": "One"}, {"id": "dup", "displayName": "Two"}]
	Last100RunState.set_crew_roster(duplicates)
	if bool(state.call("set_dormitory_bed", 0, "dup")):
		_fail("Duplicate resident IDs must not be assigned.")
		return
	Last100RunState.set_crew_roster(crew, false)
	var temp_path := ProjectSettings.globalize_path(SAVE + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Cannot make isolated save failure fixture.")
		return
	var prior: Dictionary = state.call("dormitory_state")
	var assigned := bool(state.call("set_dormitory_bed", 0, "a"))
	var remove_result := DirAccess.remove_absolute(temp_path)
	if assigned or remove_result != OK or state.call("dormitory_state") != prior:
		_fail("A failed assignment save must roll back in memory.")
		return
	Last100RunState.reset()
	Last100RunState.set_crew_roster(crew)
	Last100RunState.set_materials({"wood": 4, "metal": 2})
	prior = state.call("dormitory_state")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Cannot make second isolated save failure fixture.")
		return
	var upgraded := bool(state.call("upgrade_dormitory"))
	remove_result = DirAccess.remove_absolute(temp_path)
	if upgraded or remove_result != OK or state.call("dormitory_state") != prior or Last100RunState.material_amount("wood") != 4 or Last100RunState.material_amount("metal") != 2:
		_fail("A failed upgrade save must roll back capacity and materials.")
		return
	Last100RunState.set_crew_roster([{"id": "bewohner.1", "displayName": "Original"}], false)
	if not bool(state.call("set_dormitory_bed", 0, "bewohner.1")):
		_fail("Original resident must be assigned for replacement test.")
		return
	Last100RunState.set_crew_roster([{"id": "", "displayName": "Replacement"}], true)
	if (state.call("dormitory_state") as Dictionary).get("beds")[0] != "":
		_fail("Automatically generated replacement IDs must not inherit an older resident's bed.")
		return
	Last100RunState.set_crew_roster([{"id": "bewohner.1", "displayName": "Original"}], false)
	if not bool(state.call("set_dormitory_bed", 0, "bewohner.1")) or not Last100RunState.remove_bewohner("bewohner.1"):
		_fail("Assigned resident must be removable.")
		return
	Last100RunState.upsert_bewohner({"id": "bewohner.1", "displayName": "New hire"})
	if (state.call("dormitory_state") as Dictionary).get("beds")[0] != "":
		_fail("A new hire reusing a removed ID must not inherit its old bed.")
		return
	var legacy := FileAccess.open(SAVE, FileAccess.WRITE)
	if legacy == null:
		_fail("Cannot create isolated legacy fixture.")
		return
	legacy.store_string(JSON.stringify({"schemaVersion": 1, "crewRoster": [{"id": "legacy", "displayName": "Old"}], "materials": {}, "flags": {}}))
	legacy.close()
	Last100RunState.reset()
	if not Last100RunState.load_from_disk():
		_fail("Legacy save must load.")
		return
	current = state.call("dormitory_state")
	if current.get("capacity") != 4 or current.get("beds") != ["", "", "", ""] or Last100RunState.get_crew_roster().size() != 1:
		_fail("A legacy save must default to four empty beds without changing its crew.")
		return
	print("PASS: dormitory assignment, upgrade, identity, persistence and rollback")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
