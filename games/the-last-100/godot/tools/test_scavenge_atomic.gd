extends SceneTree
## Run with a fresh isolated APPDATA profile; this test deliberately writes user://.
const V2 := preload("res://scripts/scavenge_sweep_rules_v2.gd")
const STATE := preload("res://scripts/run_state.gd")

func _initialize() -> void:
	call_deferred("_run")

func _snapshot() -> Dictionary:
	return {
		"runs": STATE.scavenge_runs.duplicate(true),
		"materials": STATE.materials.duplicate(true),
		"items": STATE.item_instances.duplicate(true),
		"devices": STATE.room_devices.duplicate(true),
		"chips": STATE.survival_chips.duplicate(true),
		"seeded": STATE.survival_chips_seeded,
		"lastMats": STATE.last_mats_gained.duplicate(true),
		"lastChips": STATE.last_chip_deltas.duplicate(true),
		"streak": STATE.streak,
		"best": STATE.best_streak,
		"goals": STATE.goals_completed.duplicate(true),
		"rotation": STATE.goals_rotation,
		"flags": STATE.flags.duplicate(true),
		"morale": STATE.morale,
		"goalToast": Last100PresentationGoals.pending_toast,
		"goalPulse": Last100PresentationGoals.pending_pulse,
	}

func _file_text() -> String:
	return FileAccess.get_file_as_string(STATE.SAVE_PATH)

func _failure() -> bool:
	return false

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated Godot profile.")
		return
	# Pre-journal save is read without a write or an inferred payout.
	var legacy := '{"schemaVersion":1,"materials":{"food":9},"streak":3}'
	var f := FileAccess.open(STATE.SAVE_PATH, FileAccess.WRITE)
	if f == null:
		_fail("Unable to create isolated legacy fixture.")
		return
	f.store_string(legacy)
	f.close()
	STATE.reset()
	if not STATE.load_from_disk() or STATE.material_amount("food") != 9 or _file_text() != legacy:
		_fail("Loading a legacy save must preserve the file and existing stock.")
		return
	var run := V2.create_game("11")
	for step in range(8):
		var spawn := V2.current_spawn(run)
		var input := {"type": "pass", "step": step} if spawn.kind == "hazard" else {"type": "sweep", "step": step, "lane": spawn.lane}
		run = V2.apply_input(run, input)
	var result := V2.finish(run)
	if int(result.score) != 80:
		_fail("Expected the seed-11 score-80 fixture.")
		return
	var before := _snapshot()
	var bytes_before := _file_text()
	var fail_begin: Dictionary = STATE.begin_scavenge_run("failed-begin", "11", _failure)
	if fail_begin.get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("Failed start must leave memory and save exactly unchanged.")
		return
	# Exercise the real failed open/write path as well as the deterministic seam.
	var temp_path := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Could not create isolated save failure fixture.")
		return
	var disk_failure: Dictionary = STATE.begin_scavenge_run("failed-disk", "11")
	var cleanup := DirAccess.remove_absolute(temp_path)
	if cleanup != OK or disk_failure.get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("Real save failure must leave memory and save exactly unchanged.")
		return
	var opened: Dictionary = STATE.begin_scavenge_run("run-A", "11")
	if not opened.get("ok", false) or opened.get("duplicate", true) or STATE.get_scavenge_receipt("run-A").get("status") != "open":
		_fail("A run must durably reserve a new ID.")
		return
	var incomplete: Array = run.inputs.slice(0, 7)
	before = _snapshot()
	bytes_before = _file_text()
	if STATE.commit_scavenge_run("run-A", result, incomplete).get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("An incomplete run must never pay or change state.")
		return
	if STATE.begin_scavenge_run("run-A", "12").get("ok", true):
		_fail("An existing run ID must reject a different seed.")
		return
	for input in run.inputs:
		if not STATE.append_scavenge_input("run-A", input).get("ok", false):
			_fail("The completed test run must persist each input before committing.")
			return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.get_scavenge_receipt("run-A").get("status") != "open":
		_fail("The open ID must survive restart.")
		return
	STATE.ensure_survival_chips()
	STATE.survival_chips.power = 19
	STATE.survival_chips_seeded = true
	if not STATE.save():
		_fail("Could not save pre-commit power fixture.")
		return
	STATE.last_mats_gained = {"wood": 17}
	STATE.last_chip_deltas = {"water": -3}
	Last100PresentationGoals.pending_toast = "old message"
	Last100PresentationGoals.pending_pulse = true
	before = _snapshot()
	bytes_before = _file_text()
	var failed: Dictionary = STATE.commit_scavenge_run("run-A", result, run.inputs, _failure)
	if failed.get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("Failed commit must roll back all persisted and transient state and leave save bytes unchanged.")
		return
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Could not create commit failure fixture.")
		return
	var disk_commit: Dictionary = STATE.commit_scavenge_run("run-A", result, run.inputs)
	cleanup = DirAccess.remove_absolute(temp_path)
	if cleanup != OK or disk_commit.get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("Actual commit I/O failure must restore the complete prestate.")
		return
	var committed: Dictionary = STATE.commit_scavenge_run("run-A", result, run.inputs)
	if not committed.get("ok", false) or committed.get("duplicate", true) or STATE.material_amount("food") != 11 or STATE.material_amount("spare-parts") != 2 or STATE.streak != 4:
		_fail("A successful run must award score-80 loot and streak once.")
		return
	var applied: Dictionary = STATE.get_scavenge_receipt("run-A")
	if applied.get("chipDeltas", {}) != {"food": 2, "power": 2} or STATE.get_survival_chips().power != 21:
		_fail("Receipt must persist actual pre/post deltas, not earlier transient changes.")
		return
	if STATE.get_scavenge_receipt("run-A").get("status") != "local_applied":
		_fail("Award and terminal receipt must be committed together.")
		return
	var after := _snapshot()
	bytes_before = _file_text()
	var duplicate: Dictionary = STATE.commit_scavenge_run("run-A", result, run.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or _snapshot() != after or _file_text() != bytes_before:
		_fail("A duplicate completion must not modify memory or save.")
		return
	var forged := result.duplicate(true)
	forged["rewards"] = []
	if STATE.commit_scavenge_run("run-A", forged, run.inputs).get("ok", true):
		_fail("A repeated ID with different rewards must be rejected.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.get_scavenge_receipt("run-A").get("status") != "local_applied":
		_fail("The terminal receipt must survive reload.")
		return
	duplicate = STATE.commit_scavenge_run("run-A", result, run.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or STATE.material_amount("food") != 11:
		_fail("The same ID cannot pay again after reload.")
		return
	var loaded_receipt: Dictionary = STATE.get_scavenge_receipt("run-A")
	var loaded_deltas: Dictionary = loaded_receipt.get("chipDeltas", {})
	if loaded_deltas.size() != 2 or int(loaded_deltas.get("food", 0)) != 2 or int(loaded_deltas.get("power", 0)) != 2:
		_fail("Actual chip deltas must survive reload and duplicate completion: %s" % loaded_deltas)
		return
	var replay_loaded: Dictionary = STATE.commit_scavenge_run("run-A", loaded_receipt.result, loaded_receipt.inputs)
	if not replay_loaded.get("ok", false) or not replay_loaded.get("duplicate", false) or STATE.material_amount("food") != 11:
		_fail("A replay of the persisted receipt must be an idempotent success.")
		return
	# Older terminal receipts have no historical chip delta; duplicate must not invent one.
	STATE.scavenge_runs["run-A"].erase("chipDeltas")
	if not STATE.save() or not STATE.load_from_disk():
		_fail("Could not load legacy terminal receipt fixture.")
		return
	before = _snapshot()
	bytes_before = _file_text()
	var old_duplicate: Dictionary = STATE.commit_scavenge_run("run-A", result, run.inputs)
	if not old_duplicate.get("duplicate", false) or old_duplicate.receipt.has("chipDeltas") or _snapshot() != before or _file_text() != bytes_before:
		_fail("Legacy duplicate must stay unchanged and never invent a delta.")
		return
	if not STATE.begin_scavenge_run("run-B", "11").get("ok", false):
		_fail("A distinct new run with the same seed must start.")
		return
	for input in run.inputs:
		if not STATE.append_scavenge_input("run-B", input).get("ok", false):
			_fail("A second run must persist its inputs.")
			return
	# Exercise the unseeded pre-state and rollback without counting default reserves as gains.
	STATE.survival_chips = {}
	STATE.survival_chips_seeded = false
	before = _snapshot()
	bytes_before = _file_text()
	if STATE.commit_scavenge_run("run-B", result, run.inputs, _failure).get("ok", true) or _snapshot() != before or _file_text() != bytes_before:
		_fail("Failed commit must restore an unseeded empty chip state.")
		return
	var second: Dictionary = STATE.commit_scavenge_run("run-B", result, run.inputs)
	if not second.get("ok", false) or second.receipt.get("chipDeltas", {}) != {"food": 2, "power": 2}:
		_fail("A distinct run must count gains only, not seeded defaults.")
		return
	if STATE.material_amount("food") != 13 or STATE.material_amount("spare-parts") != 4:
		_fail("Two separate runs with the same replay must each grant once.")
		return
	print("PASS: migration, atomic rollback, persisted receipt, duplicate rejection and distinct same-seed runs")
	quit(0)
