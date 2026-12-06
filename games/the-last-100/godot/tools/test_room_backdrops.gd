extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(["room.workshop"])
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	await Last100BunkerProps.apply_room_backdrops(scene)
	var water = scene.get_node("BunkerShell/Rooms/room.water-treatment/RoomBackdrop")
	var workshop = scene.get_node("BunkerShell/Rooms/room.workshop/RoomBackdrop")
	var clinic = scene.get_node("BunkerShell/Rooms/room.clinic/RoomBackdrop")
	if not water.visible or not workshop.visible or clinic.visible or water.position.z >= 3.2 or water.position.z <= 2.85 or water.alpha_cut != SpriteBase3D.ALPHA_CUT_DISCARD:
		push_error("Backdrop visibility or depth is wrong")
		quit(1)
		return
	Last100BunkerBayState.apply_bay_progress(scene, ["room.workshop", "room.clinic"])
	if not clinic.visible:
		push_error("Backdrop did not appear when the bay was built")
		quit(1)
		return
	print("PASS built backdrops, bay refresh and actor depth")
	scene.queue_free()
	quit()
