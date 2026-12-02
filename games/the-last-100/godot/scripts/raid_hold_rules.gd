class_name Last100RaidHoldRules
extends RefCounted
## Offline GDScript port of minigames/raidHold.js scoring.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "raid-hold"
const TIME_LIMIT := 5
const WAVE_COUNT := 5
const CHOICES := ["place_turret", "reinforce", "hold_fire"]
const PRESSURES := [1, 2, 3]

const POINTS := {
	"place_turret": {1: 10, 2: 16, 3: 20},
	"reinforce": {1: 12, 2: 20, 3: 14},
	"hold_fire": {1: 20, 2: 8, 3: -5},
}

const GRANT_TABLE := [
	{"minScore": 0, "maxScore": 19, "resources": []},
	{"minScore": 20, "maxScore": 49, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
	]},
	{"minScore": 50, "maxScore": 79, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
		{"resource": "ammunition", "amount": 1, "label": "ammunition"},
	]},
	{"minScore": 80, "maxScore": 100, "resources": [
		{"resource": "spare-parts", "amount": 2, "label": "spare-parts"},
		{"resource": "ammunition", "amount": 2, "label": "ammunition"},
	]},
]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var board: Dictionary = _read_waves(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"step": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "steps",
		"boardSource": board["boardSource"],
		"board": {
			"waves": board["waves"],
			"waveCount": WAVE_COUNT,
		},
		"resolutions": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not raid-hold")
		return next
	var step: int = int(next.get("step", 0))
	if step >= int(next.get("timeLimit", TIME_LIMIT)):
		push_error("raid wave budget is spent")
		return next
	var type: String = str(input.get("type", ""))
	if not CHOICES.has(type):
		push_error("input.type must be place_turret, reinforce, or hold_fire")
		return next
	if not input.has("step") or int(input["step"]) != step:
		push_error("input.step must be the next raid step")
		return next
	if not input.has("wave") or int(input["wave"]) != step:
		push_error("wave must match the current step")
		return next
	var wave_row: Dictionary = current_wave(next)
	var pressure: int = int(wave_row.get("pressure", 1))
	var points: int = _points_for(type, pressure)
	var outcome: String = _outcome_for(type, pressure, points)
	var resolutions: Array = next["resolutions"]
	resolutions.append({
		"step": step,
		"wave": step,
		"type": type,
		"pressure": pressure,
		"outcome": outcome,
		"points": points,
	})
	var inputs: Array = next["inputs"]
	inputs.append({
		"type": type,
		"step": step,
		"wave": step,
	})
	var transcript: Array = next["transcript"]
	transcript.append(Last100MinigameShared.canonical_input(input))
	next["step"] = step + 1
	return next


static func finish(state: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	var resolutions_raw: Variant = next.get("resolutions", [])
	var resolutions: Array = resolutions_raw if resolutions_raw is Array else []
	var step: int = int(next.get("step", 0))
	var raw: int = 0
	for row in resolutions:
		if typeof(row) == TYPE_DICTIONARY:
			raw += int((row as Dictionary).get("points", 0))
	var score: int = clampi(raw, 0, 100)
	var resources: Array = _resources_for_score(score)
	var rewards: Array = []
	for row in resources:
		if typeof(row) != TYPE_DICTIONARY:
			continue
		var grant: Dictionary = row
		rewards.append({
			"kind": "resource",
			"resource": grant["resource"],
			"amount": grant["amount"],
			"label": grant["label"],
		})
	var transcript_raw: Variant = next.get("transcript", [])
	var transcript: Array = transcript_raw if transcript_raw is Array else []
	var transcript_digest: String = Last100MinigameShared.transcript_digest(
		GAME_ID, str(next.get("seed", "")), transcript
	)
	return {
		"gameId": GAME_ID,
		"seed": next.get("seed", ""),
		"score": score,
		"scoreScale": "points-0-100",
		"rewards": rewards,
		"leaderboardSafe": false,
		"deterministic": true,
		"boardSource": next.get("boardSource", "seed"),
		"optional": true,
		"mandatoryForSurvival": false,
		"appliedToKernel": false,
		"playable": false,
		"product": false,
		"presentationOnly": true,
		"inputCount": (next.get("inputs", []) as Array).size(),
		"timeLimit": next.get("timeLimit", TIME_LIMIT),
		"timeUnit": next.get("timeUnit", "steps"),
		"stepsResolved": step,
		"transcriptDigest": transcript_digest,
		"resultDigest": Last100MinigameShared.result_digest(
			GAME_ID, str(next.get("seed", "")), score, rewards, transcript_digest
		),
	}


static func current_wave(state: Dictionary) -> Dictionary:
	var step: int = int(state.get("step", 0))
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var waves_raw: Variant = board.get("waves", [])
	var waves: Array = waves_raw if waves_raw is Array else []
	if step < 0 or step >= waves.size():
		return {}
	var wave_raw: Variant = waves[step]
	return wave_raw if wave_raw is Dictionary else {}


static func _read_waves(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("waves"):
		return {"waves": _waves_from_seed(seed_value), "boardSource": "seed"}
	var rows: Array = options["waves"]
	var waves: Array = []
	for i in range(rows.size()):
		var row: Dictionary = rows[i]
		waves.append({
			"wave": i,
			"pressure": int(row.get("pressure", 1)),
		})
	return {"waves": waves, "boardSource": "override"}


static func _waves_from_seed(seed_value: String) -> Array:
	var next := Last100MinigameShared.rng_for("raid", seed_value)
	var waves: Array = []
	for wave in range(WAVE_COUNT):
		waves.append({
			"wave": wave,
			"pressure": PRESSURES[next.call() % PRESSURES.size()],
		})
	return waves


static func _points_for(choice: String, pressure: int) -> int:
	if not POINTS.has(choice):
		return 0
	var table: Dictionary = POINTS[choice]
	return int(table.get(pressure, 0))


static func _outcome_for(choice: String, pressure: int, points: int) -> String:
	if choice == "hold_fire" and pressure == 3:
		return "breach"
	if points >= 16:
		return "held"
	if points >= 10:
		return "scarred"
	return "strained"


static func _resources_for_score(score: int) -> Array:
	for row in GRANT_TABLE:
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return (row["resources"] as Array).duplicate(true)
	return []
