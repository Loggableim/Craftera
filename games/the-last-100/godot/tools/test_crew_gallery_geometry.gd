extends SceneTree

# Diagnostic only: extents below are sampled skin vertices from one pilot rig,
# not guaranteed limits for other rigs, clips, interpolation, or mesh collision.
const WALK_FOOT_MIN := Vector3(-0.223, -0.049, -0.456)
const WALK_FOOT_MAX := Vector3(0.240, 0.294, 0.493)
const GALLERY_Z_MIN := 2.95
const GALLERY_Z_MAX := 3.90

func _initialize() -> void:
	call_deferred("_run")

func _room_box(room: Node3D, node: Node3D, local_box: AABB) -> AABB:
	var out := AABB(room.to_local(node.to_global(local_box.position)), Vector3.ZERO)
	for i in range(1, 8):
		out = out.expand(room.to_local(node.to_global(local_box.get_endpoint(i))))
	return out

func _obstacles(room: Node3D) -> Array:
	var out := []
	for item in room.find_children("*", "", true, false):
		if not item is Node3D or not item.is_visible_in_tree() or item.name == "Floor":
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
		if box.size.x > 0 and box.size.y > 0 and box.size.z > 0:
			out.append({"path": str(room.get_path_to(item)), "box": _room_box(room, item, box)})
	return out

func _foot_box(origin: Vector3, yaw: float) -> AABB:
	var rot := Basis(Vector3.UP, yaw)
	var source := AABB(WALK_FOOT_MIN, WALK_FOOT_MAX - WALK_FOOT_MIN)
	var out := AABB(origin + rot * source.position, Vector3.ZERO)
	for i in range(1, 8):
		out = out.expand(origin + rot * source.get_endpoint(i))
	return out

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var scene := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	root.add_child(scene)
	# Let PresentationRoot finish deferred starter projection before building Hydro.
	await process_frame
	await process_frame
	Last100BunkerBayState.apply_bay_progress(scene, ["room.hydroponics"])
	Last100BunkerProps.apply(scene)
	await process_frame
	var shell := scene.get_node("BunkerShell") as Node3D
	var rooms := shell.get_node("Rooms") as Node3D
	var lower := shell.get_node("CorridorDeckLower") as CSGBox3D
	var upper := shell.get_node("CorridorDeckUpper") as CSGBox3D
	var fail := false
	for room_name in ["room.ventilation", "room.water-treatment", "room.hydroponics", "room.dormitory"]:
		var room := rooms.get_node(room_name) as Node3D
		var floor := room.get_node("Shell/Floor") as CSGBox3D
		var top_local: float = floor.position.y + floor.size.y * 0.5
		var top_shell: float = shell.to_local(room.to_global(Vector3(0, top_local, 0))).y
		var deck := upper if room_name in ["room.hydroponics", "room.dormitory"] else lower
		var deck_top: float = deck.position.y + deck.size.y * 0.5
		var gap := top_shell - deck_top
		var floor_front := floor.position.z + floor.size.z * 0.5
		var floor_half_x := floor.size.x * 0.5
		var deck_back := deck.position.z - deck.size.z * 0.5
		var obstacles := _obstacles(room)
		print("ROOM ", room_name, " floor_y=", top_local, " shell_top=", top_shell, " floor_front_z=", floor_front, " candidate_z=", GALLERY_Z_MIN, "..", GALLERY_Z_MAX, " existing_deck_back=", deck_back, " deck_top=", deck_top, " deck_step=", gap, " obstacles=", obstacles.size())
		if absf(top_local - (-1.86)) > 0.001 or absf(floor_front - 2.925) > 0.001:
			push_error("Room baseline changed: " + room_name)
			fail = true
		for slot in range(4):
			var min_margin := 100.0
			var hits := {}
			var min_z := INF
			var max_z := -INF
			for yaw in [0.0, PI * 0.5, -PI * 0.5]:
				for dx in [0.0, 0.125, 0.25]:
					var pivot := Vector3(-2.25 + slot * 1.5 + float(dx), top_local, 3.2)
					var foot := _foot_box(pivot, yaw)
					var z0 := foot.position.z
					var z1 := foot.end.z
					min_z = minf(min_z, z0)
					max_z = maxf(max_z, z1)
					min_margin = minf(min_margin, minf(minf(z0 - GALLERY_Z_MIN, GALLERY_Z_MAX - z1), minf(foot.position.x + floor_half_x, floor_half_x - foot.end.x)))
					for obstacle in obstacles:
						if foot.intersects(obstacle.box):
							hits[obstacle.path] = true
			print("SLOT ", room_name, " ", slot, " pivot_z=3.2 supported=true sampled_foot_z=", min_z, "..", max_z, " min_edge_margin=", min_margin, " sample_hits=", hits.keys())
			if 3.2 < GALLERY_Z_MIN or 3.2 > GALLERY_Z_MAX:
				fail = true
	print("LIMIT: gallery is hypothetical; skin envelope is sampled Walk foot vertices only, y includes observed penetration; AABBs are conservative, rotations and other clips/poses/interpolation not exhaustive; no visibility, hand envelope, actual collision or support mesh claimed.")
	if not fail:
		print("PASS diagnostic only: baseline measured, clearance is not certified")
	scene.queue_free()
	quit(1 if fail else 0)
