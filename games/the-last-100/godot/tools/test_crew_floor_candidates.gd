extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _room_box(room: Node3D, object: Node3D, box: AABB) -> AABB:
	var initial := room.to_local(object.to_global(box.position))
	var out := AABB(initial, Vector3.ZERO)
	for corner in range(1, 8):
		out = out.expand(room.to_local(object.to_global(box.get_endpoint(corner))))
	return out

func _obstacles(room: Node3D) -> Array:
	var out: Array = []
	for item in room.find_children("*", "", true, false):
		if not item is Node3D or not item.is_visible_in_tree():
			continue
		if item.name == "Floor":
			continue
		var box := AABB()
		if item is CSGBox3D:
			box = AABB(-item.size * 0.5, item.size)
		elif item is CSGCylinder3D:
			var half := Vector3(item.radius, item.height * 0.5, item.radius)
			box = AABB(-half, half * 2.0)
		elif item is MeshInstance3D and item.mesh != null:
			box = item.get_aabb()
		else:
			continue
		if box.size.x <= 0.0 or box.size.y <= 0.0 or box.size.z <= 0.0:
			continue
		out.append({"path":str(room.get_path_to(item)), "box":_room_box(room, item, box)})
	return out

func _run() -> void:
	var root_node := Node3D.new()
	root.add_child(root_node)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	root_node.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	var names := ["room_ventilation", "room_water_treatment", "room_hydroponics", "room_dormitory"]
	for i in range(names.size()):
		var room := (load("res://scenes/rooms/%s.tscn" % names[i]) as PackedScene).instantiate() as Node3D
		room.position.x = float(i) * 10.0
		rooms.add_child(room)
	Last100BunkerProps.apply(root_node)
	var body := Last100BunkerInhabitants._make_sprite_body({"id":"air", "roleTag":"repair"}, 0)
	root_node.add_child(body)
	await process_frame
	var rig := body.get_node_or_null("CrewRigPreview")
	if rig:
		var meshes := rig.find_children("*", "MeshInstance3D", true, false)
		for mesh in meshes:
			print("RIG STATIC BIND AABB body-local=", _room_box(body, mesh, mesh.get_aabb()), " clip-deformed bounds not measured")
	else:
		print("RIG not enabled; run with -- --crew-rig-preview=air")
	for room in rooms.get_children():
		var obstacles := _obstacles(room)
		var floor := room.get_node("Shell/Floor") as CSGBox3D
		var top := floor.position.y + floor.size.y * 0.5
		for depth in [1.0, 1.4, 1.5, 1.7, 2.0, 2.2, 2.25, 2.5, 2.6]:
			for slot in range(4):
				var hits := {}
				for offset in [0.0, 0.125, 0.25]:
					# Conservative generic envelope: 1.15 wide, 1.75 tall, 0.24 deep.
					# Actual billboards are camera-facing and rig animation AABB may differ.
					var x: float = -2.25 + float(slot) * 1.5 + float(offset)
					var actor := AABB(Vector3(x - 0.575, top, depth - 0.12), Vector3(1.15, 1.75, 0.24))
					for obstacle in obstacles:
						if actor.intersects(obstacle.box):
							hits[obstacle.path] = true
				print("CANDIDATE room=",room.name," z=",depth," slot=",slot," hits=",hits.keys()," scanned=",obstacles.size())
	if rig:
		var rig_meshes := rig.find_children("*", "MeshInstance3D", true, false)
		for room in rooms.get_children():
			var obstacles := _obstacles(room)
			var floor := room.get_node("Shell/Floor") as CSGBox3D
			var top := floor.position.y + floor.size.y * 0.5
			for depth in [1.0, 1.4, 1.5, 1.7, 2.0, 2.2, 2.25, 2.5, 2.6]:
				for slot in range(4):
					var hits := {}
					for yaw in [0.0, PI * 0.5, -PI * 0.5]:
						rig.rotation.y = yaw
						for offset in [0.0, 0.125, 0.25]:
							var x: float = -2.25 + float(slot) * 1.5 + float(offset)
							body.global_position = room.to_global(Vector3(x, top, depth))
							for mesh in rig_meshes:
								var actor := _room_box(room, mesh, mesh.get_aabb())
								for obstacle in obstacles:
									if actor.intersects(obstacle.box):
										hits[obstacle.path] = true
					print("RIG CANDIDATE room=",room.name," z=",depth," slot=",slot," yaw=0,+/-90deg hits=",hits.keys())
	print("LIMIT generic envelope vs transformed CSG boxes/cylinders and static MeshInstance AABBs and currently attached props; imported visibility/animation, complete paths, actual rig/sprite silhouettes and occlusion need separate validation")
	root_node.queue_free()
	quit()
