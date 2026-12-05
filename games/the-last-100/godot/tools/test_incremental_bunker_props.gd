extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	for i in 2: await process_frame
	var deadline := Time.get_ticks_msec() + 30000
	while not scene.has_meta("props_loading_complete") and Time.get_ticks_msec() < deadline:
		await process_frame
	if not scene.has_meta("props_loading_complete"):
		push_error("Incremental props did not complete")
		quit(1)
		return
	for room_id in Last100BunkerProps.MESH_PLACEMENTS:
		var room = scene.get_node_or_null("BunkerShell/Rooms/" + room_id)
		if room == null: continue
		var holder = room.get_node_or_null("Props/LootedMeshes")
		if holder == null:
			push_error("Props missing for " + room_id)
			quit(1)
			return
		var expected := {}
		for spec in Last100BunkerProps.MESH_PLACEMENTS[room_id]:
			if not Last100BunkerProps._mesh_path(spec).is_empty(): expected["Loot_" + str(spec.file).get_basename()] = true
		for node_name in expected:
			if holder.get_node_or_null(node_name) == null:
				push_error("Lost object %s in %s" % [node_name, room_id])
				quit(1)
				return
	scene.queue_free()
	await process_frame
	var cancelled = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(cancelled)
	await process_frame
	cancelled.queue_free()
	for i in 5: await process_frame
	print("PASS incremental bunker props finished and scene removal")
	quit()
