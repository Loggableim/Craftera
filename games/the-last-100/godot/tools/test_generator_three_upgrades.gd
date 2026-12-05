extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_materials({"wood": 200, "metal": 200, "construction-material": 200, "fuel": 1})
	for i in range(3):
		if not Last100RunState.upgrade_supply_room("room.generator"):
			push_error("Generator upgrade missing at stage %d" % (i + 1))
			quit(1)
			return
	Last100RunState.survival_chips["power"] = 0
	Last100RunState.survival_chips_seeded = true
	var result := Last100RunState.run_android_generator(Last100RunState.android_generator_state().revision)
	if not result.ok or result.receipt.powerProduced != 96:
		push_error("Generator did not produce upgraded output")
		quit(1)
		return
	print("PASS generator upgrade and output")
	quit()
