extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(ok: bool, message: String) -> void:
	if not ok:
		failures.append(message)
		push_error(message)

func _body(holder: Node, person_id: String) -> Node3D:
	for candidate in holder.get_children():
		if candidate.get_meta("person_id", "") == person_id:
			return candidate as Node3D
	return null

func _inside_station(body: Node3D) -> bool:
	var room: Node3D = body.get_meta("job_room")
	var local := room.to_local(body.global_position)
	# Existing visual path is just in front of the room frame at z=3.2.
	# Check the body's pivot against the side-wall opening, floor and front lane.
	return absf(local.x) <= 3.1 and absf(local.y + 1.86) < 0.03 and absf(local.z - 3.2) < 0.03

func _run() -> void:
	var test_root := Node3D.new()
	root.add_child(test_root)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	test_root.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	for name in ["room_ventilation", "room_water_treatment", "room_generator", "room_dormitory"]:
		rooms.add_child((load("res://scenes/rooms/%s.tscn" % name) as PackedScene).instantiate())
	var people := [
		{"id":"ash", "displayName":"Ash", "roleTag":"scavenge"},
		{"id":"rook", "displayName":"Rook", "roleTag":"repair"},
		{"id":"mira", "displayName":"Mira", "roleTag":"scavenge"},
	]
	var jobs := {
		"ash":{"label":"Air", "room":"room.ventilation", "active":true},
		"rook":{"label":"Water · paused", "room":"room.water-treatment", "active":false},
	}
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, people, jobs, true)
	var holder := shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	var ash := _body(holder, "ash")
	var rook := _body(holder, "rook")
	var mira := _body(holder, "mira")
	if ash == null or rook == null or mira == null:
		_check(false,"Every known ID must have a body")
		quit(1)
		return
	_check(str(ash.get_meta("job_room").name) == "room.ventilation" and str(rook.get_meta("job_room").name) == "room.water-treatment", "Bodies must stay at the assigned stations")
	var home: Vector3 = ash.get_meta("home_pos")
	var ash_sprite := ash.get_node("Sprite") as Sprite3D
	var rook_sprite := rook.get_node("Sprite") as Sprite3D
	var mira_sprite := mira.get_node("Sprite") as Sprite3D
	var ash_start := ash.position
	var rook_start := rook.position
	var mira_start := mira.position
	var moved := false
	var worked := false
	var returned := false
	var deadline := Time.get_ticks_msec() + 8500
	while Time.get_ticks_msec() < deadline:
		await create_timer(0.05).timeout
		_check(_inside_station(ash) and _inside_station(rook) and _inside_station(mira), "A body pivot crossed its room side walls or left the front lane")
		_check(rook.position.distance_to(rook_start) < 0.015 and mira.position.distance_to(mira_start) < 0.015, "Paused/unassigned bodies must not travel")
		_check(rook_sprite.texture == Last100BewohnerPortrait.texture_for(people[1], "idle") and mira_sprite.texture == Last100BewohnerPortrait.texture_for(people[2], "idle"), "Paused/unassigned bodies must keep their own idle pose")
		var distance := ash.position.distance_to(ash_start)
		moved = moved or distance > 0.06
		if ash_sprite.texture == Last100BewohnerPortrait.texture_for(people[0], "work"):
			worked = true
		if moved and worked and ash.position.distance_to(home) < 0.025 and ash_sprite.texture == Last100BewohnerPortrait.texture_for(people[0], "idle"):
			returned = true
			break
	_check(moved, "Assigned body must visibly walk")
	_check(worked, "Assigned body must use its own work pose")
	_check(returned, "Assigned body must return to the original slot and idle after work; no one-way drift")
	# An active-to-paused refresh must cancel old beat tweens; reactivation
	# must start a fresh beat for the same identity and confirmed station.
	var active_holder := holder
	var paused_jobs := jobs.duplicate(true)
	paused_jobs["ash"] = {"label":"Air · paused", "room":"room.ventilation", "active":false}
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, people, paused_jobs, true)
	_check(not active_holder.is_inside_tree(), "Pausing must detach the old animated holder")
	holder = shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	ash = _body(holder, "ash")
	var paused_start := ash.position
	await create_timer(1.6).timeout
	_check(ash.position.distance_to(paused_start) < 0.015 and (ash.get_node("Sprite") as Sprite3D).texture == Last100BewohnerPortrait.texture_for(people[0], "idle"), "Paused person must remain idle without previous work tween")
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, people, jobs, true)
	holder = shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	ash = _body(holder, "ash")
	var restart := ash.position
	var restart_walk := false
	deadline = Time.get_ticks_msec() + 2500
	while Time.get_ticks_msec() < deadline:
		await create_timer(0.05).timeout
		_check(_inside_station(ash), "Reactivated person left the station lane")
		if ash.position.distance_to(restart) > 0.06:
			restart_walk = true
			break
	_check(restart_walk and str(ash.get_meta("person_id")) == "ash", "Reactivation must restart the same person's station walk")
	# Reorder in the same room while a beat is active: no crossing walls, duplicate
	# bodies or lingering old-holder tweens; this does not assert inter-floor routing.
	var old_holder := holder
	var reordered := [people[2], people[0], people[1]]
	var changed := jobs.duplicate(true)
	changed["mira"] = {"label":"Air helper", "room":"room.ventilation", "active":true}
	changed["ash"] = {"label":"Air revised", "room":"room.ventilation", "active":true}
	Last100BunkerInhabitants._apply_dormitory_bodies(test_root, reordered, changed, true)
	_check(not old_holder.is_inside_tree(), "Refresh must detach the old tween owner immediately")
	holder = shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	ash = _body(holder,"ash")
	_check(holder.get_child_count() == 3 and ash != null, "Refresh must preserve exactly one body per identity")
	if ash:
		var new_home: Vector3 = ash.get_meta("home_pos")
		var arrived := false
		deadline = Time.get_ticks_msec() + 5000
		while Time.get_ticks_msec() < deadline:
			await create_timer(0.05).timeout
			_check(_inside_station(ash), "Same-bay job change crossed a side wall or left the front lane")
			if ash.position.distance_to(new_home) < 0.04:
				arrived = true
				break
		_check(arrived, "Same-bay job change must reach its new slot")
	if failures.is_empty():
		print("PASS crew station walk/work/rest, safe lane, identity, paused/unassigned and refresh")
	test_root.queue_free()
	quit(0 if failures.is_empty() else 1)
