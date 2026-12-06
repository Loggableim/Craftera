extends SceneTree

func _initialize() -> void:
	call_deferred("run")

func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_materials({"wood": 200, "metal": 200, "construction-material": 200})
	for expected in [6, 10, 20]:
		if expected == 10:
			var before_materials := Last100RunState.materials.duplicate(true)
			var before_chips := Last100RunState.survival_chips.duplicate(true)
			var before_flags := Last100RunState.flags.duplicate(true)
			var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
			assert(DirAccess.make_dir_absolute(blocked) == OK)
			var saved := Last100RunState.upgrade_dormitory()
			DirAccess.remove_absolute(blocked)
			if saved or Last100RunState.materials != before_materials or Last100RunState.survival_chips != before_chips or Last100RunState.flags != before_flags:
				push_error("Failed dormitory save did not roll back")
				quit(1)
				return
		if not Last100RunState.upgrade_dormitory() or Last100RunState.dormitory_state().capacity != expected:
			push_error("Missing dormitory level with capacity %d" % expected)
			quit(1)
			return
	if Last100RunState.upgrade_dormitory():
		push_error("Upgrade past maximum accepted")
		quit(1)
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.dormitory_state().capacity != 20:
		push_error("Dormitory level did not persist")
		quit(1)
		return
	print("PASS dormitory three upgrades and reload")
	quit(0)
