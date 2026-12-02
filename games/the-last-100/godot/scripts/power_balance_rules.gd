class_name Last100PowerBalanceRules
extends RefCounted
## Offline GDScript port of minigames/powerBalance.js scoring.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "power-balance"
const TIME_LIMIT := 8
const NUDGE := 8
const GREEN_MIN := -15
const GREEN_MAX := 15

const FUEL_TABLE := [
	{"minScore": 0, "maxScore": 3, "amount": 0},
	{"minScore": 4, "maxScore": 6, "amount": 1},
	{"minScore": 7, "maxScore": 8, "amount": 2},
]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var board: Dictionary = _read_drifts(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"step": 0,
		"needle": 0,
		"greenSteps": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "steps",
		"boardSource": board["boardSource"],
		"board": {
			"drifts": board["drifts"],
			"greenMin": GREEN_MIN,
			"greenMax": GREEN_MAX,
			"nudge": NUDGE,
		},
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not power-balance")
		return next
	var step: int = int(next.get("step", 0))
	if step >= int(next.get("timeLimit", TIME_LIMIT)):
		push_error("power step budget is spent")
		return next
	if str(input.get("type", "")) != "nudge":
		push_error("input.type must be nudge")
		return next
	var direction: int = int(input.get("direction", 0))
	if direction != -1 and direction != 0 and direction != 1:
		push_error("direction must be -1, 0, or 1")
		return next
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var drifts_raw: Variant = board.get("drifts", [])
	var drifts: Array = drifts_raw if drifts_raw is Array else []
	var drift: int = int(drifts[step]) if step >= 0 and step < drifts.size() else 0
	var needle: int = clampi(int(next.get("needle", 0)) + drift + (direction * NUDGE), -100, 100)
	next["needle"] = needle
	if needle >= GREEN_MIN and needle <= GREEN_MAX:
		next["greenSteps"] = int(next.get("greenSteps", 0)) + 1
	var inputs: Array = next["inputs"]
	inputs.append({"type": "nudge", "direction": direction})
	var transcript: Array = next["transcript"]
	transcript.append(Last100MinigameShared.canonical_input(input))
	next["step"] = step + 1
	return next


static func finish(state: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	var score: int = int(next.get("greenSteps", 0))
	var amount: int = _fuel_for(score)
	var rewards: Array = []
	if amount > 0:
		rewards.append({
			"kind": "resource",
			"resource": "fuel",
			"amount": amount,
			"label": "generator-fuel",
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
		"scoreScale": "green-steps-0-8",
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
		"stepsResolved": int(next.get("step", 0)),
		"transcriptDigest": transcript_digest,
		"resultDigest": Last100MinigameShared.result_digest(
			GAME_ID, str(next.get("seed", "")), score, rewards, transcript_digest
		),
	}


static func current_drift(state: Dictionary) -> int:
	var step: int = int(state.get("step", 0))
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var drifts_raw: Variant = board.get("drifts", [])
	var drifts: Array = drifts_raw if drifts_raw is Array else []
	if step < 0 or step >= drifts.size():
		return 0
	return int(drifts[step])


static func _fuel_for(score: int) -> int:
	for row_item in FUEL_TABLE:
		var row: Dictionary = row_item
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return int(row["amount"])
	return 0


static func _read_drifts(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("drifts"):
		return {"drifts": _drifts_from_seed(seed_value), "boardSource": "seed"}
	var rows: Array = options["drifts"]
	var drifts: Array = []
	for value in rows:
		drifts.append(int(value))
	return {"drifts": drifts, "boardSource": "override"}


static func _drifts_from_seed(seed_value: String) -> Array:
	var next: Callable = Last100MinigameShared.rng_for("power", seed_value)
	var drifts: Array = []
	for _step in range(TIME_LIMIT):
		drifts.append((int(next.call()) % 25) - 12)
	return drifts
