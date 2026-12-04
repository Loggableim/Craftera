extends SceneTree
## Run with a fresh isolated APPDATA profile. This probe writes only user://.
const RULES := preload("res://scripts/ruin_crawl_rules.gd")
const STATE := preload("res://scripts/run_state.gd")
const DEMO := preload("res://scripts/scavenge_demo_state.gd")

func _initialize() -> void:
	call_deferred("_run")

func _snapshot() -> Dictionary:
	return {
		"runs": STATE.ruin_runs.duplicate(true),
		"materials": STATE.materials.duplicate(true), "items": STATE.item_instances.duplicate(true),
		"devices": STATE.room_devices.duplicate(true), "flags": STATE.flags.duplicate(true),
		"chips": STATE.survival_chips.duplicate(true), "seeded": STATE.survival_chips_seeded,
		"lastMats": STATE.last_mats_gained.duplicate(true), "lastChips": STATE.last_chip_deltas.duplicate(true),
		"streak": STATE.streak, "best": STATE.best_streak, "morale": STATE.morale, "attraction": STATE.attraction,
		"goals": STATE.goals_completed.duplicate(true), "rotation": STATE.goals_rotation,
		"goalToast": Last100PresentationGoals.pending_toast, "goalPulse": Last100PresentationGoals.pending_pulse,
		"demoResult": DEMO.last_result.duplicate(true), "demoHas": DEMO.has_result,
		"demoFood": DEMO.presentation_food_bonus, "demoScrap": DEMO.presentation_scrap_bonus,
		"demoFuel": DEMO.presentation_fuel_bonus, "demoKernel": DEMO.last_applied_to_kernel,
		"demoKernelId": DEMO.last_kernel_minigame_id, "demoKernelRewards": DEMO.last_kernel_rewards.duplicate(true),
	}

func _failure() -> bool:
	return false

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated Godot profile.")
		return
	var legacy := '{"schemaVersion":1,"materials":{"food":9},"streak":3}'
	var file := FileAccess.open(STATE.SAVE_PATH, FileAccess.WRITE)
	if file == null:
		_fail("Could not create legacy fixture.")
		return
	file.store_string(legacy)
	file.close()
	STATE.reset()
	if not STATE.load_from_disk() or STATE.material_amount("food") != 9 or FileAccess.get_file_as_string(STATE.SAVE_PATH) != legacy:
		_fail("Legacy save must load without migration or payout.")
		return
	var run := RULES.create_game("11")
	var actions := ["enter", "enter", "enter", "skip", "enter", "enter"]
	for step in range(actions.size()):
		run = RULES.apply_input(run, {"type": actions[step], "step": step, "site": step})
	var result := RULES.finish(run)
	if result.score != 80 or result.transcriptDigest != "46b82732" or result.resultDigest != "62c90943" or result.itemDrops.size() != 2:
		_fail("Seed-11 score-80 legacy golden or deterministic drops changed.")
		return
	var before := _snapshot()
	var bytes_before := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var failed_begin: Dictionary = STATE.begin_ruin_run("failed", "11", _failure)
	if failed_begin.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed start must preserve complete memory and save bytes.")
		return
	var opened: Dictionary = STATE.begin_ruin_run("ruin-A", "11")
	if not opened.get("ok", false) or opened.get("duplicate", true) or STATE.get_ruin_receipt("ruin-A").get("status") != "open":
		_fail("A run must reserve its own persistent identity.")
		return
	before = _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	if STATE.commit_ruin_run("ruin-A", result, run.inputs.slice(0, 5)).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Incomplete inputs must not pay or alter state.")
		return
	if STATE.begin_ruin_run("ruin-A", "12").get("ok", true):
		_fail("An existing run ID must reject a different seed.")
		return
	STATE.ensure_survival_chips()
	STATE.survival_chips.power = 19
	STATE.survival_chips_seeded = true
	if not STATE.save():
		_fail("Could not save pre-commit fixture.")
		return
	STATE.last_mats_gained = {"wood": 17}
	STATE.last_chip_deltas = {"water": -3}
	Last100PresentationGoals.pending_toast = "previous notice"
	Last100PresentationGoals.pending_pulse = true
	before = _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var failed: Dictionary = STATE.commit_ruin_run("ruin-A", result, run.inputs, _failure)
	if failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed commit must roll back all effects, transient feedback and save bytes.")
		return
	var blocked := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Could not create real disk-failure fixture.")
		return
	var disk_failed: Dictionary = STATE.commit_ruin_run("ruin-A", result, run.inputs)
	var cleanup := DirAccess.remove_absolute(blocked)
	if cleanup != OK or disk_failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Real save failure must roll back the whole commit.")
		return
	var committed: Dictionary = STATE.commit_ruin_run("ruin-A", result, run.inputs)
	var receipt: Dictionary = STATE.get_ruin_receipt("ruin-A")
	if not committed.get("ok", false) or committed.get("duplicate", true) or receipt.get("status") != "local_applied":
		_fail("Successful completion must persist its terminal receipt.")
		return
	if STATE.material_amount("construction-material") != 2 or STATE.material_amount("metal") != 1 or STATE.material_amount("wood") != 1 or STATE.material_amount("medicine") != 1 or STATE.item_instances.size() != 2 or STATE.streak != 4:
		_fail("Score-80 loot, two drops and streak must be awarded once.")
		return
	if int(STATE.get_survival_chips().power) != 21 or int(receipt.get("chipDeltas", {}).get("power", 0)) != 2:
		_fail("Receipt must reflect only the actually applied +2 power.")
		return
	var after := _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var duplicate: Dictionary = STATE.commit_ruin_run("ruin-A", result, run.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or _snapshot() != after or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Same ID completion must be an idempotent success.")
		return
	var forged := result.duplicate(true)
	forged["rewards"] = []
	if STATE.commit_ruin_run("ruin-A", forged, run.inputs).get("ok", true):
		_fail("Conflicting result must be rejected.")
		return
	var changed_inputs: Array = run.inputs.duplicate(true)
	changed_inputs[0]["type"] = "skip"
	var changed_run := RULES.create_game("11")
	for action in changed_inputs:
		changed_run = RULES.apply_input(changed_run, action)
	var changed_result := RULES.finish(changed_run)
	if STATE.commit_ruin_run("ruin-A", changed_result, changed_inputs).get("ok", true) or _snapshot() != after or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("A committed ID must reject a different legal replay without changing state.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.get_ruin_receipt("ruin-A").get("status") != "local_applied":
		_fail("Terminal receipt must survive reload.")
		return
	duplicate = STATE.commit_ruin_run("ruin-A", result, run.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or STATE.material_amount("construction-material") != 2 or STATE.item_instances.size() != 2:
		_fail("Duplicate after reload must never pay again.")
		return
	if not STATE.begin_ruin_run("ruin-B", "11").get("ok", false):
		_fail("A new run with an identical seed must be legal.")
		return
	# Item drops are outside the legacy result digest: forged caller data must never be granted.
	var tampered := result.duplicate(true)
	tampered["itemDrops"] = [{"itemId": "item.forged", "name": "Forged item"}]
	var second: Dictionary = STATE.commit_ruin_run("ruin-B", tampered, run.inputs)
	if not second.get("ok", false) or second.get("duplicate", true) or STATE.material_amount("construction-material") != 4 or STATE.item_instances.size() != 4:
		_fail("A distinct run with identical seed and inputs must pay exactly once.")
		return
	var recorded: Dictionary = STATE.get_ruin_receipt("ruin-B").get("result", {})
	if recorded.get("itemDrops", []) != result.itemDrops:
		_fail("Receipt must store the deterministic replay drops, never caller supplied drops.")
		return
	for index in range(result.itemDrops.size()):
		if STATE.item_instances[index + 2].get("itemId") != result.itemDrops[index].get("itemId") or STATE.item_instances[index + 2].get("instanceId") != result.itemDrops[index].get("instanceId"):
			_fail("Granted items must be the two drops produced by the replay.")
			return
	print("PASS: Ruin v1 golden, atomic rollback, persisted receipt, duplicate and same-seed new run")
	quit(0)
