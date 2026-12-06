extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _bounds(camera: Camera3D, label: Label3D) -> Rect2:
	var font: Font = label.font if label.font else ThemeDB.fallback_font
	var pixels := font.get_multiline_string_size(label.text, HORIZONTAL_ALIGNMENT_CENTER, -1, label.font_size) + Vector2.ONE * float(label.outline_size * 2)
	return Last100BunkerInhabitants._crew_projection_envelope(camera, label, pixels * label.pixel_size)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size = Vector2i(1280, 720)
	Last100RunState.reset()
	var people := [
		{"id":"rook", "displayName":"Rook", "roleTag":"scavenge"},
		{"id":"mira", "displayName":"Mira", "roleTag":"scavenge"},
		{"id":"ash", "displayName":"Ash", "roleTag":"scavenge"},
		{"id":"holt", "displayName":"Holt", "roleTag":"scavenge"},
	]
	Last100RunState.set_crew_roster(people)
	var bunker := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	root.add_child(bunker)
	for frame in range(3): await process_frame
	var rig := bunker.get_node("CameraRig") as Node3D
	rig.set_process(false)
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	var camera := rig.get_node("Camera3D") as Camera3D
	camera.size = 19.5
	for extent in [Vector2i(2392, 1080), Vector2i(960, 540)]:
		root.size = extent
		Last100BunkerInhabitants._render_crew(bunker, people, {}, true)
		await process_frame
		var strip := bunker.get_node("InhabitantStrip")
		var cards := strip.find_child("InhabitantList", true, false)
		for card in cards.get_children():
			_check((card.get_child(2) as Label).text == "Unassigned", "Unassigned crew card must not imply a work posting")
		var bodies := bunker.get_node("BunkerShell/InhabitantBodies").get_children()
		_check(bodies.size() == 4, "Four founders must remain visible")
		var ids := {}
		for body in bodies:
			var id := str(body.get_meta("person_id", ""))
			ids[id] = true
			var label := body.get_node("Name") as Label3D
			_check(label.text == id.capitalize(), "3D unassigned founder must show only their name for " + id + ": " + label.text)
			_check(not bool(body.get_meta("supply_active", true)), "Unassigned must not claim active shift")
		_check(ids.size() == 4 and ids.has("rook") and ids.has("mira") and ids.has("ash") and ids.has("holt"), "Founder IDs must remain unique")
		for a in range(bodies.size()):
			for b in range(a + 1, bodies.size()):
				var first := _bounds(camera, bodies[a].get_node("Name") as Label3D)
				var second := _bounds(camera, bodies[b].get_node("Name") as Label3D)
				_check(not first.intersects(second), "Founder labels overlap at %s: %s vs %s (%s / %s)" % [extent, bodies[a].get_meta("person_id"), bodies[b].get_meta("person_id"), first, second])
	await create_timer(2.0).timeout
	for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
		var id := str(body.get_meta("person_id", ""))
		var person: Dictionary = {}
		for row in people:
			if row.id == id: person = row
		var sprite := body.get_node("Sprite") as Sprite3D
		_check(sprite.texture == Last100BewohnerPortrait.texture_for(person, "idle") and absf(sprite.rotation.z) < 0.001, "Unassigned founder must not play work or walk pose: " + id)
	var assigned := {"rook":{"label":"Air", "room":"room.ventilation", "active":true}, "mira":{"label":"Water · paused", "room":"room.water-treatment", "active":false}}
	Last100BunkerInhabitants._render_crew(bunker, people, assigned, true)
	var holder := bunker.get_node("BunkerShell/InhabitantBodies")
	for body in holder.get_children():
		var id := str(body.get_meta("person_id", ""))
		var label := body.get_node("Name") as Label3D
		if id == "rook":
			_check(label.text.contains("Air") and bool(body.get_meta("supply_active", false)), "Assigned Air must stay active")
		elif id == "mira":
			_check(label.text.contains("Water · paused") and not bool(body.get_meta("supply_active", true)), "Paused water must remain paused")
	people.append({"id":"ivy", "displayName":"Ivy", "roleTag":"scavenge"})
	var mixed := {"rook":{"label":"Water", "room":"room.water-treatment", "active":true}, "mira":{"label":"Air", "room":"room.ventilation", "active":true}}
	for extent in [Vector2i(2392, 1080), Vector2i(960, 540)]:
		root.size = extent
		Last100BunkerInhabitants._render_crew(bunker, people, mixed, true)
		for pose in range(2):
			if pose == 0: await process_frame
			else: await create_timer(1.45).timeout
			var bodies := bunker.get_node("BunkerShell/InhabitantBodies").get_children()
			var actual := {}
			for body in bodies: actual[str(body.get_meta("person_id", ""))] = true
			_check(actual.size() == 4 and actual.has("rook") and actual.has("mira") and actual.has("ash") and actual.has("holt"), "Audit case must render both assigned and two unassigned people")
			for a in range(bodies.size()):
				for b in range(a + 1, bodies.size()):
					var first := _bounds(camera, bodies[a].get_node("Name") as Label3D)
					var second := _bounds(camera, bodies[b].get_node("Name") as Label3D)
					_check(not first.intersects(second), "Mixed audit labels overlap at %s pose %d: %s vs %s (%s / %s)" % [extent, pose, bodies[a].get_meta("person_id"), bodies[b].get_meta("person_id"), first, second])
	if failures.is_empty(): print("PASS founder IDs, unassigned text, projected bounds at Redmi and 960, active/paused jobs and five-person audit case")
	quit(0 if failures.is_empty() else 1)
