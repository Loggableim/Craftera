extends SceneTree

const CREW := preload("res://scenes/crew_builder.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(800, 360)
	var scene := CREW.instantiate()
	root.add_child(scene)
	await process_frame
	await process_frame
	var builder := scene.get_node("CrewAcceptStub")
	builder.call("_enable_offline_leader_picker")
	await process_frame
	await process_frame
	var heading := scene.find_child("SelectedHeading", true, false) as Label
	var stats := scene.find_child("SelectedStats", true, false) as Label
	var portrait := scene.find_child("PortraitAnchor", true, false) as Control
	var art := scene.find_child("ArchetypeArt", true, false) as TextureRect
	var meter := scene.find_child("BudgetMeter", true, false) as ProgressBar
	var caption := scene.find_child("BudgetCaption", true, false) as Label
	var next := scene.find_child("NextButton", true, false) as Button
	var panel := scene.get_node("Screen/Center/Panel") as Control
	if panel.size.x < root.get_visible_rect().size.x * 0.9:
		_fail("Crew selection must use the available screen width.")
		return
	if next == null or next.get_global_rect().end.y > root.get_visible_rect().size.y + 1:
		_fail("Next must remain reachable at 800×360: %s viewport %s." % [next.get_global_rect() if next else "missing", root.get_visible_rect().size])
		return
	if not heading or not stats or not portrait or not art or not meter or not caption:
		_fail("The selected crew card is missing.")
		return
	var note := scene.find_child("Note", true, false) as Label
	if note.text.to_lower().contains("presentation") or note.text.to_lower().contains("sidecar"):
		_fail("The introduction must use player-facing language.")
		return
	var roster := Last100RunState.get_crew_roster()
	if roster.size() < 4 or portrait.get_child_count() != 1 or meter.value <= 0:
		_fail("The card must display the selected roster and budget.")
		return
	var selected: Dictionary = roster[1]
	builder.call("_on_select_person", str(selected.id))
	if not heading.text.contains(str(selected.displayName)) or not stats.text.contains("food") or not stats.text.contains("water"):
		_fail("Selecting a person must update the name and actual needs.")
		return
	if art.texture == null or not art.texture.resource_path.ends_with("%s.png" % str(selected.archetype)):
		_fail("The illustration must match the selected archetype.")
		return
	selected["roleTag"] = "guard"
	builder.call("apply_look_update", selected)
	if not str(builder.call("_leader_effect", "guard")).contains("choose repair or scavenge"):
		_fail("An unsupported role must not promise a starting package.")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.get_crew_roster()[1].roleTag != "guard":
		_fail("Look edits must survive reload.")
		return
	print("PASS: selected portrait, budget, real needs, role warning and look reload.")
	scene.queue_free()
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
