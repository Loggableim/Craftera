extends SceneTree


func _initialize() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		push_error("Use an isolated Godot profile.")
		quit(1)
		return
	Last100RunState.ensure_loaded()
	Last100PresentationGoals.note_minigame_finish({"gameId": "ruin-crawl", "score": 80})
	Last100PresentationGoals.note_bay_expanded("room.workshop")
	if Last100PresentationGoals.note_minigame_finish({"gameId": "raid-hold", "score": 49}).completed:
		push_error("A lost defense cannot satisfy the goal.")
		quit(1)
		return
	Last100PresentationGoals.note_minigame_finish({"gameId": "raid-hold", "score": 100})
	var expected := {"expand-bay": true, "survive-raid": true}
	if Last100RunState.goals_rotation != 1 or Last100RunState.goals_completed != expected:
		push_error("Overlapping, completed goals must stay checked when the next goal enters.")
		quit(1)
		return
	if not Last100RunState.load_from_disk() or Last100RunState.goals_completed != expected:
		push_error("The same completion state must survive reload.")
		quit(1)
		return
	Last100PresentationGoals.note_incident_resolved()
	var summary := Last100PresentationGoals.active_summary()
	if Last100RunState.goals_rotation != 2 or not summary.contains("✓ Survive 1 raid") or not summary.contains("· Loot 1 ruin"):
		push_error("A goal becomes available again after actually leaving the active set.")
		quit(1)
		return
	print("PASS: bunker goal rotation preserves overlapping completions across reload.")
	quit(0)
