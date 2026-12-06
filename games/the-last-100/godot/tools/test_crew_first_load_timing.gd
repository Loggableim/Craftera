extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var start := Time.get_ticks_msec()
	var roles := ["scavenge", "repair", "grow", "guard", "care"]
	for i in range(100):
		Last100BewohnerPortrait.texture_for({"id": str(i), "roleTag": roles[i % roles.size()], "skinTone": i % 8, "hairTone": (i / 8) % 8})
	print("100_FIRST_MS=", Time.get_ticks_msec() - start)
	quit()
