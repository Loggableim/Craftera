extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.crew_roster = [
		{"id": "return-a", "displayName": "A", "roleTag": "repair"},
		{"id": "return-b", "displayName": "B", "roleTag": "scavenge"},
	]
	for iteration in range(2):
		var bunker := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
		var rooms := bunker.get_node("BunkerShell/Rooms") as Node3D
		rooms.position += Vector3(2.0, 0.75, -1.0)
		# An early presentation call models the snapshot arriving during setup.
		bunker.call("_apply_sealed_inhabitants")
		var initial := {"work": {"residents": [{"clientResidentId": "return-a", "jobId": "job.one"}], "jobs": [{"id": "job.one", "name": "Earlier job", "roomId": "room.generator"}]}}
		var latest := {"work": {"residents": [{"clientResidentId": "return-a", "jobId": "job.two"}], "jobs": [{"id": "job.two", "name": "Latest job", "roomId": "room.generator"}]}}
		Last100BunkerInhabitants.apply_host_work(bunker, initial)
		Last100BunkerInhabitants.apply_host_work(bunker, latest)
		bunker.call("_apply_sealed_inhabitants")
		root.add_child(bunker)
		await process_frame
		await process_frame
		var holder := bunker.get_node_or_null("BunkerShell/InhabitantBodies") as Node3D
		if holder == null or holder.get_child_count() != 2:
			push_error("Return must restore both crew bodies")
			quit(1)
			return
		var counts := {}
		var latest_found := false
		for body in holder.get_children():
			if str(body.get_meta("person_id")) == "return-a":
				latest_found = str(body.get_meta("assignment_label")) == "Latest job"
			var room: Node3D = body.get_meta("job_room")
			var slot := int(counts.get(room, 0))
			counts[room] = slot + 1
			var expected := room.to_global(Vector3(-2.25 + float(slot) * 1.5, -1.86, 3.2))
			var actual := holder.to_global(body.get_meta("home_pos"))
			if actual.distance_to(expected) > 0.001:
				push_error("Transformed room slot does not match crew home")
				quit(1)
				return
		if not latest_found:
			push_error("Most recently confirmed host assignment must survive early calls")
			quit(1)
			return
		bunker.queue_free()
		await process_frame
	# A later empty roster must cancel any crew queued during scene setup.
	var empty_bunker := (load("res://scenes/bunker_cutaway.tscn") as PackedScene).instantiate()
	empty_bunker.call("_apply_sealed_inhabitants")
	Last100RunState.crew_roster = []
	empty_bunker.call("_apply_sealed_inhabitants")
	var revived := []
	empty_bunker.get_node("BunkerShell").child_entered_tree.connect(func(node: Node) -> void:
		if node.name == "InhabitantBodies":
			node.child_entered_tree.connect(func(body: Node) -> void: revived.append(body.name))
	)
	root.add_child(empty_bunker)
	await process_frame
	await process_frame
	var empty_holder := empty_bunker.get_node_or_null("BunkerShell/InhabitantBodies")
	if not revived.is_empty() or (empty_holder != null and empty_holder.get_child_count() != 0):
		push_error("Cleared roster revived stale bodies on scene entry")
		quit(1)
		return
	empty_bunker.queue_free()
	await process_frame
	print("PASS real bunker early presentation, repeated return, transformed slots and cleared roster")
	quit()
