extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated empty profile")
		return
	Last100RunState.reset()
	Last100RunState.materials["metal"] = 1
	Last100RunState.materials["wood"] = 2
	Last100RunState.materials["construction-material"] = 4
	if not Last100RunState.save() or not Last100RunState.load_from_disk() or Last100RunState.floor_unlocked():
		fail("Legacy save must load locked")
		return
	var before := Last100RunState.materials.duplicate(true)
	var shortage_flags := Last100RunState.flags.duplicate(true)
	var shortage_bytes := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
	if Last100RunState.try_unlock_floor() or Last100RunState.materials != before or Last100RunState.flags != shortage_flags or Last100RunState.floor_unlocked() or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != shortage_bytes:
		fail("Insufficient material must preserve materials, flags and saved bytes")
		return
	Last100RunState.materials["metal"] = 3
	Last100RunState.materials["wood"] = 4
	Last100RunState.materials["construction-material"] = 6
	Last100RunState.flags["unrelated"] = {"keep": true}
	if not Last100RunState.save():
		fail("Could not prepare original save")
		return
	var original := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	before = Last100RunState.materials.duplicate(true)
	var before_flags := Last100RunState.flags.duplicate(true)
	var tmp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(tmp) != OK:
		fail("Could not create isolated save-failure fixture")
		return
	if Last100RunState.try_unlock_floor() or Last100RunState.materials != before or Last100RunState.flags != before_flags or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != original:
		fail("Failed save must restore in-memory state and preserve disk")
		return
	DirAccess.remove_absolute(tmp)
	Last100RunState.kernel_materials_synced = true
	if Last100RunState.try_unlock_floor() or Last100RunState.materials != before:
		fail("Host-synced desktop stock must not be spent locally")
		return
	Last100RunState.kernel_materials_synced = false
	if not Last100RunState.try_unlock_floor() or not Last100RunState.floor_unlocked():
		fail("Eligible build must succeed")
		return
	if Last100RunState.materials.metal != 1 or Last100RunState.materials.wood != 2 or Last100RunState.materials["construction-material"] != 2 or Last100RunState.flags["floor-expansion-v1"] != {"unlocked": true}:
		fail("The exact price and strict receipt must be persisted")
		return
	var after := Last100RunState.materials.duplicate(true)
	if Last100RunState.try_unlock_floor() or Last100RunState.materials != after:
		fail("Duplicate confirmation charged twice")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or not Last100RunState.floor_unlocked() or Last100RunState.materials != after or Last100RunState.flags.get("unrelated") != {"keep": true}:
		fail("Reload must preserve receipt, balance, and unrelated flags")
		return
	print("PASS legacy, shortage, failed save rollback, desktop gate, single charge and reload")
	quit(0)
