extends SceneTree
## Run headless with an isolated user profile.

const CREW_BUILDER := preload("res://scenes/crew_builder.tscn")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an empty, isolated Godot user profile for this test.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var scene := CREW_BUILDER.instantiate()
	root.add_child(scene)
	var builder := scene.get_node("CrewAcceptStub")
	var picker := scene.find_child("LeaderPicker", true, false) as OptionButton
	var next := scene.find_child("NextButton", true, false) as Button
	if picker == null or next.disabled:
		_fail("Expected a leader picker with the desktop Next behavior intact.")
		return
	# Headless desktop exercises the same UI branch called on Android.
	builder.call("_enable_offline_leader_picker")
	if not picker.is_visible_in_tree() or not next.disabled or picker.item_count < 3:
		_fail("A first-time offline crew must choose a leader before entering the bunker.")
		return
	await process_frame
	var note := scene.find_child("Note", true, false) as Label
	var hint := scene.find_child("CostHint", true, false) as Label
	var status := scene.find_child("BridgeLabel", true, false) as Label
	if not note.text.contains("leader") or not hint.text.contains("food") or not hint.text.contains("water") or not hint.text.contains("repair"):
		_fail("Offline crew choices must explain leadership, roles and daily consumption.")
		return
	if status.text.contains("kernel") or status.text.contains("presentation"):
		_fail("Offline roster status must use player-facing language.")
		return
	# Reserve hiring points even when the desktop file seeds the 98-point mixed crew.
	var scavengers := scene.find_child("TemplateScavengerButton", true, false) as Button
	scavengers.pressed.emit()
	picker.select(2)
	picker.item_selected.emit(2)
	var selected_id := str(picker.get_item_metadata(2))
	var roster := Last100RunState.get_crew_roster()
	var leader: Dictionary = Last100RunState.get_crew_leader()
	if selected_id == "" or leader.get("id") != selected_id \
			or selected_id == roster[0].get("id") or next.disabled:
		_fail("Selecting a named non-first recruit should enable bunker entry.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.get_crew_leader().get("id") != selected_id:
		_fail("Leader selection must survive disk reload.")
		return
	scene.queue_free()
	await process_frame
	scene = CREW_BUILDER.instantiate()
	root.add_child(scene)
	builder = scene.get_node("CrewAcceptStub")
	builder.call("_enable_offline_leader_picker")
	picker = scene.find_child("LeaderPicker", true, false) as OptionButton
	next = scene.find_child("NextButton", true, false) as Button
	status = scene.find_child("BridgeLabel", true, false) as Label
	var expert := scene.find_child("ExpertButton", true, false) as Button
	expert.pressed.emit()
	if status.text.contains("kernel") or status.text.contains("Presentation"):
		_fail("Offline recruitment feedback must use player-facing language.")
		return
	var expanded := Last100RunState.get_crew_roster()
	var new_hire: Dictionary = expanded.back()
	if expanded.size() != roster.size() + 1 or new_hire.get("archetype") != "expert" or next.disabled:
		_fail("Hiring an expert must extend the roster and retain the saved leader.")
		return
	for person: Dictionary in roster:
		if new_hire["id"] == person["id"] or new_hire["displayName"] == person["displayName"]:
			_fail("Crew edits after reopening must preserve distinct named recruits.")
			return
	var added_index := picker.item_count - 1
	picker.select(added_index)
	picker.item_selected.emit(added_index)
	var remove := scene.find_child("RemoveLastButton", true, false) as Button
	remove.pressed.emit()
	if not next.disabled or not Last100RunState.get_crew_leader().is_empty():
		_fail("Removing the chosen leader must stop bunker entry until a new leader is chosen.")
		return
	picker.select(2)
	picker.item_selected.emit(2)
	var mixed := scene.find_child("TemplateMixedButton", true, false) as Button
	mixed.pressed.emit()
	if not next.disabled or not Last100RunState.get_crew_leader().is_empty():
		_fail("Changing the roster preset must require selecting a leader again.")
		return
	if status.text.contains("Presentation") or not status.text.contains("98"):
		_fail("Offline preset must explain its point cost without internal terms.")
		return
	expert.pressed.emit()
	if not status.text.contains("points") or status.text.contains("kernel"):
		_fail("Insufficient points must be explained in player-facing language.")
		return

	scene.queue_free()
	await process_frame
	var file := FileAccess.open(Last100RunState.SAVE_PATH, FileAccess.WRITE)
	if file == null:
		_fail("Could not create the legacy save fixture.")
		return
	file.store_string(JSON.stringify({"crewRoster": roster}))
	file.close()
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.get_crew_leader().get("id") != roster[0].get("id"):
		_fail("Legacy crews should retain their first member as leader.")
		return
	print("PASS: desktop navigation, offline leader selection, reload, recruitment, removal, presets, and legacy fallback.")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
