extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	if not OS.has_feature("android"):
		push_error("Android feature required")
		quit(1)
		return
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(["room.classroom"])
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	var room = scene.get_node("BunkerShell/Rooms/room.classroom")
	if not room.visible:
		push_error("Built classroom is hidden on Android")
		quit(1)
		return
	print("PASS built classroom visible on Android")
	scene.queue_free()
	quit()
