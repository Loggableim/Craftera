extends SceneTree

var failures: Array[String] = []
var outside: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene := Node3D.new()
	root.add_child(scene)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	scene.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	var roles := [["air", "room_ventilation", "room.ventilation"], ["water", "room_water_treatment", "room.water-treatment"], ["food", "room_hydroponics", "room.hydroponics"], ["dorm", "room_dormitory", "room.dormitory"]]
	var people: Array = []
	var assignments := {}
	for i in range(roles.size()):
		var room := (load("res://scenes/rooms/%s.tscn" % roles[i][1]) as PackedScene).instantiate() as Node3D
		room.position.x = float(i) * 10.0
		rooms.add_child(room)
		var props := room.get_node_or_null("Props") as Node3D
		if props:
			props.visible = true
			props.set_meta(Last100BunkerBayState.META_PROPS_VISIBLE, true)
		people.append({"id": roles[i][0], "displayName": roles[i][0], "roleTag": "scavenge"})
		assignments[roles[i][0]] = {"label": roles[i][0], "room": roles[i][2], "active": true}
	Last100BunkerInhabitants._apply_dormitory_bodies(scene, people, assignments, true)
	var holder := shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	if holder.get_child_count() != 4:
		push_error("Expected four resident bodies")
		quit(1)
		return
	var deadline := Time.get_ticks_msec() + 3700
	var samples := 0
	while Time.get_ticks_msec() < deadline:
		await create_timer(0.10).timeout
		samples += 1
		for body in holder.get_children():
			var room: Node3D = body.get_meta("job_room")
			var floor := room.get_node("Shell/Floor") as CSGBox3D
			var foot := floor.to_local(body.global_position)
			var half := floor.size * 0.5
			var name := str(room.name)
			var note := "%s foot %s floor half %s" % [name, foot, half]
			if absf(foot.y - half.y) > 0.025:
				if not failures.has(name + ":height"):
					failures.append(name + ":height")
					print("FAIL SOLE HEIGHT ", note)
			if absf(foot.x) > half.x or absf(foot.z) > half.z:
				if not outside.has(name):
					outside.append(name)
					print("KNOWN OUTSIDE FLOOR ", note)
			var local := room.to_local(body.global_position)
			if absf(local.x) > 3.1:
				if not failures.has(name + ":wall"):
					failures.append(name + ":wall")
					print("OUTSIDE SIDE-WALL ", note)
	print("CHECK frames=", samples, " floor-y=top, world-body-pivot; includes walking and work; no sprite/props collision proof")
	if failures.is_empty():
		print("PASS measured height and side bounds; floor-front debt=", outside)
	else:
		print("FAIL height or side bounds: ", failures)
	scene.queue_free()
	quit(0 if failures.is_empty() else 1)
