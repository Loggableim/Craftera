class_name Last100PresentationGoals
extends RefCounted
## Rotating presentation daily goals for the Slice A early loop.
## Completions are local juice only — appliedToKernel stays false.
## Streak / rotation persist in Last100RunState (user://last100_run_state.json).

const DATA_PATH := "res://data/daily_goals.json"
const ACTIVE_COUNT := 3
const SCAVENGE_GOAL := {
	"id": "finish-scavenge",
	"label": "Complete Scavenge Sweep",
	"action": "finish-scavenge-sweep",
	"hint": "Finish one Scavenge Sweep run.",
}

const EMBEDDED := {
	"schemaVersion": 1,
	"presentationOnly": true,
	"appliedToKernel": false,
	"activeCount": 3,
	"goals": [
		{
			"id": "loot-ruin",
			"label": "Loot 1 ruin",
			"action": "finish-ruin-crawl",
			"hint": "Finish Ruin Crawl once (presentation loot only).",
		},
		{
			"id": "expand-bay",
			"label": "Expand 1 bay",
			"action": "expand-bay",
			"hint": "Build one empty bay from Expand (presentation only).",
		},
		{
			"id": "survive-raid",
			"label": "Survive 1 raid",
			"action": "finish-raid-hold",
			"hint": "Finish Raid Hold with score 50+ (presentation combat stub).",
		},
		{
			"id": "resolve-incident",
			"label": "Resolve 1 incident",
			"action": "resolve-incident",
			"hint": "Pick a choice on the Incident panel (tags are display-only).",
		},
	],
}

static var _table: Dictionary = {}
static var _loaded: bool = false
static var pending_toast: String = ""
static var pending_pulse: bool = false


static func ensure_loaded() -> void:
	if _loaded:
		return
	_loaded = true
	_table = EMBEDDED.duplicate(true)
	Last100RunState.ensure_loaded()
	if not FileAccess.file_exists(DATA_PATH):
		return
	var file: FileAccess = FileAccess.open(DATA_PATH, FileAccess.READ)
	if file == null:
		return
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if parsed is Dictionary and (parsed as Dictionary).has("goals"):
		_table = parsed as Dictionary


static func all_goals() -> Array:
	ensure_loaded()
	var raw: Variant = _table.get("goals", EMBEDDED["goals"])
	return raw if raw is Array else EMBEDDED["goals"]


static func active_count() -> int:
	ensure_loaded()
	return clampi(int(_table.get("activeCount", ACTIVE_COUNT)), 1, maxi(all_goals().size(), 1))


static func active_goals() -> Array:
	return _active_goals(false)


static func _active_goals(credit_build: bool) -> Array:
	ensure_loaded()
	var pool: Array = all_goals()
	if pool.is_empty():
		return []
	var start: int = Last100RunState.goals_rotation % pool.size()
	var count: int = mini(active_count(), pool.size())
	var out: Array = []
	var replace_expand := (
		not credit_build
		and not bool(Last100RunState.goals_completed.get("expand-bay", false))
		and _all_bays_built()
	)
	for i in range(count):
		var entry: Variant = pool[(start + i) % pool.size()]
		if entry is Dictionary:
			if replace_expand and entry.get("id") == "expand-bay":
				out.append(SCAVENGE_GOAL)
			else:
				out.append(entry)
	return out


static func _all_bays_built() -> bool:
	var built := Last100RunState.get_built_room_ids()
	for room_id in Last100BunkerBayState.EXPANDABLE_ROOM_IDS:
		if not built.has(room_id):
			return false
	return true


static func active_summary() -> String:
	ensure_loaded()
	var completed: Dictionary = Last100RunState.goals_completed
	var bits: PackedStringArray = PackedStringArray()
	for goal_item in active_goals():
		if not (goal_item is Dictionary):
			continue
		var goal: Dictionary = goal_item
		var goal_id: String = str(goal.get("id", ""))
		var mark: String = "✓" if bool(completed.get(goal_id, false)) else "·"
		bits.append("%s %s" % [mark, str(goal.get("label", goal_id))])
	var streak: int = Last100RunState.streak
	var streak_bit: String = " · streak %s" % str(streak) if streak > 0 else ""
	if bits.is_empty():
		return "Goals: none%s" % streak_bit
	return "Goals: %s%s" % ["  ".join(bits), streak_bit]


static func note_action(action: String, meta: Dictionary = {}) -> Dictionary:
	## Marks a matching active goal complete. Returns {completed, goal}.
	ensure_loaded()
	var completed: Dictionary = Last100RunState.goals_completed
	var matched: Dictionary = {}
	# The last build updates the room list before it reports its successful action.
	for goal_item in _active_goals(action == "expand-bay"):
		if not (goal_item is Dictionary):
			continue
		var goal: Dictionary = goal_item
		if str(goal.get("action", "")) != action:
			continue
		var goal_id: String = str(goal.get("id", ""))
		if goal_id == "" or bool(completed.get(goal_id, false)):
			continue
		if action == "finish-raid-hold" and int(meta.get("score", 0)) < 50:
			continue
		completed[goal_id] = true
		Last100RunState.goals_completed = completed
		matched = goal
		pending_toast = "Goal complete — %s (presentation only)" % str(goal.get("label", goal_id))
		pending_pulse = true
		break
	if not matched.is_empty():
		_maybe_rotate()
		Last100RunState.save()
	return {"completed": not matched.is_empty(), "goal": matched}


static func note_minigame_finish(result: Dictionary) -> Dictionary:
	## Streak is bumped by Last100RunState.apply_minigame_result — do not double-count.
	var game_id: String = str(result.get("gameId", ""))
	var score: int = int(result.get("score", 0))
	match game_id:
		"scavenge-sweep":
			return note_action("finish-scavenge-sweep")
		"ruin-crawl":
			return note_action("finish-ruin-crawl", {"score": score})
		"raid-hold":
			return note_action("finish-raid-hold", {"score": score})
		_:
			return {"completed": false, "goal": {}}


static func note_incident_resolved() -> Dictionary:
	return note_action("resolve-incident")


static func note_bay_expanded(room_id: String = "") -> Dictionary:
	return note_action("expand-bay", {"roomId": room_id})


static func streak() -> int:
	Last100RunState.ensure_loaded()
	return Last100RunState.streak


static func consume_pending_toast() -> String:
	var text: String = pending_toast
	pending_toast = ""
	return text


static func consume_pending_pulse() -> bool:
	var pulse: bool = pending_pulse
	pending_pulse = false
	return pulse


static func apply_goal_alerts(snapshot: Dictionary) -> Dictionary:
	## Prefix pending goal-complete toast onto HUD alerts (presentation only).
	## Active goal list is added later by Last100RunState.merge_into_hud.
	ensure_loaded()
	var toast: String = consume_pending_toast()
	if toast == "":
		return snapshot
	var next: Dictionary = snapshot.duplicate(true)
	var alerts_raw: Variant = next.get("alerts", [])
	var alerts: Array = alerts_raw if alerts_raw is Array else []
	var prefixed: Array = [{"text": toast, "severity": "info"}]
	prefixed.append_array(alerts)
	next["alerts"] = prefixed
	return next


static func _maybe_rotate() -> void:
	var completed: Dictionary = Last100RunState.goals_completed
	for goal_item in active_goals():
		if not (goal_item is Dictionary):
			continue
		var goal_id: String = str((goal_item as Dictionary).get("id", ""))
		if goal_id == "" or not bool(completed.get(goal_id, false)):
			return
	Last100RunState.goals_rotation += 1
	var next_goals := active_goals()
	var carried: Dictionary = {}
	for item in next_goals:
		var goal_id := str(item.get("id", ""))
		if bool(completed.get(goal_id, false)):
			carried[goal_id] = true
	# A catalog without a new goal starts a fresh cycle.
	Last100RunState.goals_completed = carried if carried.size() < next_goals.size() else {}
