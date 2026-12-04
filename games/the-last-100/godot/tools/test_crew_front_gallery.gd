extends SceneTree

const SCENE := preload("res://scenes/bunker_cutaway.tscn")
const POSTS := ["room.ventilation", "room.water-treatment", "room.hydroponics", "room.dormitory"]


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var scene := SCENE.instantiate()
	root.add_child(scene)
	for frame in range(5):
		await process_frame
	var shell := scene.get_node("BunkerShell")
	var lower := shell.get_node_or_null("CrewGalleryLower") as CSGBox3D
	var upper := shell.get_node_or_null("CrewGalleryUpper") as CSGBox3D
	var annex := shell.get_node_or_null("Rooms/room.classroom/CrewGalleryAnnex") as CSGBox3D
	if lower == null or upper == null or annex == null:
		_fail("The main decks and optional annex must provide a front gallery in the actual game scene.")
		return
	var rooms := shell.get_node("Rooms")
	var people: Array = []
	var assignments := {}
	for index in range(POSTS.size()):
		var id := "test-crew-%d" % index
		var room: Node3D = rooms.get_node(POSTS[index])
		var props := room.get_node_or_null("Props") as Node3D
		if props:
			props.show()
			props.set_meta(Last100BunkerBayState.META_PROPS_VISIBLE, true)
		people.append({"id": id, "displayName": id, "roleTag": "scavenge"})
		assignments[id] = {"label": id, "room": POSTS[index], "active": true}
	Last100BunkerInhabitants._apply_dormitory_bodies(scene, people, assignments, true)
	var bodies := shell.get_node(Last100BunkerInhabitants.HOLDER_NAME)
	if bodies.get_child_count() != POSTS.size():
		_fail("Expected one real resident actor at each test post.")
		return
	for frame in range(225):
		await process_frame
		if not is_instance_valid(bodies):
			_fail("The resident actors were unexpectedly replaced during the route.")
			return
		for body in bodies.get_children():
			var room: Node3D = body.get_meta("job_room")
			var floor := room.get_node("Shell/Floor") as CSGBox3D
			var floor_front := floor.to_global(Vector3(0, floor.size.y * 0.5, floor.size.z * 0.5))
			var slab := lower if room.position.y < 3.0 else upper
			var edge := slab.to_local(floor_front)
			var top := slab.size.y * 0.5
			if absf(edge.y - top) > 0.001 or absf(edge.z + slab.size.z * 0.5) > 0.035:
				_fail("The gallery must meet the real room-floor edge at the same height: %s" % room.name)
				return
			var foot := slab.to_local(body.global_position)
			var rig: bool = body.has_node("CrewRigPreview")
			var expected_depth := 3.58 if rig else 3.2
			var footprint := 0.60 if rig else 0.15
			if absf(room.to_local(body.global_position).z - expected_depth) > 0.025:
				_fail("The resident route uses the wrong depth for its visible model: %s" % body.get_meta("person_id"))
				return
			if absf(foot.y - top) > 0.025 or absf(foot.x) + 0.20 > slab.size.x * 0.5 or absf(foot.z) + footprint > slab.size.z * 0.5:
				_fail("Crew actor %s left the supported gallery route at %s." % [body.get_meta("person_id"), foot])
				return
	Last100BunkerBayState.apply_bay_progress(scene, [])
	var annex_hidden := not annex.is_visible_in_tree()
	Last100BunkerBayState.apply_bay_progress(scene, ["room.classroom"])
	var annex_expected_visible := not OS.has_feature("mobile")
	var upper_end := upper.to_global(Vector3(upper.size.x * 0.5, upper.size.y * 0.5, 0.0))
	var annex_start := annex.to_global(Vector3(-annex.size.x * 0.5, annex.size.y * 0.5, 0.0))
	if not annex_hidden or annex.is_visible_in_tree() != annex_expected_visible or upper_end.distance_to(annex_start) > 0.001:
		_fail("Annex must meet the upper gallery and follow classroom visibility. Hidden: %s, shown: %s, ends: %s / %s" % [annex_hidden, annex.is_visible_in_tree(), upper_end, annex_start])
		return
	print("PASS front gallery meets four room floors and supports the crew route across 225 frames")
	scene.queue_free()
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
