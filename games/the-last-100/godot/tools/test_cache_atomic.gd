extends SceneTree
## Run with a fresh isolated APPDATA profile; writes only user://.
const RULES := preload("res://scripts/cache_crack_rules.gd")
const STATE := preload("res://scripts/run_state.gd")
const DEMO := preload("res://scripts/scavenge_demo_state.gd")

func _initialize() -> void:
	call_deferred("_run")

func _snapshot() -> Dictionary:
	return {
		"runs": STATE.cache_runs.duplicate(true), "materials": STATE.materials.duplicate(true),
		"items": STATE.item_instances.duplicate(true), "devices": STATE.room_devices.duplicate(true),
		"flags": STATE.flags.duplicate(true), "chips": STATE.survival_chips.duplicate(true),
		"seeded": STATE.survival_chips_seeded, "lastMats": STATE.last_mats_gained.duplicate(true),
		"lastChips": STATE.last_chip_deltas.duplicate(true), "streak": STATE.streak,
		"best": STATE.best_streak, "morale": STATE.morale, "attraction": STATE.attraction,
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
	if not STATE.load_from_disk() or STATE.material_amount("food") != 9 or not STATE.cache_runs.is_empty() or FileAccess.get_file_as_string(STATE.SAVE_PATH) != legacy:
		_fail("Legacy save must load without migration or payout.")
		return
	var early := RULES.create_game("11")
	for action in [{"type":"set", "step":0, "dial":0, "value":0}, {"type":"set", "step":1, "dial":1, "value":2}, {"type":"confirm"}]:
		early = RULES.apply_input(early, action)
	var result := RULES.finish(early)
	if result.score != 20 or result.transcriptDigest != "db829470" or result.resultDigest != "b4fda5e7":
		_fail("Seed-11 early-confirm golden changed.")
		return
	var before := _snapshot()
	var bytes_before := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var failed_begin: Dictionary = STATE.begin_cache_run("failed", "11", _failure)
	if failed_begin.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed start must preserve complete memory and save bytes.")
		return
	var opened: Dictionary = STATE.begin_cache_run("cache-A", "11")
	if not opened.get("ok", false) or opened.get("duplicate", true) or STATE.get_cache_receipt("cache-A").get("status") != "open":
		_fail("A run must reserve its own persistent identity.")
		return
	before = _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	if STATE.commit_cache_run("cache-A", result, early.inputs.slice(0, 2)).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Unconfirmed partial inputs must not pay or alter state.")
		return
	if STATE.begin_cache_run("cache-A", "12").get("ok", true):
		_fail("An existing run ID must reject a different seed.")
		return
	var invalid: Array = early.inputs.duplicate(true)
	invalid[0]["dial"] = 2
	if STATE.commit_cache_run("cache-A", result, invalid).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Out-of-order dial must fail without mutation.")
		return
	invalid = early.inputs.duplicate(true)
	invalid[0]["value"] = 1.5
	if STATE.commit_cache_run("cache-A", result, invalid).get("ok", true) or _snapshot() != before:
		_fail("Fractional dial values must be rejected.")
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
	var failed: Dictionary = STATE.commit_cache_run("cache-A", result, early.inputs, _failure)
	if failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed commit must roll back all effects, transient feedback and save bytes.")
		return
	var blocked := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Could not create real disk-failure fixture.")
		return
	var disk_failed: Dictionary = STATE.commit_cache_run("cache-A", result, early.inputs)
	var cleanup := DirAccess.remove_absolute(blocked)
	if cleanup != OK or disk_failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Real save failure must roll back the whole commit.")
		return
	var committed: Dictionary = STATE.commit_cache_run("cache-A", result, early.inputs)
	var receipt: Dictionary = STATE.get_cache_receipt("cache-A")
	if not committed.get("ok", false) or committed.get("duplicate", true) or receipt.get("status") != "local_applied":
		_fail("Successful early completion must persist its terminal receipt.")
		return
	if STATE.material_amount("spare-parts") != 1 or STATE.streak != 4:
		_fail("Score-20 spare part and streak must be awarded once.")
		return
	if int(STATE.get_survival_chips().power) != 20 or int(receipt.get("chipDeltas", {}).get("power", 0)) != 1:
		_fail("Receipt must reflect only the actually applied +1 power.")
		return
	var after := _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var duplicate: Dictionary = STATE.commit_cache_run("cache-A", result, early.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or _snapshot() != after or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Same ID completion must be an idempotent success.")
		return
	var forged := result.duplicate(true)
	forged["rewards"] = []
	if STATE.commit_cache_run("cache-A", forged, early.inputs).get("ok", true) or _snapshot() != after:
		_fail("Conflicting result must be rejected without mutation.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.get_cache_receipt("cache-A").get("status") != "local_applied":
		_fail("Terminal receipt must survive reload.")
		return
	duplicate = STATE.commit_cache_run("cache-A", result, early.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or STATE.material_amount("spare-parts") != 1:
		_fail("Duplicate after reload must never pay again.")
		return
	if not STATE.begin_cache_run("cache-B", "11").get("ok", false):
		_fail("A new run with an identical seed must be legal.")
		return
	var second: Dictionary = STATE.commit_cache_run("cache-B", result, early.inputs)
	if not second.get("ok", false) or second.get("duplicate", true) or STATE.material_amount("spare-parts") != 2:
		_fail("A distinct run with identical seed and inputs must pay exactly once.")
		return
	var full := RULES.create_game("11")
	for step in range(5):
		var value: int = RULES.current_target(full)
		full = RULES.apply_input(full, {"type":"set", "step":step, "dial":step, "value":value})
	var full_result := RULES.finish(full)
	if full_result.score != 100 or full.inputs.size() != 5 or full.confirmed:
		_fail("Five set actions without confirm must be a legal terminal result.")
		return
	if not STATE.begin_cache_run("cache-C", "11").get("ok", false):
		_fail("Could not start five-set fixture.")
		return
	var full_commit: Dictionary = STATE.commit_cache_run("cache-C", full_result, full.inputs)
	var full_receipt: Dictionary = STATE.get_cache_receipt("cache-C")
	if not full_commit.get("ok", false) or STATE.material_amount("spare-parts") != 4 or STATE.material_amount("electronics") != 2 or STATE.material_amount("construction-material") != 1 or STATE.material_amount("gold") != 1 or int(full_receipt.get("chipDeltas", {}).get("power", 0)) != 3 or int(full_receipt.get("chipDeltas", {}).get("gold", 0)) != 1:
		_fail("Five-set completion must grant its true resources and chip deltas once.")
		return
	# Confirm immediately and after four sets are both legitimate terminal edges.
	for count in [0, 4]:
		var partial := RULES.create_game("11")
		for step in range(count):
			partial = RULES.apply_input(partial, {"type":"set", "step":step, "dial":step, "value":RULES.current_target(partial)})
		var partial_inputs: Array = partial.inputs.duplicate(true)
		partial = RULES.apply_input(partial, {"type":"confirm"})
		var partial_result := RULES.finish(partial)
		var edge_id := "cache-edge-%d" % count
		if not STATE.begin_cache_run(edge_id, "11").get("ok", false):
			_fail("Could not begin early-confirm boundary fixture.")
			return
		if count == 4 and STATE.commit_cache_run(edge_id, partial_result, partial_inputs).get("ok", true):
			_fail("Four sets without confirm cannot commit.")
			return
		if not STATE.commit_cache_run(edge_id, partial_result, partial.inputs).get("ok", false) or partial_result.score != count * 20:
			_fail("Early-confirm boundary must commit for %d sets." % count)
			return
	print("PASS: Cache early and full v1 replay, atomic rollback, duplicate, reload and same-seed new run")
	quit(0)
