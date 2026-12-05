extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	root.size = Vector2i(1280, 720)
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(["room.workshop", "room.storage", "room.canteen", "room.clinic", "room.security"])
	Last100RunState.set_materials({"wood": 900, "metal": 900, "construction-material": 900})
	Last100RunState.set_materials({"wood": 3000, "metal": 3000, "construction-material": 3000})
	Last100RunState.built_room_ids.append("room.classroom")
	Last100RunState.built_room_ids.append("room.hydroponics")
	for room in ["room.workshop", "room.storage", "room.canteen", "room.clinic", "room.security", "room.classroom"]:
		for i in 3: assert(Last100RunState.upgrade_support_room(room))
	for room in ["room.water-treatment", "room.ventilation", "room.hydroponics", "room.generator"]:
		for i in 3: assert(Last100RunState.upgrade_supply_room(room))
	for i in 3: assert(Last100RunState.upgrade_dormitory())
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	for i in 600:
		if scene.has_meta("backdrops_loading_complete"): break
		await process_frame
	if not scene.has_meta("backdrops_loading_complete"):
		push_error("Backdrop loading timed out")
		quit(1)
		return
	Last100BunkerProps.apply_support_upgrades(scene)
	for i in 6: await process_frame
	await RenderingServer.frame_post_draw
	var path := OS.get_environment("LAST100_OVERLAY_CAPTURE")
	var error := root.get_texture().get_image().save_png(path)
	print("OVERLAY_RENDER error=", error, " path=", path)
	quit(0 if error == OK else 1)
