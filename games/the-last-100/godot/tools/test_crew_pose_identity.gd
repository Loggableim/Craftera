extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	for role in ["scavenge", "repair", "grow", "guard", "care", "unknown"]:
		for archetype in ["generalist", "expert"]:
			for id in ["one", "two"]:
				var person := {"roleTag": role, "archetype": archetype, "id": id}
				var family := ""
				for pose in ["idle", "walk", "work"]:
					var path := Last100BewohnerPortrait.path_for(person, pose)
					if not ResourceLoader.exists(path):
						_fail("Missing pose: " + path)
						return
					var pose_family := path.get_file().get_slice("_", 0)
					if family != "" and family != pose_family:
						_fail("Identity changed for %s / %s / %s: %s to %s" % [role, archetype, id, family, pose_family])
						return
					family = pose_family
	var test_root := Node3D.new()
	root.add_child(test_root)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	test_root.add_child(shell)
	var bays := Node3D.new()
	bays.name = "Rooms"
	shell.add_child(bays)
	shell.position = Vector3(3, 2, -1)
	bays.position = Vector3(5, 1, 0)
	for scene in ["room_dormitory", "room_generator", "room_water_treatment", "room_ventilation", "room_workshop", "room_storage"]:
		var room := (load("res://scenes/rooms/%s.tscn" % scene) as PackedScene).instantiate()
		bays.add_child(room)
	Last100RunState.set_built_room_ids([])
	if Last100BunkerInhabitants._resolve_job_room(bays, "repair").name != "room.generator":
		_fail("Unbuilt workshop must use an operational starter fallback")
		return
	Last100RunState.set_built_room_ids(["room.workshop"])
	if Last100BunkerInhabitants._resolve_job_room(bays, "repair").name != "room.workshop":
		_fail("Built workshop must be selected for repair")
		return
	Last100BunkerBayState.apply_bay_progress(test_root, [])
	if Last100BunkerInhabitants._resolve_job_room(bays, "repair").name != "room.generator":
		_fail("Projected unbuilt room must override stale saved build state")
		return
	Last100BunkerBayState.apply_bay_progress(test_root, ["room.workshop"])
	Last100RunState.set_built_room_ids([])
	if Last100BunkerInhabitants._resolve_job_room(bays, "repair").name != "room.workshop":
		_fail("Projected built room must override stale saved build state")
		return
	var crew := [{"id": "a", "displayName": "A", "roleTag": "repair"}, {"id": "b", "displayName": "B", "roleTag": "repair"}, {"id": "c", "displayName": "C", "roleTag": "scavenge"}, {"id": "d", "displayName": "D", "roleTag": "scavenge"}]
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, crew)
	var initial_holder := shell.get_node_or_null("InhabitantBodies")
	if initial_holder == null:
		_fail("Crew holder must be outside Rooms")
		return
	for index in range(crew.size()):
		var label := initial_holder.get_child(index).get_node("Name") as Label3D
		if label.text != "%s\n%s" % [crew[index]["id"].to_upper(), crew[index]["roleTag"]]:
			_fail("Each figure must keep a compact name and role during its job beat")
			return
		if label.pixel_size < 0.0065 or label.font_size < 30:
			_fail("Crew labels must be large enough for the mobile cutaway")
			return
	var moving := initial_holder.get_child(0) as Node3D
	var before := moving.global_position
	Last100BunkerBayState.apply_bay_progress(test_root, ["room.workshop"])
	if initial_holder.find_child("ExpandableBayRim", true, false) or moving.global_position.distance_to(before) > 0.001:
		_fail("BayState must not create a crew rim or move the crew")
		return
	if not await _observe_walk(moving, null, moving.position, false):
		_fail("Crew animation must continue after BayState")
		return
	var previous := initial_holder
	var previous_member := previous.get_child(0)
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, crew)
	if previous.is_inside_tree() or previous_member.is_inside_tree():
		_fail("Refresh must detach old animated bodies immediately")
		return
	var holder := shell.get_node_or_null("InhabitantBodies")
	if holder == null or holder.get_child_count() != 4:
		_fail("Refresh must replace the single crew holder without duplicates")
		return
	var positions := {}
	var counts := {}
	for member in holder.get_children():
		var room: Node3D = member.get_meta("job_room")
		var local: Vector3 = room.to_local(member.global_position)
		var slot := int(counts.get(room.name, 0))
		counts[room.name] = slot + 1
		var expected := Vector3(-2.25 + float(slot) * 1.5, -1.86, 3.2)
		if local.distance_to(expected) > 0.001:
			_fail("Crew world position must match its assigned room-local slot")
			return
		var key := str(room.name) + str(local)
		if positions.has(key):
			_fail("Crew members must have separate room slots")
			return
		positions[key] = true
	Last100BunkerBayState.apply_bay_progress(test_root, [])
	Last100BunkerBayState.apply_bay_progress(test_root, ["room.workshop"])
	if holder.find_child("ExpandableBayRim", true, false):
		_fail("Repeated BayState passes must not add a crew rim")
		return
	await create_timer(0.2).timeout
	if is_instance_valid(previous):
		_fail("Refresh must free old animated bodies")
		return
	await create_timer(1.2).timeout
	for index in range(crew.size()):
		var label := holder.get_child(index).get_node("Name") as Label3D
		if label.text != "%s\n%s" % [crew[index]["displayName"], crew[index]["roleTag"]]:
			_fail("Name and role must remain stable after arrival")
			return
	test_root.queue_free()
	var repair := {"roleTag": "repair", "id": "repair"}
	var guard := {"roleTag": "guard", "id": "guard"}
	if Last100BewohnerPortrait.path_for(repair, "work") == Last100BewohnerPortrait.path_for(guard, "work"):
		_fail("Repair and guard must have distinct work poses")
		return
	var body := Last100BunkerInhabitants._make_sprite_body(repair, 0)
	root.add_child(body)
	var sprite := body.get_node("Sprite") as Sprite3D
	Last100BunkerInhabitants._start_work_loop(body, repair, 0)
	if not await _observe_work_cycle(sprite, repair):
		_fail("Repairer must move in the work pose and then return to idle")
		return
	body.queue_free()
	var rooms := Node3D.new()
	root.add_child(rooms)
	var dorm := Node3D.new()
	dorm.name = "room.dormitory"
	rooms.add_child(dorm)
	body = Last100BunkerInhabitants._make_sprite_body(repair, 0)
	dorm.add_child(body)
	sprite = body.get_node("Sprite") as Sprite3D
	var start := body.position
	Last100BunkerInhabitants._play_job_beat(root, rooms, dorm, body, repair)
	if not await _observe_walk(body, sprite, start, true):
		_fail("Walking must combine travel with a visible step motion")
		return
	await create_timer(2.6).timeout
	if body.scale.distance_to(Vector3.ONE) > 0.01:
		_fail("Job beat must restore body scale")
		return
	rooms.queue_free()
	print("PASS: crew pose families and repeating work loop")
	quit(0)


func _observe_walk(body: Node3D, sprite: Sprite3D, start: Vector3, require_steps: bool) -> bool:
	var deadline := Time.get_ticks_msec() + 4000
	var moved := false
	var stepped := not require_steps
	while Time.get_ticks_msec() < deadline:
		await process_frame
		if not is_instance_valid(body):
			return false
		moved = moved or body.position.distance_to(start) >= 0.01
		if is_instance_valid(sprite):
			stepped = stepped or absf(sprite.rotation.z) >= 0.02
		if moved and stepped:
			return true
	return false


func _observe_work_cycle(sprite: Sprite3D, person: Dictionary) -> bool:
	var deadline := Time.get_ticks_msec() + 6000
	var worked := false
	while Time.get_ticks_msec() < deadline:
		await process_frame
		if not is_instance_valid(sprite):
			return false
		if sprite.texture == Last100BewohnerPortrait.texture_for(person, "work") and absf(sprite.rotation.z) >= 0.02:
			worked = true
		if worked and sprite.texture == Last100BewohnerPortrait.texture_for(person, "idle"):
			return true
	return false

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

