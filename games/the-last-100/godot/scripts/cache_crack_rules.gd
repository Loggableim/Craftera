class_name Last100CacheCrackRules
extends RefCounted
## Offline GDScript port of minigames/cacheCrack.js scoring.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "cache-crack"
const DIAL_COUNT := 5
const DIAL_MAX := 3
const POINTS_PER_HIT := 20

const GRANT_TABLE := [
	{"minScore": 0, "maxScore": 19, "resources": []},
	{"minScore": 20, "maxScore": 39, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
	]},
	{"minScore": 40, "maxScore": 59, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
		{"resource": "electronics", "amount": 1, "label": "electronics"},
	]},
	{"minScore": 60, "maxScore": 79, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
		{"resource": "electronics", "amount": 1, "label": "electronics"},
		{"resource": "construction-material", "amount": 1, "label": "construction-material"},
	]},
	{"minScore": 80, "maxScore": 100, "resources": [
		{"resource": "spare-parts", "amount": 2, "label": "spare-parts"},
		{"resource": "electronics", "amount": 2, "label": "electronics"},
		{"resource": "construction-material", "amount": 1, "label": "construction-material"},
		{"resource": "gold", "amount": 1, "label": "gold-find"},
	]},
]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var board: Dictionary = _read_code(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"step": 0,
		"timeLimit": DIAL_COUNT,
		"timeUnit": "steps",
		"confirmed": false,
		"boardSource": board["boardSource"],
		"board": {
			"code": board["code"],
			"dialMax": DIAL_MAX,
			"dialCount": DIAL_COUNT,
		},
		"dials": [null, null, null, null, null],
		"resolutions": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not cache-crack")
		return next
	if bool(next.get("confirmed", false)) or int(next.get("step", 0)) >= int(next.get("timeLimit", DIAL_COUNT)):
		push_error("cache dial budget is spent")
		return next
	var type: String = str(input.get("type", ""))
	if type != "set" and type != "confirm":
		push_error("input.type must be set or confirm")
		return next
	if type == "confirm":
		next["confirmed"] = true
		var confirm_inputs: Array = next["inputs"]
		confirm_inputs.append({"type": "confirm"})
		var confirm_transcript: Array = next["transcript"]
		confirm_transcript.append(Last100MinigameShared.canonical_input(input))
		return next
	var step: int = int(next.get("step", 0))
	if not input.has("step") or int(input["step"]) != step:
		push_error("input.step must be the next cache step")
		return next
	if not input.has("dial"):
		push_error("dial must be 0 through 4")
		return next
	var dial: int = int(input["dial"])
	if dial < 0 or dial >= DIAL_COUNT or dial != step:
		push_error("dial must match the current step")
		return next
	if not input.has("value"):
		push_error("value must be an integer from 0 to 3")
		return next
	var value: int = int(input["value"])
	if value < 0 or value > DIAL_MAX:
		push_error("value must be an integer from 0 to 3")
		return next
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var code_raw: Variant = board.get("code", [])
	var code: Array = code_raw if code_raw is Array else []
	var target: int = int(code[dial]) if dial >= 0 and dial < code.size() else -1
	var hit: bool = value == target
	var dials: Array = next["dials"]
	dials[dial] = value
	var resolutions: Array = next["resolutions"]
	resolutions.append({
		"step": step,
		"dial": dial,
		"value": value,
		"target": target,
		"hit": hit,
		"points": POINTS_PER_HIT if hit else 0,
	})
	var inputs: Array = next["inputs"]
	inputs.append({
		"type": "set",
		"step": int(input["step"]),
		"dial": dial,
		"value": value,
	})
	var transcript: Array = next["transcript"]
	transcript.append(Last100MinigameShared.canonical_input(input))
	next["step"] = step + 1
	return next


static func finish(state: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	var confirmed: bool = bool(next.get("confirmed", false))
	var step: int = int(next.get("step", 0))
	if not confirmed and step < int(next.get("timeLimit", DIAL_COUNT)):
		push_error("cache requires five dial sets or confirm")
		return {}
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var code_raw: Variant = board.get("code", [])
	var code: Array = code_raw if code_raw is Array else []
	var dials_raw: Variant = next.get("dials", [])
	var dials: Array = dials_raw if dials_raw is Array else []
	var score: int = 0
	for dial in range(DIAL_COUNT):
		if dial >= dials.size() or dial >= code.size():
			continue
		var value: Variant = dials[dial]
		if value != null and int(value) == int(code[dial]):
			score += POINTS_PER_HIT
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
		"confirmed": confirmed,
		"inputCount": (next.get("inputs", []) as Array).size(),
		"timeLimit": next.get("timeLimit", DIAL_COUNT),
		"timeUnit": next.get("timeUnit", "steps"),
		"stepsResolved": step,
		"transcriptDigest": transcript_digest,
		"resultDigest": Last100MinigameShared.result_digest(
			GAME_ID, str(next.get("seed", "")), score, rewards, transcript_digest
		),
	}


static func current_target(state: Dictionary) -> int:
	var step: int = int(state.get("step", 0))
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var code_raw: Variant = board.get("code", [])
	var code: Array = code_raw if code_raw is Array else []
	if step < 0 or step >= code.size():
		return -1
	return int(code[step])


static func _read_code(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("code"):
		return {"code": _code_from_seed(seed_value), "boardSource": "seed"}
	var rows: Array = options["code"]
	var code: Array = []
	for i in range(rows.size()):
		code.append(int(rows[i]))
	return {"code": code, "boardSource": "override"}


static func _code_from_seed(seed_value: String) -> Array:
	var next := Last100MinigameShared.rng_for("cache", seed_value)
	var code: Array = []
	for _i in range(DIAL_COUNT):
		code.append(next.call() % (DIAL_MAX + 1))
	return code


static func _resources_for_score(score: int) -> Array:
	for row in GRANT_TABLE:
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return (row["resources"] as Array).duplicate(true)
	return []
