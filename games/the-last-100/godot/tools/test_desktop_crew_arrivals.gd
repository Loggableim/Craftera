extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _cards(strip: Node) -> Array:
	return strip.get_meta("crew_roster", [])

func _arrival(strip: Node, host_id: String) -> Dictionary:
	for row in _cards(strip):
		if row is Dictionary and str(row.get("displayName", "")).contains(host_id):
			return row
	return {}

func _snapshot(epoch: String, residents: Array, bunker: String = "bunker-one") -> Dictionary:
	return {"bunkerId": bunker, "sessionEpoch": epoch, "work": {"residents": residents, "jobs": [{"id": "job.water", "name": "Treat water", "roomId": "room.water-treatment"}]}}

func _run() -> void:
	Last100RunState.ensure_loaded()
	var founders := [{"id":"local-a", "displayName":"Ada", "roleTag":"repair"}, {"id":"local-b", "displayName":"Bo", "roleTag":"grow"}]
	Last100RunState.crew_roster = founders.duplicate(true)
	var bunker := Node3D.new()
	root.add_child(bunker)
	var shell := Node3D.new()
	shell.name = "BunkerShell"
	bunker.add_child(shell)
	var rooms := Node3D.new()
	rooms.name = "Rooms"
	shell.add_child(rooms)
	for room_scene in ["room_dormitory", "room_generator", "room_water_treatment", "room_ventilation"]:
		rooms.add_child((load("res://scenes/rooms/%s.tscn" % room_scene) as PackedScene).instantiate())
	var resident_base := [{"id":"e1", "clientResidentId":"local-a", "jobId":null}, {"id":"e2", "clientResidentId":"local-b", "jobId":null}]
	var residents := resident_base.duplicate(true)
	residents.append({"id":"e11", "refugeeArrivalId":"arr-1", "archetype":"generalist", "jobId":"job.water"})
	residents.append({"id":"e12", "refugeeArrivalId":"arr-2", "archetype":"generalist", "jobId":null})
	residents.append({"id":"e13", "refugeeArrivalId":"arr-3", "archetype":"generalist", "jobId":null})
	Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-1", residents))
	var strip := bunker.get_node("InhabitantStrip") as CanvasLayer
	_check(_cards(strip).size() == 5, "Three uniquely proven host arrivals must be selectable cards")
	_check(not _arrival(strip, "e11").is_empty() and not _arrival(strip, "e12").is_empty() and not _arrival(strip, "e13").is_empty(), "Each arrival must have a neutral identifier label")
	_check(Last100RunState.get_crew_roster() == founders, "Host arrivals must not modify the offline roster")
	var holder := shell.get_node_or_null("InhabitantBodies")
	_check(holder != null and holder.get_child_count() == 2, "Host arrival cards must not create 3D bodies")
	var arrival := _arrival(strip, "e11")
	if not arrival.is_empty():
		var id := str(arrival.get("id", ""))
		var assignments: Dictionary = strip.get_meta("crew_assignments", {})
		_check(str(assignments.get(id, {}).get("label", "")) == "Treat water", "Confirmed host job must appear on arrival card")
		var click := InputEventMouseButton.new()
		click.button_index = MOUSE_BUTTON_LEFT
		click.pressed = true
		Last100BunkerInhabitants._select_crew_from_input(click, strip, id)
		var detail := strip.find_child("InhabitantDetailText", true, false) as Label
		var post := strip.find_child("CrewDetailPost", true, false) as Label
		var portrait := strip.find_child("CrewDetailPortrait", true, false) as TextureRect
		_check(detail != null and detail.text.contains("e11") and post.text == "Treat water" and portrait.texture == null, "Arrival detail must show the confirmed ID and job with a neutral portrait placeholder")
		await process_frame
		Last100BunkerInhabitants.apply(bunker)
		_check(not _arrival(strip, "e11").is_empty(), "Plain refresh must preserve confirmed arrivals")
		Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-new", residents))
		_check(str(strip.get_meta("selected_person", "")) == "", "Changed epoch must invalidate old selection even when ID persists")
		await process_frame
		_check(root.gui_get_focus_owner() == strip.find_child("InhabitantTitle", true, false), "Epoch invalidation must focus the crew overview without selecting a reused host ID")
		Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-2", resident_base))
		_check(str(strip.get_meta("selected_person", "")) == "", "Restore before arrival must close selection")
		_check(_cards(strip).size() == 2, "Restore before arrival must remove arrival cards")
		Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-3", residents))
		_check(not _arrival(strip, "e11").is_empty(), "Restore after arrival must restore card")
		_check(str(strip.get_meta("selected_person", "")) == "", "Restored ID must not reselect an old person")
		Last100BunkerInhabitants._select_crew_from_input(click, strip, str(_arrival(strip, "e11").get("id", "")))
		Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-4", residents, "bunker-two"))
		_check(str(strip.get_meta("selected_person", "")) == "", "Bunker change must invalidate selection")
	var invalid := resident_base.duplicate(true)
	invalid.append_array([{"id":"dup", "refugeeArrivalId":"same"}, {"id":"dup", "refugeeArrivalId":"different"}, {"id":"e20", "refugeeArrivalId":"same"}, {"id":"e21"}, {"id":"", "refugeeArrivalId":"arr-x"}, {"id":"e22", "refugeeArrivalId":""}])
	Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-5", invalid))
	_check(_cards(strip).size() == 2, "Duplicate, missing and legacy IDs must never create guessed arrival cards")
	var no_context := _snapshot("epoch-6", residents)
	no_context.erase("bunkerId")
	Last100BunkerInhabitants.apply_host_work(bunker, no_context)
	_check(_cards(strip).size() == 2, "Missing bunker identity must not add transient host cards")
	var no_epoch := _snapshot("epoch-6", residents)
	no_epoch.erase("sessionEpoch")
	Last100BunkerInhabitants.apply_host_work(bunker, no_epoch)
	_check(_cards(strip).size() == 2, "Missing session epoch must not add transient host cards")
	Last100RunState.crew_roster.append({"id":"host:e11", "displayName":"Local", "roleTag":"guard"})
	Last100BunkerInhabitants.apply_host_work(bunker, _snapshot("epoch-7", residents))
	var duplicate_host_key := 0
	for row in _cards(strip):
		if row is Dictionary and str(row.get("id", "")) == "host:e11":
			duplicate_host_key += 1
	_check(duplicate_host_key == 1, "A generated host ID must not collide with a local crew ID")
	bunker.queue_free()
	await process_frame
	if failures.is_empty():
		print("PASS desktop arrival cards, IDs, confirmed jobs, selection, restore and offline isolation")
	quit(0 if failures.is_empty() else 1)
