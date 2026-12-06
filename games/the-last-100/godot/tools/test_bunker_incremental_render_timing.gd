extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	await process_frame
	var start := Time.get_ticks_usec()
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var initial := Time.get_ticks_usec() - start
	var last := Time.get_ticks_usec()
	var worst := 0
	var frames := 0
	var deadline := Time.get_ticks_msec() + 30000
	while not scene.has_meta("props_loading_complete") and Time.get_ticks_msec() < deadline:
		await process_frame
		var now := Time.get_ticks_usec()
		worst = maxi(worst, now - last)
		last = now
		frames += 1
	print("BUNKER_RENDER_LOAD initial_ms=", float(initial)/1000.0, " worst_frame_ms=",float(worst)/1000.0, " frames=",frames," complete=",scene.has_meta("props_loading_complete"))
	quit(0 if scene.has_meta("props_loading_complete") else 1)
