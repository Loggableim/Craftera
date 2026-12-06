extends SceneTree
## Run with a fresh isolated APPDATA profile; writes only user://.
const STATE := preload("res://scripts/run_state.gd")

func _initialize() -> void:
	call_deferred("_run")

func _snapshot() -> Dictionary:
	return {
		"materials": STATE.materials.duplicate(true), "items": STATE.item_instances.duplicate(true),
		"devices": STATE.room_devices.duplicate(true), "flags": STATE.flags.duplicate(true),
		"chips": STATE.survival_chips.duplicate(true), "seeded": STATE.survival_chips_seeded,
		"lastMats": STATE.last_mats_gained.duplicate(true), "lastChips": STATE.last_chip_deltas.duplicate(true),
		"morale": STATE.morale, "attraction": STATE.attraction, "scar": STATE.bunker_scar_level,
		"attackToast": STATE.pending_attack_toast, "attackFocus": STATE.pending_attack_scar_focus,
		"streak": STATE.streak, "best": STATE.best_streak,
		"goals": STATE.goals_completed.duplicate(true), "rotation": STATE.goals_rotation,
		"goalToast": Last100PresentationGoals.pending_toast, "goalPulse": Last100PresentationGoals.pending_pulse,
	}

func _failure() -> bool:
	return false

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated profile.")
		return
	var legacy := '{"schemaVersion":1,"materials":{"food":9,"spare-parts":3},"morale":60,"attraction":0.4,"bunkerScarLevel":1}'
	var file := FileAccess.open(STATE.SAVE_PATH, FileAccess.WRITE)
	if file == null:
		_fail("Cannot create legacy fixture.")
		return
	file.store_string(legacy)
	file.close()
	STATE.reset()
	if not STATE.load_from_disk() or STATE.material_amount("spare-parts") != 3 or STATE.bunker_scar_level != 1 or FileAccess.get_file_as_string(STATE.SAVE_PATH) != legacy:
		_fail("Legacy state must load without automatic penalty or rewrite.")
		return
	STATE.ensure_survival_chips()
	STATE.survival_chips.power = 19
	STATE.survival_chips_seeded = true
	if not STATE.save():
		_fail("Could not save pre-skip state.")
		return
	STATE.last_mats_gained = {"wood": 17}
	STATE.last_chip_deltas = {"water": -3}
	STATE.pending_attack_toast = "previous raid notice"
	STATE.pending_attack_scar_focus = false
	Last100PresentationGoals.pending_toast = "previous goal notice"
	Last100PresentationGoals.pending_pulse = true
	var before := _snapshot()
	var disk_before := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var failed: Dictionary = STATE.apply_attack_skip(_failure)
	if failed.get("ok", true) or failed.get("reason", "") != "save failed" or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != disk_before:
		_fail("Injected save failure must roll back every effect and preserve disk bytes.")
		return
	var blocked := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Could not create disk-failure fixture.")
		return
	var disk_failed: Dictionary = STATE.apply_attack_skip()
	var cleanup := DirAccess.remove_absolute(blocked)
	if cleanup != OK or disk_failed.get("ok", true) or disk_failed.get("reason", "") != "save failed" or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != disk_before:
		_fail("Real save failure must roll back every effect and preserve disk bytes.")
		return
	var done: Dictionary = STATE.apply_attack_skip()
	if not done.get("ok", false) or STATE.material_amount("spare-parts") != 1 or not is_equal_approx(STATE.morale, 35.0) or not is_equal_approx(STATE.attraction, 0.52) or STATE.bunker_scar_level != 2 or not STATE.flags.get("flag.raid-skipped", false) or not STATE.flags.get("flag.raid-scare", false) or not STATE.pending_attack_scar_focus or not STATE.pending_attack_toast.contains("SKIPPED RAID"):
		_fail("Successful skip must apply its existing penalty and feedback exactly once.")
		return
	if int(STATE.survival_chips.power) != 19:
		_fail("Skip must preserve existing power semantics.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or STATE.material_amount("spare-parts") != 1 or not is_equal_approx(STATE.morale, 35.0) or not is_equal_approx(STATE.attraction, 0.52) or STATE.bunker_scar_level != 2 or not STATE.flags.get("flag.raid-skipped", false):
		_fail("Confirmed skip penalty must survive reload.")
		return
	print("PASS: legacy skip, injected and real save failure rollback, confirmed penalty and reload")
	quit(0)
