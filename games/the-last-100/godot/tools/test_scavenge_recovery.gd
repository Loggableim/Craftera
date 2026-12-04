extends SceneTree
## Run with a fresh isolated Godot profile.
const V2 := preload("res://scripts/scavenge_sweep_rules_v2.gd")
const STATE := preload("res://scripts/run_state.gd")

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _save_failure() -> bool:
	return false

func _full_replay() -> Dictionary:
	var state := V2.create_game("11")
	for step in range(8):
		var spawn := V2.current_spawn(state)
		var input := {"type": "pass", "step": step} if spawn.kind == "hazard" else {"type": "sweep", "step": step, "lane": spawn.lane}
		if step == 0:
			input = {"type": "risk", "step": step, "lane": spawn.lane}
		state = V2.apply_input(state, input)
	return state

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated profile.")
		return
	STATE.ensure_loaded()
	var before_food := STATE.material_amount("food")
	var before_parts := STATE.material_amount("spare-parts")
	var baseline := _full_replay()
	var expected := V2.finish(baseline)
	# Remaining checks use the RunState recovery API.
	var opened: Dictionary = STATE.begin_scavenge_run("resume-A", "11")
	if not opened.get("ok", false) or STATE.find_open_scavenge_run().get("runId") != "resume-A":
		_fail("A newly opened run must be discoverable.")
		return
	for step in range(3):
		var written: Dictionary = STATE.append_scavenge_input("resume-A", baseline.inputs[step])
		if not written.get("ok", false) or int((written.get("state", {}) as Dictionary).get("step", -1)) != step + 1:
			_fail("A legal move must be saved and return its replayed state.")
			return
	var prior_receipt := STATE.get_scavenge_receipt("resume-A")
	var prior_save := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var failed: Dictionary = STATE.append_scavenge_input("resume-A", baseline.inputs[3], _save_failure)
	if failed.get("ok", true) or STATE.get_scavenge_receipt("resume-A") != prior_receipt or FileAccess.get_file_as_string(STATE.SAVE_PATH) != prior_save:
		_fail("A failed input save must leave the journal and saved bytes unchanged.")
		return
	# Also force an actual file-open failure in the isolated user profile.
	var temp_path := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Could not create save-failure fixture.")
		return
	var disk_failed: Dictionary = STATE.append_scavenge_input("resume-A", baseline.inputs[3])
	var cleanup := DirAccess.remove_absolute(temp_path)
	if cleanup != OK or disk_failed.get("ok", true) or STATE.get_scavenge_receipt("resume-A") != prior_receipt or FileAccess.get_file_as_string(STATE.SAVE_PATH) != prior_save:
		_fail("An actual step I/O failure must preserve its journal and save.")
		return
	if STATE.material_amount("food") != before_food or STATE.material_amount("spare-parts") != before_parts:
		_fail("Incomplete runs must not pay loot.")
		return
	STATE.reset()
	if not STATE.load_from_disk():
		_fail("Saved open expedition must reload.")
		return
	var resumed: Dictionary = STATE.resume_scavenge_run("resume-A")
	if not resumed.get("ok", false):
		_fail("A persisted open expedition must resume.")
		return
	var resumed_state: Dictionary = resumed.get("state", {})
	if int(resumed_state.get("step", -1)) != 3 or int(resumed_state.get("toolsRemaining", -1)) != 1:
		_fail("Resume must reconstruct moves and the consumed tool charge.")
		return
	for step in range(3, 8):
		var written: Dictionary = STATE.append_scavenge_input("resume-A", baseline.inputs[step])
		if not written.get("ok", false):
			_fail("Resumed legal moves must save.")
			return
		resumed_state = written.get("state", {})
	# Simulate a process restart after the eighth input but before terminal commit.
	STATE.reset()
	if not STATE.load_from_disk():
		_fail("A fully entered open run must reload before terminal commit.")
		return
	resumed = STATE.resume_scavenge_run("resume-A")
	if not resumed.get("ok", false):
		_fail("The eighth saved move must be recoverable before award.")
		return
	resumed_state = resumed.get("state", {})
	if int(resumed_state.get("step", -1)) != 8:
		_fail("Recovery must retain the terminal move.")
		return
	var resumed_result := V2.finish(resumed_state)
	if resumed_result.get("resultDigest") != expected.get("resultDigest") or resumed_result.get("transcriptDigest") != expected.get("transcriptDigest"):
		_fail("The resumed run must have the uninterrupted run's digests.")
		return
	var paid: Dictionary = STATE.commit_scavenge_run("resume-A", resumed_result, resumed_state.inputs)
	if not paid.get("ok", false) or paid.get("duplicate", true):
		_fail("A complete resumed run must commit once.")
		return
	var food_after := STATE.material_amount("food")
	var parts_after := STATE.material_amount("spare-parts")
	var duplicate: Dictionary = STATE.commit_scavenge_run("resume-A", resumed_result, resumed_state.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or STATE.material_amount("food") != food_after or STATE.material_amount("spare-parts") != parts_after:
		_fail("Retry of a terminal run must not pay twice.")
		return
	if not STATE.find_open_scavenge_run().is_empty():
		_fail("A terminal run cannot remain open.")
		return
	if not STATE.begin_scavenge_run("cancel-B", "11").get("ok", false):
		_fail("A new run after completion must start.")
		return
	if not STATE.append_scavenge_input("cancel-B", baseline.inputs[0]).get("ok", false):
		_fail("A run for cancellation must accept a move.")
		return
	prior_receipt = STATE.get_scavenge_receipt("cancel-B")
	prior_save = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	if STATE.cancel_scavenge_run("cancel-B", _save_failure).get("ok", true) or STATE.get_scavenge_receipt("cancel-B") != prior_receipt or FileAccess.get_file_as_string(STATE.SAVE_PATH) != prior_save:
		_fail("A failed cancellation must preserve the open run.")
		return
	if not STATE.cancel_scavenge_run("cancel-B").get("ok", false):
		_fail("Explicit cancellation must persist.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or not STATE.find_open_scavenge_run().is_empty() or STATE.get_scavenge_receipt("cancel-B").get("status") != "cancelled":
		_fail("Cancelled run must remain cancelled after reload.")
		return
	if STATE.material_amount("food") != food_after or STATE.material_amount("spare-parts") != parts_after or STATE.resume_scavenge_run("cancel-B").get("ok", true):
		_fail("Cancellation must not award loot or resume.")
		return
	if STATE.append_scavenge_input("cancel-B", baseline.inputs[1]).get("ok", true) or STATE.commit_scavenge_run("cancel-B", expected, baseline.inputs).get("ok", true):
		_fail("Cancelled runs cannot accept moves or pay.")
		return
	print("PASS: saved steps, save-failure rollback, resume parity, cancellation and exactly-once terminal award")
	quit(0)
