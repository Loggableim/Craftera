extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _body(test_root: Node, id: String) -> Node3D:
	var holder := test_root.get_node_or_null("BunkerShell/InhabitantBodies")
	if holder:
		for child in holder.get_children():
			if str(child.get_meta("person_id", "")) == id:
				return child as Node3D
	return null

func _run() -> void:
	Last100RunState.reset()
	var crew := [
		{"id": "a", "displayName": "Ada", "roleTag": "scavenge", "archetype": "generalist"},
		{"id": "b", "displayName": "Bo", "roleTag": "scavenge", "archetype": "generalist"},
		{"id": "c", "displayName": "Cy", "roleTag": "scavenge", "archetype": "expert"},
		{"id": "d", "displayName": "Dee", "roleTag": "scavenge", "archetype": "generalist"},
	]
	Last100RunState.set_crew_roster(crew)
	Last100RunState.set_built_room_ids(["room.hydroponics"])
	Last100RunState.survival_chips["power"] = 100
	Last100RunState.survival_chips["water"] = 100
	_check(Last100RunState.set_dormitory_bed(0, "a"), "Bed assignment must succeed")
	var beds := Last100RunState.dormitory_state().duplicate(true)
	_check(Last100RunState.set_ventilation_operator("a"), "Air assignment must save")
	_check(Last100RunState.set_water_treatment_operator("b"), "Water assignment must save")
	_check(Last100RunState.set_hydroponics_operator("c"), "Food assignment must save")
	var assignments := Last100BunkerInhabitants._mobile_supply_assignments()
	for spec in [["a", "Air", "room.ventilation"], ["b", "Water", "room.water-treatment"], ["c", "Food", "room.hydroponics"]]:
		var entry: Dictionary = assignments.get(spec[0], {})
		_check(entry.get("label") == spec[1] and entry.get("room") == spec[2] and entry.get("active") == true, "Saved assignment must project active correct room: " + str(spec))
	var test_root := Node3D.new()
	root.add_child(test_root)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	test_root.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	for scene in ["room_dormitory", "room_generator", "room_water_treatment", "room_ventilation", "room_hydroponics", "room_workshop", "room_storage"]:
		rooms.add_child((load("res://scenes/rooms/%s.tscn" % scene) as PackedScene).instantiate())
	Last100BunkerBayState.apply_bay_progress(test_root, ["room.hydroponics"])
	var vent := rooms.get_node("room.ventilation") as Node3D
	for part in ["LeftWall", "RightWall", "FrontLip", "DoorFrameL", "DoorFrameR", "DoorHeader"]:
		var wall := vent.get_node("Shell/" + part) as CSGBox3D
		_check(wall.position.z + wall.size.z * 0.5 < 3.2, "Same-bay slot line must remain in front of " + part)
	Last100BunkerInhabitants._render_crew(test_root, Last100RunState.get_crew_roster(), assignments)
	for spec in [["a", "Air", "room.ventilation"], ["b", "Water", "room.water-treatment"], ["c", "Food", "room.hydroponics"]]:
		var body := _body(test_root, spec[0])
		_check(body != null, "Missing body " + spec[0])
		if body:
			_check(str(body.get_meta("job_room").name) == spec[2], "Incorrect room for " + spec[0])
			_check(bool(body.get_meta("supply_active", false)), "Active job not marked for " + spec[0])
			_check((body.get_node("Name") as Label3D).text.contains(spec[1]), "Incorrect body label for " + spec[0])
	var strip := test_root.get_node(Last100BunkerInhabitants.STRIP_NAME)
	var list := strip.find_child(Last100BunkerInhabitants.LIST_NAME, true, false)
	for i in range(3):
		_check((list.get_child(i).get_child(2) as Label).text.contains(["Air", "Water", "Food"][i]), "Strip assignment missing")
	var original := _body(test_root, "a")
	var sprite := original.get_node("Sprite") as Sprite3D
	var family := Last100BewohnerPortrait.path_for(crew[0], "idle").get_file().get_slice("_", 0)
	_check(sprite.texture.resource_path.get_file().get_slice("_", 0) == family, "Walking changed identity")
	var start := original.position
	await create_timer(0.25).timeout
	_check(original.position.distance_to(start) > 0.001, "Assigned crew should walk")
	Last100BunkerInhabitants._refresh_mobile_supply(test_root)
	_check(_body(test_root, "a") == original, "Unchanged projection must preserve body and running tweens")
	await create_timer(1.05).timeout
	_check(sprite.texture.resource_path.get_file().get_slice("_", 0) == family and sprite.texture == Last100BewohnerPortrait.texture_for(crew[0], "work"), "Work pose or identity is wrong")
	await create_timer(1.45).timeout
	_check(sprite.texture.resource_path.get_file().get_slice("_", 0) == family and sprite.texture == Last100BewohnerPortrait.texture_for(crew[0], "idle"), "Idle pose or identity is wrong")
	var prior_position := _body(test_root, "d").global_position
	_check(Last100RunState.set_ventilation_operator("d"), "Change assignment must save")
	Last100BunkerInhabitants._refresh_mobile_supply(test_root)
	var replacement := _body(test_root, "d")
	_check(replacement != null and replacement.get_meta("job_room").name == "room.ventilation", "New operator must move to ventilation")
	if replacement:
		_check((replacement.get_node("Name") as Label3D).text.contains("Air"), "New operator label must update")
		_check(replacement.global_position.distance_to(prior_position) < 0.01, "Same-room reassignment must start at prior position")
		var target: Vector3 = replacement.get_meta("home_pos")
		await create_timer(0.25).timeout
		_check(replacement.position.distance_to(target) < prior_position.distance_to(target) and replacement.position.distance_to(target) > 0.01, "Same-room reassignment must move continuously toward its slot")
		await create_timer(2.0).timeout
		_check(replacement.position.distance_to(target) <= 0.26, "Reassigned resident must reach the intended slot")
		_check((replacement.get_node("Sprite") as Sprite3D).texture.resource_path.get_file().get_slice("_", 0) == Last100BewohnerPortrait.path_for(crew[3], "idle").get_file().get_slice("_", 0), "Reassignment must retain sprite identity")
	_check(Last100RunState.dormitory_state() == beds, "Job change must not change beds")
	Last100RunState.room_devices["devices"]["device.vent-heater"]["onFire"] = true
	Last100BunkerInhabitants._refresh_mobile_supply(test_root)
	var paused := _body(test_root, "d")
	_check(paused != null and not bool(paused.get_meta("supply_active", true)), "Fire must pause operator")
	if paused:
		_check((paused.get_node("Name") as Label3D).text.contains("paused"), "Paused label must be visible")
		var paused_sprite := paused.get_node("Sprite") as Sprite3D
		await create_timer(1.5).timeout
		_check(paused_sprite.texture == Last100BewohnerPortrait.texture_for(crew[3], "idle") and absf(paused_sprite.rotation.z) < 0.001, "Paused assignment must not play work or walking loop")
	Last100RunState.flags[Last100RunState.WATER_TREATMENT_SHIFT_FLAG] = {"operatorId": "d", "lastDay": {}}
	assignments = Last100BunkerInhabitants._mobile_supply_assignments()
	_check(assignments.get("d", {}).get("label") == "Assignment conflict" and assignments.get("d", {}).get("room") == "" and not assignments.get("d", {}).get("active", true), "Duplicate saved assignment must not invent a job")
	Last100BunkerInhabitants._refresh_mobile_supply(test_root)
	var conflict := _body(test_root, "d")
	_check(conflict != null and not bool(conflict.get_meta("supply_active", true)), "Conflicted operator must not work")
	_check(Last100RunState.dormitory_state() == beds, "Conflict must not change beds")
	test_root.queue_free()
	if failures.is_empty():
		print("PASS: saved mobile assignments, identity, animation, refresh, paused/conflict and independent bed")
	quit(0 if failures.is_empty() else 1)
