extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var transition = root.get_node("Last100Transition")
	if not transition.has_method("_load_scene_threaded"):
		push_error("Transition still loads scenes synchronously")
		quit(1)
		return
	transition.change_to("res://missing-test-scene.tscn")
	while transition._busy:
		await process_frame
	if transition._veil.visible:
		push_error("Failed load left transition blocking the screen")
		quit(1)
		return
	transition.change_to("res://scenes/bunker_cutaway.tscn")
	transition.change_to("res://scenes/main_menu.tscn")
	var frames := 0
	var worst_usec := 0
	var last_usec := Time.get_ticks_usec()
	var deadline := Time.get_ticks_msec() + 30000
	while transition._busy and Time.get_ticks_msec() < deadline:
		frames += 1
		await process_frame
		var now := Time.get_ticks_usec()
		var delta := now - last_usec
		if delta > 100000: print("TRANSITION_SPIKE ms=", float(delta) / 1000.0, " current=", current_scene.scene_file_path if current_scene else "none", " veil=", transition._veil.visible)
		worst_usec = maxi(worst_usec, delta)
		last_usec = now
	if transition._busy or current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn" or frames < 2:
		push_error("Threaded transition did not finish with live frames")
		quit(1)
		return
	print("PASS threaded scene transition frames=", frames, " worst_frame_ms=", float(worst_usec) / 1000.0)
	quit()
