extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	Last100RunState.ensure_loaded()
	var support := ["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"]
	var supply := ["room.ventilation", "room.water-treatment", "room.hydroponics", "room.generator"]
	Last100RunState.set_built_room_ids(support + ["room.hydroponics"])
	Last100RunState.set_materials({"wood": 3000, "metal": 3000, "construction-material": 3000})
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	for level in range(1, 4):
		for room in support: assert(Last100RunState.upgrade_support_room(room))
		for room in supply: assert(Last100RunState.upgrade_supply_room(room))
		assert(Last100RunState.upgrade_dormitory())
		Last100BunkerProps.apply_support_upgrades(scene)
		for room_id in support + supply + ["room.dormitory"]:
			var room = scene.get_node("BunkerShell/Rooms/" + room_id)
			var holder = room.get_node_or_null("SupportUpgradeVisuals")
			if holder == null or holder.get_child_count() != level:
				push_error("Missing %s overlays at level %d" % [room_id, level])
				quit(1)
				return
			if level >= 2:
				var ids := {}
				for sprite in holder.get_children(): ids[sprite.texture.get_instance_id()] = true
				var expected_distinct := level
				if ids.size() < expected_distinct:
					push_error("Room stages must use distinct graphics: " + room_id)
					quit(1)
					return
			for sprite in holder.get_children():
				if sprite.texture == null or sprite.position.z >= 3.2:
					push_error("Missing texture or blocking gallery: " + room_id)
					quit(1)
					return
	print("PASS eleven rooms: all overlay levels behind gallery")
	scene.queue_free()
	quit()
