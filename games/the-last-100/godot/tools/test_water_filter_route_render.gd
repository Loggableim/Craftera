extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	root.size = Vector2i(800, 360)
	Last100RunState.ensure_loaded()
	Last100RunState.set_materials({"wood": 20, "metal": 20, "construction-material": 20})
	if not Last100RunState.upgrade_supply_room("room.water-treatment"):
		push_error("Water upgrade failed")
		quit(1)
		return
	var scene := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	for i in range(5): await process_frame
	var person := {"id":"route", "displayName":"Route", "roleTag":"repair"}
	var air := {"route":{"room":"room.ventilation", "label":"Air", "active":true}}
	var water := {"route":{"room":"room.water-treatment", "label":"Water", "active":true}}
	Last100BunkerInhabitants._render_crew(scene, [person], air, true)
	await create_timer(0.1).timeout
	Last100BunkerInhabitants._render_crew(scene, [person], water, true)
	var actor := scene.get_node("BunkerShell/InhabitantBodies").get_child(0) as Node3D
	var filter := scene.get_node("BunkerShell/Rooms/room.water-treatment/Props/ForegroundFilter") as Sprite3D
	Last100BunkerProps.apply_support_upgrades(scene)
	if not filter.visible:
		push_error("Water upgrade did not show foreground filter")
		quit(1)
		return
	var x := filter.global_position.x
	var previous := actor.global_position.x
	var crossed := false
	var deadline := Time.get_ticks_msec() + 7000
	while Time.get_ticks_msec() < deadline and is_instance_valid(actor):
		await process_frame
		await RenderingServer.frame_post_draw
		var current := actor.global_position.x
		if previous > x and current <= x:
			crossed = true
			var directory := OS.get_environment("LAST100_FILTER_ROUTE_CAPTURE")
			if not directory.is_empty():
				root.get_texture().get_image().save_png(directory.path_join("water-filter-crossing.png"))
			break
		previous = current
	print("WATER FILTER ROUTE crossed=", crossed, " actor_z=", actor.global_position.z, " filter_z=", filter.global_position.z)
	quit(0 if crossed and filter.global_position.z > actor.global_position.z else 1)
