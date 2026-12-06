extends SceneTree
## Run with a fresh isolated APPDATA profile; writes only user://.
const RULES := preload("res://scripts/raid_hold_rules.gd")
const STATE := preload("res://scripts/run_state.gd")
const DEMO := preload("res://scripts/scavenge_demo_state.gd")
const STRONG := {1: "hold_fire", 2: "reinforce", 3: "place_turret"}

func _initialize() -> void:
	call_deferred("_run")

func _snapshot() -> Dictionary:
	return {
		"runs": STATE.raid_runs.duplicate(true), "materials": STATE.materials.duplicate(true),
		"items": STATE.item_instances.duplicate(true), "devices": STATE.room_devices.duplicate(true),
		"flags": STATE.flags.duplicate(true), "chips": STATE.survival_chips.duplicate(true),
		"seeded": STATE.survival_chips_seeded, "lastMats": STATE.last_mats_gained.duplicate(true),
		"lastChips": STATE.last_chip_deltas.duplicate(true), "streak": STATE.streak,
		"best": STATE.best_streak, "morale": STATE.morale, "attraction": STATE.attraction,
		"scar": STATE.bunker_scar_level, "scarFocus": STATE.pending_attack_scar_focus,
		"attackToast": STATE.pending_attack_toast, "goals": STATE.goals_completed.duplicate(true),
		"rotation": STATE.goals_rotation, "goalToast": Last100PresentationGoals.pending_toast,
		"goalPulse": Last100PresentationGoals.pending_pulse,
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

func _make_run(held: bool) -> Dictionary:
	var state := RULES.create_game("11")
	for step in range(5):
		var pressure := int(RULES.current_wave(state).get("pressure", 0))
		var action: String = STRONG[pressure] if held else ("reinforce" if pressure == 1 else "hold_fire")
		state = RULES.apply_input(state, {"type": action, "step": step, "wave": step})
	return state

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated profile.")
		return
	var legacy := '{"schemaVersion":1,"materials":{"food":9},"streak":3}'
	var file := FileAccess.open(STATE.SAVE_PATH, FileAccess.WRITE)
	if file == null:
		_fail("Could not create legacy fixture.")
		return
	file.store_string(legacy)
	file.close()
	STATE.reset()
	if not STATE.load_from_disk() or STATE.material_amount("food") != 9 or not STATE.raid_runs.is_empty() or FileAccess.get_file_as_string(STATE.SAVE_PATH) != legacy:
		_fail("Legacy save must load without mutation or retroactive reward.")
		return
	var held := _make_run(true)
	var result := RULES.finish(held)
	if result.score != 100 or result.transcriptDigest != "3069ff70" or result.resultDigest != "373d573a":
		_fail("Seed-11 held replay golden changed: %s" % result)
		return
	var before := _snapshot()
	var bytes_before := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	if STATE.begin_raid_run("raid-failed", "11", _failure).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed start must restore all state and disk bytes.")
		return
	if not STATE.begin_raid_run("raid-A", "11").get("ok", false):
		_fail("Could not reserve unique raid identity.")
		return
	STATE.ensure_survival_chips()
	STATE.survival_chips.power = 19
	STATE.survival_chips_seeded = true
	STATE.morale = 51.0
	STATE.attraction = 0.3
	STATE.bunker_scar_level = 1
	if not STATE.save():
		_fail("Could not save pre-commit fixture.")
		return
	STATE.last_mats_gained = {"wood": 17}
	STATE.last_chip_deltas = {"water": -3}
	STATE.pending_attack_toast = "old attack toast"
	STATE.pending_attack_scar_focus = false
	Last100PresentationGoals.pending_toast = "previous goal"
	Last100PresentationGoals.pending_pulse = true
	before = _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var incomplete: Array = held.inputs.slice(0, 4)
	if STATE.commit_raid_run("raid-A", result, incomplete).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("A partial raid must not alter any state.")
		return
	if STATE.commit_raid_run("raid-A", result, held.inputs, _failure).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Save override failure must fully roll back, including scar and transient feedback.")
		return
	var blocked := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Could not create real disk-failure fixture.")
		return
	var failed: Dictionary = STATE.commit_raid_run("raid-A", result, held.inputs)
	var cleanup := DirAccess.remove_absolute(blocked)
	if cleanup != OK or failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Real save failure must roll back every effect and leave disk untouched.")
		return
	var committed: Dictionary = STATE.commit_raid_run("raid-A", result, held.inputs)
	var receipt: Dictionary = STATE.get_raid_receipt("raid-A")
	if not committed.get("ok", false) or committed.get("duplicate", true) or receipt.get("status") != "local_applied":
		_fail("Retry must durably commit its original run once.")
		return
	if STATE.material_amount("spare-parts") != 2 or STATE.material_amount("ammunition") != 2 or STATE.streak != 4 or int(STATE.get_survival_chips().power) != 21 or int(receipt.get("chipDeltas", {}).get("power", 0)) != 2:
		_fail("Held raid must award actual resource and chip effects once.")
		return
	if not is_equal_approx(STATE.morale, 53.0) or not is_equal_approx(STATE.attraction, 0.35) or STATE.bunker_scar_level != 1 or not STATE.pending_attack_scar_focus:
		_fail("Held raid must record actual morale, attraction and scar.")
		return
	var after := _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var duplicate: Dictionary = STATE.commit_raid_run("raid-A", result, held.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or _snapshot() != after or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Same completed ID must never apply twice.")
		return
	var breach := _make_run(false)
	var breach_result := RULES.finish(breach)
	if int(breach_result.score) >= 50:
		_fail("Breach fixture must score below the held threshold.")
		return
	if STATE.commit_raid_run("raid-A", breach_result, breach.inputs).get("ok", true) or _snapshot() != after:
		_fail("A different valid route under a completed ID must be rejected.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.get_raid_receipt("raid-A").get("status") != "local_applied":
		_fail("Terminal receipt must survive reload.")
		return
	duplicate = STATE.commit_raid_run("raid-A", result, held.inputs)
	if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or STATE.material_amount("spare-parts") != 2:
		_fail("Duplicate after reload must not pay again.")
		return
	if not STATE.begin_raid_run("raid-B", "11").get("ok", false):
		_fail("A distinct run with the same seed must be legal.")
		return
	var second: Dictionary = STATE.commit_raid_run("raid-B", result, held.inputs)
	if not second.get("ok", false) or second.get("duplicate", true) or STATE.material_amount("spare-parts") != 4 or STATE.material_amount("ammunition") != 4:
		_fail("A new run with identical seed must pay once.")
		return
	if not STATE.begin_raid_run("raid-C", "11").get("ok", false):
		_fail("Could not begin breach fixture.")
		return
	var morale_before := STATE.morale
	var attraction_before := STATE.attraction
	before = _snapshot()
	bytes_before = FileAccess.get_file_as_string(STATE.SAVE_PATH)
	if STATE.bunker_scar_level != 1 or STATE.commit_raid_run("raid-C", breach_result, breach.inputs, _failure).get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != bytes_before:
		_fail("Failed breach must restore a changing scar, attack toast, focus and morale.")
		return
	var breach_commit: Dictionary = STATE.commit_raid_run("raid-C", breach_result, breach.inputs)
	if not breach_commit.get("ok", false) or STATE.bunker_scar_level != 3 or not is_equal_approx(STATE.morale, maxf(0.0, morale_before - 20.0)) or not is_equal_approx(STATE.attraction, attraction_before + 0.13) or not STATE.flags.get("flag.raid-breached", false):
		_fail("Breach must commit scar, morale and both attraction deltas together.")
		return
	print("PASS: raid held/breach golden, full rollback, retry, duplicate, reload and same-seed new run")
	quit(0)