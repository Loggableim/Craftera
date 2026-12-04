extends SceneTree
## Run with a fresh isolated user profile.
const STATE := preload("res://scripts/run_state.gd")
const BENCH := "device.workshop-bench"

func _initialize() -> void:
	call_deferred("_run")

func _setup(maintenance: float) -> void:
	STATE.reset()
	STATE.built_room_ids = ["room.workshop"]
	STATE.ensure_room_devices()
	STATE.room_devices["devices"][BENCH]["maintenance"] = maintenance
	STATE.room_devices["devices"][BENCH]["onFire"] = false
	STATE.set_materials({"metal": 3, "construction-material": 3})
	STATE.item_instances = []
	STATE.morale = 50.0

func _bench() -> Dictionary:
	return STATE.room_devices["devices"][BENCH]

func _snapshot() -> Dictionary:
	return {"materials": STATE.materials.duplicate(true), "items": STATE.item_instances.duplicate(true),
		"devices": STATE.room_devices.duplicate(true), "flags": STATE.flags.duplicate(true),
		"morale": STATE.morale, "chips": STATE.survival_chips.duplicate(true),
		"seeded": STATE.survival_chips_seeded, "deltas": STATE.last_chip_deltas.duplicate(true)}

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(STATE.SAVE_PATH):
		_fail("Use a fresh isolated Godot profile.")
		return
	_setup(100.0)
	if not STATE._extinguisher_craft_block_reason(true).is_empty():
		_fail("An equipped workshop with supplies must allow crafting.")
		return
	var first: Dictionary = STATE._craft_fire_extinguisher(true)
	if not first.get("ok", false) or float(_bench().maintenance) != 88.0 or bool(_bench().onFire):
		_fail("Successful Android crafting must wear a fresh bench by exactly 12.")
		return
	if not STATE.has_extinguisher_item() or STATE.item_instances.size() != 1 or STATE.material_amount("metal") != 2 or STATE.material_amount("construction-material") != 2:
		_fail("The recipe must produce one extinguisher and spend one of each ingredient.")
		return
	var first_state := _snapshot()
	if STATE._craft_fire_extinguisher(true).get("ok", true) or _snapshot() != first_state:
		_fail("A repeated craft must be blocked without additional cost or wear.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or float(_bench().maintenance) != 88.0 or not STATE.has_extinguisher_item():
		_fail("The successful recipe and bench wear must survive reload together.")
		return

	# Starting at 25 guarantees wear to 13, below the forced ignition threshold.
	_setup(25.0)
	var fire_result: Dictionary = STATE._craft_fire_extinguisher(true)
	if not fire_result.get("ok", false) or float(_bench().maintenance) != 13.0 or not bool(_bench().onFire):
		_fail("Low maintenance must cause a fire as the successful craft completes.")
		return
	if not STATE.has_extinguisher_item() or STATE.material_amount("metal") != 2 or STATE.material_amount("construction-material") != 2 or not STATE.flags.has("flag.room-fire") or STATE.morale != 48.0:
		_fail("Ignition must preserve the output, spend and fire consequences.")
		return
	STATE.item_instances = []
	var fire_state := _snapshot()
	if STATE._extinguisher_craft_block_reason(true).is_empty() or STATE._craft_fire_extinguisher(true).get("ok", true) or _snapshot() != fire_state:
		_fail("A burning bench must reject another craft without changes.")
		return

	# Block the temporary file path to exercise the actual save failure.
	_setup(25.0)
	if not STATE.save():
		_fail("Could not save pre-transaction fixture.")
		return
	var before := _snapshot()
	var saved := FileAccess.get_file_as_string(STATE.SAVE_PATH)
	var temp_path := ProjectSettings.globalize_path(STATE.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		_fail("Could not create isolated I/O failure fixture.")
		return
	var failed: Dictionary = STATE._craft_fire_extinguisher(true)
	var cleanup := DirAccess.remove_absolute(temp_path)
	if cleanup != OK or failed.get("ok", true) or _snapshot() != before or FileAccess.get_file_as_string(STATE.SAVE_PATH) != saved:
		_fail("Save failure must restore devices, item, materials, flags, morale and saved bytes.")
		return
	STATE.reset()
	if not STATE.load_from_disk() or float(_bench().maintenance) != 25.0 or STATE.has_extinguisher_item() or STATE.material_amount("metal") != 3:
		_fail("Reload after failed craft must preserve the pre-craft state.")
		return

	_setup(100.0)
	if not STATE._craft_fire_extinguisher(false).get("ok", false) or float(_bench().maintenance) != 100.0 or not STATE.has_extinguisher_item():
		_fail("Desktop crafting must preserve the existing no-wear behavior.")
		return
	print("PASS: Android workshop wear, duplicate, ignition, I/O rollback and desktop no-wear")
	quit(0)
