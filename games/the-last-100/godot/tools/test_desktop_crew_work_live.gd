extends SceneTree

const BUNKER := preload("res://scenes/bunker_cutaway.tscn")
const PERSON_ID := "holt"
const JOB_ID := "job.circulate-air"
const JOB_LABEL := "Circulate air"


func _initialize() -> void:
	call_deferred("_run")


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 10000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _role(bunker: Node, person_id: String) -> String:
	var list := bunker.find_child("InhabitantList", true, false)
	if list:
		for card in list.get_children():
			if card.get_meta("person_id", "") == person_id:
				return str(card.get_child(2).text)
	return ""


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	Last100RunState.set_crew_roster([
		{"id": "mira", "displayName": "Mira", "archetype": "generalist"},
		{"id": "holt", "displayName": "Holt", "archetype": "generalist"},
		{"id": "ivy", "displayName": "Ivy", "archetype": "generalist"},
		{"id": "rook", "displayName": "Rook", "archetype": "expert"},
	])
	var bunker := BUNKER.instantiate()
	root.add_child(bunker)
	current_scene = bunker
	var client := bunker.get_node("HostReportStub/HostSidecarClient") as Last100HostSidecarClient
	if not await _until(func() -> bool: return client.connected and client.last_snapshot.get("work") is Dictionary):
		_fail("The isolated host did not report crew work.")
		return
	var host_resident_id := ""
	for resident: Dictionary in client.last_snapshot.work.residents:
		if resident.get("clientResidentId") == PERSON_ID:
			host_resident_id = str(resident.id)
	if host_resident_id.is_empty() or not _role(bunker, PERSON_ID).ends_with("Unassigned"):
		_fail("Expected the real unassigned role for the matching client ID.")
		return
	var initial := _role(bunker, PERSON_ID)
	var other := _role(bunker, "mira")
	client.post_command("save-checkpoint", {"name": "crew-work"})
	if not await _until(func() -> bool: return client.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("The host did not confirm the starting checkpoint.")
		return
	var saved_hash := str(client.last_snapshot.stateHash)
	var assignment := {"residentId": host_resident_id, "jobId": JOB_ID}
	client.post_command("assign-job", assignment)
	if not await _until(func() -> bool: return _role(bunker, PERSON_ID).ends_with(JOB_LABEL)) or _role(bunker, "mira") != other:
		_fail("The confirmed job did not reach precisely the matching card.")
		return
	var assigned_hash := str(client.last_snapshot.stateHash)
	bunker.refresh_from_run_state()
	await process_frame
	await process_frame
	if not _role(bunker, PERSON_ID).ends_with(JOB_LABEL):
		_fail("Refreshing the scene replaced the last confirmed assignment.")
		return
	client.post_command("restore-checkpoint", {"name": "crew-work"})
	if not await _until(func() -> bool: return str(client.last_snapshot.get("stateHash")) == saved_hash and _role(bunker, PERSON_ID) == initial):
		_fail("Restoring the checkpoint did not restore the matching card.")
		return
	client.post_command("assign-job", assignment)
	if not await _until(func() -> bool: return str(client.last_snapshot.get("stateHash")) == assigned_hash and _role(bunker, PERSON_ID).ends_with(JOB_LABEL)):
		_fail("Replaying the assignment changed the expected job or hash.")
		return
	print("PASS desktop crew identity across confirmed assignment, scene refresh and checkpoint replay")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
