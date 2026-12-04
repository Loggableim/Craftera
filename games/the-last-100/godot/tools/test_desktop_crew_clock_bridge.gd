extends SceneTree

# Requires an isolated localhost sidecar with an empty checkpoint and an isolated APPDATA.
# This probe uses real HostReportStub snapshots and actual bunker objects, not a mock.
const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const PERSON := "holt"
const JOB := "job.circulate-air"
var reply: Dictionary = {}
var failure := ""

func _initialize() -> void:
	call_deferred("_run")

func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + (2000 if OS.get_environment("LAST100_CLOCK_BRIDGE_FAILURE_TEST") == "1" else 15000)
	while not predicate.call() and failure.is_empty() and Time.get_ticks_msec() < deadline:
		await process_frame
		OS.delay_msec(5) # Bound headless polling to wall time and allow HTTP progress.
	return failure.is_empty() and bool(predicate.call())

func _fail(message: String) -> void:
	push_error("FAIL desktop crew clock bridge: " + message)
	quit(1)

func _command(client: Last100HostSidecarClient, kind: String, data: Dictionary = {}) -> bool:
	reply = {}
	client.post_command(kind, data)
	return await _until(func() -> bool: return reply.get("command", {}).get("type") == kind and reply.get("command", {}).get("ok") == true)

func _body(bunker: Node) -> Node3D:
	var holder := bunker.get_node_or_null("BunkerShell/InhabitantBodies")
	if holder:
		for body in holder.get_children():
			if body.get_meta("person_id", "") == PERSON:
				return body as Node3D
	return null

func _card(bunker: Node) -> Control:
	var strip := bunker.get_node_or_null("InhabitantStrip")
	if strip:
		var list := strip.find_child("InhabitantList", true, false)
		if list:
			for card in list.get_children():
				if card.get_meta("person_id", "") == PERSON:
					return card as Control
	return null

func _job(snapshot: Dictionary, resident_id: String) -> Variant:
	for row in snapshot.get("work", {}).get("residents", []):
		if row.get("id") == resident_id:
			return row.get("jobId")
	return null

func _failure_probe() -> void:
	var client := Last100HostSidecarClient.new()
	client.fetch_snapshot_on_ready = false
	root.add_child(client)
	client._http.timeout = 0.0 # Probe uses its own wall-clock deadline.
	client.command_failed.connect(func(message): failure = message)
	var start := Time.get_ticks_msec()
	var confirmed := await _command(client, "pause")
	var elapsed := Time.get_ticks_msec() - start
	if failure.is_empty() and not confirmed:
		client._http.cancel_request()
		failure = "unconfirmed request timed out"
	if confirmed or failure.is_empty() or elapsed > 5000 or not reply.is_empty():
		_fail("Failed or silent host was not rejected within 5 seconds")
		return
	print("PASS rejected unconfirmed host response in %d ms: %s" % [elapsed, failure])
	quit(0)

func _run() -> void:
	if OS.get_environment("LAST100_CLOCK_BRIDGE_FAILURE_TEST") == "1":
		await _failure_probe()
		return
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile")
		return
	var roster := [
		{"id": "mira", "displayName": "Mira", "archetype": "generalist"},
		{"id": "holt", "displayName": "Holt", "archetype": "generalist"},
		{"id": "ivy", "displayName": "Ivy", "archetype": "generalist"},
		{"id": "rook", "displayName": "Rook", "archetype": "expert"},
	]
	Last100RunState.set_crew_roster(roster)
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	current_scene = bunker
	var client := bunker.get_node("HostReportStub/HostSidecarClient") as Last100HostSidecarClient
	client.snapshot_received.connect(func(value): reply = value if value.has("command") else reply)
	client.command_failed.connect(func(message): failure = message)
	if not await _until(func() -> bool:
		if not client.connected and not client._busy:
			client.refresh_snapshot()
		return client.connected and client.last_snapshot.get("work") is Dictionary):
		_fail("Initial host snapshot unavailable: " + failure)
		return
	if not await _command(client, "accept-crew", {"residents": roster}):
		_fail("Crew not confirmed: " + failure)
		return
	var resident_id := ""
	for row in reply.get("work", {}).get("residents", []):
		if row.get("clientResidentId") == PERSON:
			resident_id = str(row.get("id", ""))
	if resident_id.is_empty() or reply.get("paused") != true:
		_fail("Expected identifiable resident and paused host")
		return
	if not await _command(client, "save-checkpoint", {"name": "crew-bridge-before"}):
		_fail("Initial checkpoint not confirmed")
		return
	var before := reply.duplicate(true)
	if not await _command(client, "assign-job", {"residentId": resident_id, "jobId": JOB, "expectedBunkerId": before.get("bunkerId"), "expectedSessionEpoch": before.get("sessionEpoch")}):
		_fail("Assignment not confirmed")
		return
	var assigned := reply.duplicate(true)
	await process_frame
	if _job(assigned, resident_id) != JOB or assigned.get("paused") != true or _card(bunker) == null or _body(bunker) == null:
		_fail("Paused assignment missing in real host or crew objects")
		return
	if not str(_body(bunker).get_meta("assignment_label", "")).contains("Circulate air"):
		_fail("Assigned post not visible on the actor")
		return
	var paused_body := _body(bunker)
	var paused_position := paused_body.position
	await create_timer(0.35).timeout
	if not is_instance_valid(paused_body) or paused_body.position.distance_to(paused_position) > 0.001:
		_fail("Paused actor performed a work movement")
		return
	if not await _command(client, "save-checkpoint", {"name": "crew-bridge-assigned"}) or not await _command(client, "resume"):
		_fail("Checkpoint or resume not confirmed")
		return
	var running := reply.duplicate(true)
	if running.get("paused") != false or running.get("tick") != assigned.get("tick") or _job(running, resident_id) != JOB:
		_fail("Resume changed the assigned post or tick")
		return
	await process_frame
	var running_body := _body(bunker)
	if running_body == null:
		_fail("Running actor missing")
		return
	var running_start := running_body.position
	await create_timer(0.35).timeout
	if not is_instance_valid(running_body) or running_body.position.distance_to(running_start) <= 0.001:
		_fail("Resumed actor did not begin its presentation movement")
		return
	var old_job_body := running_body
	if not await _command(client, "assign-job", {"residentId": resident_id, "jobId": "job.grow-food", "expectedBunkerId": running.get("bunkerId"), "expectedSessionEpoch": running.get("sessionEpoch")}):
		_fail("Running job switch was not confirmed")
		return
	await process_frame
	var delayed_old_snapshot := reply.duplicate(true)
	var changed_body := _body(bunker)
	if _job(reply, resident_id) != "job.grow-food" or reply.get("paused") != false or changed_body == null or changed_body == old_job_body or is_instance_valid(old_job_body) or not str(changed_body.get_meta("assignment_label", "")).contains("Grow food"):
		_fail("Running job switch left the previous actor or wrong post")
		return
	if not await _command(client, "assign-job", {"residentId": resident_id, "jobId": JOB, "expectedBunkerId": running.get("bunkerId"), "expectedSessionEpoch": running.get("sessionEpoch")}):
		_fail("Return job switch was not confirmed")
		return
	await process_frame
	if is_instance_valid(changed_body) or _job(reply, resident_id) != JOB or _body(bunker) == null:
		_fail("Returned job left the prior actor alive")
		return
	if not await _command(client, "advance", {"ticks": 1}) or int(reply.get("tick", -1)) != int(running.get("tick", -1)) + 1:
		_fail("One tick advance not confirmed")
		return
	var advanced := reply.duplicate(true)
	if not await _command(client, "pause"):
		_fail("Second pause not confirmed")
		return
	await process_frame
	if reply.get("paused") != true or reply.get("tick") != advanced.get("tick") or reply.get("stateHash") != advanced.get("stateHash") or _job(reply, resident_id) != JOB:
		_fail("Second pause changed the confirmed job, tick or host state")
		return
	var repaused_body := _body(bunker)
	if repaused_body == null or not str(repaused_body.get_meta("assignment_label", "")).contains("Circulate air"):
		_fail("Second pause lost the assigned crew actor")
		return
	var repaused_position := repaused_body.position
	await create_timer(0.35).timeout
	if not is_instance_valid(repaused_body) or repaused_body.position.distance_to(repaused_position) > 0.001:
		_fail("Crew actor continued work movement after second pause")
		return
	if not await _command(client, "restore-checkpoint", {"name": "crew-bridge-before"}):
		_fail("Restore before assignment not confirmed")
		return
	await process_frame
	if reply.get("stateHash") != before.get("stateHash") or reply.get("sessionEpoch") == before.get("sessionEpoch") or reply.get("paused") != true or _job(reply, resident_id) != _job(before, resident_id):
		_fail("Restored host state differs from saved state")
		return
	if not await _command(client, "restore-checkpoint", {"name": "crew-bridge-assigned"}):
		_fail("Restore assigned state not confirmed")
		return
	await process_frame
	if reply.get("stateHash") != assigned.get("stateHash") or reply.get("paused") != true or _job(reply, resident_id) != JOB or _body(bunker) == null or not str(_body(bunker).get_meta("assignment_label", "")).contains("Circulate air"):
		_fail("Restored assigned state did not reach crew actor")
		return
	# Model a previously captured genuine host reply delivered after a newer
	# restore snapshot. This is a controlled delivery test, not network proof.
	if OS.get_environment("LAST100_CLOCK_BRIDGE_SYNTHETIC_LATE") == "1":
		var bridge := bunker.get_node("HostReportStub")
		bridge._on_sidecar_snapshot(delayed_old_snapshot)
		await process_frame
		if _body(bunker) == null or not str(_body(bunker).get_meta("assignment_label", "")).contains("Circulate air"):
			_fail("Synthetic direct callback overwrote restored crew post")
			return
	var restored_body := _body(bunker)
	var restored_position := restored_body.position
	await create_timer(0.35).timeout
	if not is_instance_valid(restored_body) or restored_body.position.distance_to(restored_position) > 0.001:
		_fail("Restored paused actor performed a work movement")
		return
	# Reuse the same host entity ID for a different client identity in another
	# confirmed crew, then restore the old checkpoint while that actor is moving.
	var replacement_roster := roster.duplicate(true)
	replacement_roster[1] = {"id": "nora", "displayName": "Nora", "archetype": "generalist"}
	Last100RunState.set_crew_roster(replacement_roster)
	if not await _command(client, "accept-crew", {"residents": replacement_roster}):
		_fail("Replacement crew not confirmed")
		return
	var replacement: Dictionary = {}
	for row in reply.get("work", {}).get("residents", []):
		if row.get("clientResidentId") == "nora":
			replacement = row
	if replacement.get("id") != resident_id:
		_fail("Fixture did not reuse the original host resident ID")
		return
	if not await _command(client, "resume"):
		_fail("Replacement crew resume failed")
		return
	await process_frame
	var holder := bunker.get_node_or_null("BunkerShell/InhabitantBodies")
	var old_person: Node3D = null
	if holder:
		for candidate in holder.get_children():
			if candidate.get_meta("person_id", "") == "nora":
				old_person = candidate as Node3D
	if old_person == null:
		_fail("Replacement actor missing")
		return
	var old_start := old_person.position
	await create_timer(0.35).timeout
	if not is_instance_valid(old_person) or old_person.position.distance_to(old_start) <= 0.001:
		_fail("Replacement actor was not moving before restore")
		return
	Last100RunState.set_crew_roster(roster)
	if not await _command(client, "restore-checkpoint", {"name": "crew-bridge-assigned"}):
		_fail("Identity restore was not confirmed")
		return
	await process_frame
	if is_instance_valid(old_person) or _body(bunker) == null or _job(reply, resident_id) != JOB or reply.get("paused") != true:
		_fail("Old actor persisted or restored identity/job was incorrect")
		return
	for row in reply.get("work", {}).get("residents", []):
		if row.get("id") == resident_id and row.get("clientResidentId") != PERSON:
			_fail("Restored host ID still points to the replacement person")
			return
	var new_person := _body(bunker)
	var restored_start := new_person.position
	await create_timer(0.35).timeout
	if not is_instance_valid(new_person) or new_person.position.distance_to(restored_start) > 0.001:
		_fail("Old movement continued after restoring another person")
		return
	print("PASS real localhost crew assignment, resume, advance and restore through bunker objects")
	quit(0)
