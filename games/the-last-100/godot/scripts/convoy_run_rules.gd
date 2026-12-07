class_name Last100ConvoyRunRules
extends RefCounted
## Offline GDScript port of minigames/convoyRun.js scoring.
## Pure deterministic function of (seed, vehicleId, inputLog). No kernel writes.

const GAME_ID := "convoy-run"
const HOST_MINIGAME_ID := "minigame.convoy-run"
const TIME_LIMIT := 6
const SEGMENT_COUNT := 6

const SEGMENT_KINDS := [
	"ash-flats",
	"wreck-pile",
	"raider-ambush",
	"solar-relay",
	"dust-squall",
	"bridge-chasm",
]

const CHOICE_IDS := ["safe", "push", "greed"]

const VEHICLE_IDS := [
	"buggy-mk1",
	"ash-runner",
	"volt-hauler",
	"iron-vanguard",
]

const VEHICLES := {
	"buggy-mk1": {
		"id": "buggy-mk1",
		"name": "Buggy Mk-I",
		"unlockMode": "starter",
		"goldCost": 0,
		"achievementRuns": 0,
		"achievementMinHullPct": 0,
		"powerCost": 6,
		"batteryMax": 100,
		"hullMax": 100,
		"cargoCap": 6,
		"timerSeconds": 6.5,
		"armorBonus": 0,
	},
	"ash-runner": {
		"id": "ash-runner",
		"name": "Ash Runner",
		"unlockMode": "gold",
		"goldCost": 35,
		"achievementRuns": 0,
		"achievementMinHullPct": 0,
		"powerCost": 5,
		"batteryMax": 110,
		"hullMax": 105,
		"cargoCap": 8,
		"timerSeconds": 8.0,
		"armorBonus": 2,
	},
	"volt-hauler": {
		"id": "volt-hauler",
		"name": "Volt Hauler",
		"unlockMode": "gold",
		"goldCost": 60,
		"achievementRuns": 0,
		"achievementMinHullPct": 0,
		"powerCost": 7,
		"batteryMax": 120,
		"hullMax": 125,
		"cargoCap": 12,
		"timerSeconds": 6.5,
		"armorBonus": 4,
	},
	"iron-vanguard": {
		"id": "iron-vanguard",
		"name": "Iron Vanguard",
		"unlockMode": "achievement",
		"goldCost": 0,
		"achievementRuns": 3,
		"achievementMinHullPct": 75,
		"powerCost": 6,
		"batteryMax": 115,
		"hullMax": 150,
		"cargoCap": 10,
		"timerSeconds": 7.5,
		"armorBonus": 7,
	},
}

const GRANT_TABLE := [
	{"minScore": 0, "maxScore": 19, "resources": []},
	{"minScore": 20, "maxScore": 49, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "spare-parts"},
		{"resource": "metal", "amount": 1, "label": "metal"},
	]},
	{"minScore": 50, "maxScore": 79, "resources": [
		{"resource": "spare-parts", "amount": 2, "label": "spare-parts"},
		{"resource": "metal", "amount": 1, "label": "metal"},
		{"resource": "electronics", "amount": 1, "label": "electronics"},
	]},
	{"minScore": 80, "maxScore": 100, "resources": [
		{"resource": "spare-parts", "amount": 2, "label": "spare-parts"},
		{"resource": "metal", "amount": 2, "label": "metal"},
		{"resource": "electronics", "amount": 2, "label": "electronics"},
		{"resource": "construction-material", "amount": 1, "label": "construction-material"},
	]},
]

const SEGMENT_OUTCOMES := {
	"ash-flats": {
		"safe": {"battery": -10, "hull": 0, "cargo": 1},
		"push": {"battery": -14, "hull": -4, "cargo": 2},
		"greed": {"battery": -18, "hull": -10, "cargo": 3},
	},
	"wreck-pile": {
		"safe": {"battery": -11, "hull": -3, "cargo": 1},
		"push": {"battery": -15, "hull": -9, "cargo": 2},
		"greed": {"battery": -19, "hull": -16, "cargo": 3},
	},
	"raider-ambush": {
		"safe": {"battery": -14, "hull": -6, "cargo": 0},
		"push": {"battery": -16, "hull": -12, "cargo": 2},
		"greed": {"battery": -20, "hull": -20, "cargo": 3},
	},
	"solar-relay": {
		"safe": {"battery": 18, "hull": 0, "cargo": 0},
		"push": {"battery": 10, "hull": -4, "cargo": 1},
		"greed": {"battery": -6, "hull": -10, "cargo": 3},
	},
	"dust-squall": {
		"safe": {"battery": -12, "hull": -2, "cargo": 1},
		"push": {"battery": -16, "hull": -10, "cargo": 2},
		"greed": {"battery": -21, "hull": -15, "cargo": 3},
	},
	"bridge-chasm": {
		"safe": {"battery": -11, "hull": -4, "cargo": 1},
		"push": {"battery": -17, "hull": -11, "cargo": 2},
		"greed": {"battery": -20, "hull": -18, "cargo": 3},
	},
}


static func get_vehicle(vehicle_id: String = "buggy-mk1") -> Dictionary:
	if VEHICLES.has(vehicle_id):
		return (VEHICLES[vehicle_id] as Dictionary).duplicate(true)
	return (VEHICLES["buggy-mk1"] as Dictionary).duplicate(true)


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var vid := str(options.get("vehicleId", "buggy-mk1"))
	var vehicle: Dictionary = get_vehicle(vid)
	var board: Dictionary = _read_segments(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"vehicleId": str(vehicle["id"]),
		"step": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "steps",
		"boardSource": board["boardSource"],
		"board": {"segments": board["segments"]},
		"battery": int(vehicle["batteryMax"]),
		"batteryMax": int(vehicle["batteryMax"]),
		"hull": int(vehicle["hullMax"]),
		"hullMax": int(vehicle["hullMax"]),
		"cargo": 0,
		"cargoCap": int(vehicle["cargoCap"]),
		"powerCost": int(vehicle["powerCost"]),
		"wrecked": false,
		"resolutions": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not convoy-run")
		return next
	var step: int = int(next.get("step", 0))
	var time_limit: int = int(next.get("timeLimit", TIME_LIMIT))
	if step >= time_limit or bool(next.get("wrecked", false)):
		push_error("convoy run is already finished")
		return next
	var input_type: String = str(input.get("type", ""))
	if input_type != "choose" and input_type != "timeout":
		push_error("input.type must be choose or timeout")
		return next
	if not input.has("step") or int(input["step"]) != step:
		push_error("input.step must match current step")
		return next
	var action: String = "timeout"
	if input_type == "choose":
		var choice := str(input.get("choice", ""))
		if not CHOICE_IDS.has(choice):
			push_error("input.choice must be safe, push, or greed")
			return next
		action = choice
	var vehicle: Dictionary = get_vehicle(str(next.get("vehicleId", "buggy-mk1")))
	var board: Dictionary = next.get("board", {}) as Dictionary
	var segments: Array = board.get("segments", []) as Array
	var seg_row: Dictionary = segments[step] as Dictionary if step >= 0 and step < segments.size() else {"kind": "ash-flats"}
	var kind: String = str(seg_row.get("kind", "ash-flats"))
	var step_res: Dictionary = _resolve_segment_step(kind, action, vehicle, int(next.get("battery", 0)))

	var battery: int = clampi(int(next.get("battery", 0)) + int(step_res["batteryDelta"]), 0, int(next.get("batteryMax", 100)))
	var hull: int = clampi(int(next.get("hull", 0)) + int(step_res["hullDelta"]), 0, int(next.get("hullMax", 100)))
	var cargo: int = clampi(int(next.get("cargo", 0)) + int(step_res["cargoDelta"]), 0, int(next.get("cargoCap", 6)))
	var wrecked: bool = hull <= 0

	next["battery"] = battery
	next["hull"] = hull
	next["cargo"] = cargo
	next["wrecked"] = wrecked

	var resolutions: Array = next["resolutions"]
	resolutions.append({
		"step": step,
		"kind": kind,
		"type": input_type,
		"choice": action,
		"outcome": step_res["outcome"],
		"batteryDelta": step_res["batteryDelta"],
		"hullDelta": step_res["hullDelta"],
		"cargoDelta": step_res["cargoDelta"],
		"batteryAfter": battery,
		"hullAfter": hull,
		"cargoAfter": cargo,
	})
	var inputs: Array = next["inputs"]
	if input_type == "choose":
		inputs.append({"type": "choose", "choice": action, "step": int(input["step"])})
	else:
		inputs.append({"type": "timeout", "step": int(input["step"])})
	var transcript: Array = next["transcript"]
	transcript.append(Last100MinigameShared.canonical_input(input))
	next["step"] = time_limit if wrecked else step + 1
	return next


static func finish(state: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	var cargo: int = int(next.get("cargo", 0))
	var cargo_cap: int = maxi(1, int(next.get("cargoCap", 6)))
	var hull: int = int(next.get("hull", 0))
	var hull_max: int = maxi(1, int(next.get("hullMax", 100)))
	var battery: int = int(next.get("battery", 0))
	var battery_max: int = maxi(1, int(next.get("batteryMax", 100)))
	var wrecked: bool = bool(next.get("wrecked", false)) or hull <= 0

	var cargo_pct: int = int((cargo * 100) / cargo_cap)
	var hull_pct: int = int((hull * 100) / hull_max)
	var battery_pct: int = int((battery * 100) / battery_max)
	var raw: int = int((cargo_pct * 55 + hull_pct * 35 + battery_pct * 10) / 100)
	if wrecked:
		raw = mini(raw, 35)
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
	var transcript: Array = next.get("transcript", []) as Array
	var t_digest: String = Last100MinigameShared.transcript_digest(GAME_ID, str(next.get("seed", "")), transcript)
	var r_digest: String = Last100MinigameShared.result_digest(GAME_ID, str(next.get("seed", "")), score, rewards, t_digest)
	var resolutions: Array = next.get("resolutions", []) as Array
	var time_limit: int = int(next.get("timeLimit", TIME_LIMIT))
	var clean_finish: bool = (not wrecked) and int(next.get("step", 0)) >= time_limit and hull_pct >= 75
	return {
		"gameId": GAME_ID,
		"seed": str(next.get("seed", "")),
		"vehicleId": str(next.get("vehicleId", "buggy-mk1")),
		"score": score,
		"scoreScale": "points-0-100",
		"rewards": rewards,
		"leaderboardSafe": false,
		"deterministic": true,
		"optional": true,
		"mandatoryForSurvival": false,
		"appliedToKernel": false,
		"leaderboardPolicy": "offline-bonus-only",
		"transcriptDigest": t_digest,
		"resultDigest": r_digest,
		"summary": {
			"stepsTaken": resolutions.size(),
			"timeLimit": time_limit,
			"vehicleId": str(next.get("vehicleId", "buggy-mk1")),
			"powerCost": int(next.get("powerCost", 6)),
			"battery": battery,
			"batteryMax": battery_max,
			"batteryPct": battery_pct,
			"hull": hull,
			"hullMax": hull_max,
			"hullPct": hull_pct,
			"cargo": cargo,
			"cargoCap": cargo_cap,
			"cargoPct": cargo_pct,
			"wrecked": wrecked,
			"cleanFinish": clean_finish,
		},
	}


static func _segments_from_seed(seed_value: String) -> Array:
	var rng: Callable = Last100MinigameShared.rng_for("convoy", seed_value)
	var segments: Array = []
	for i in range(SEGMENT_COUNT):
		var idx: int = int(rng.call()) % SEGMENT_KINDS.size()
		segments.append({"segment": i, "kind": SEGMENT_KINDS[idx]})
	return segments


static func _read_segments(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("segments"):
		return {"segments": _segments_from_seed(seed_value), "boardSource": "seed"}
	var raw_segments: Variant = options.get("segments")
	if typeof(raw_segments) != TYPE_ARRAY or (raw_segments as Array).size() != SEGMENT_COUNT:
		return {"segments": _segments_from_seed(seed_value), "boardSource": "seed"}
	var segments: Array = []
	for i in range(SEGMENT_COUNT):
		var row: Dictionary = (raw_segments as Array)[i] as Dictionary
		var kind := str(row.get("kind", "ash-flats"))
		if not SEGMENT_KINDS.has(kind):
			kind = "ash-flats"
		segments.append({"segment": i, "kind": kind})
	return {"segments": segments, "boardSource": "override"}


static func _resolve_segment_step(kind: String, action: String, vehicle: Dictionary, current_battery: int) -> Dictionary:
	var armor: int = int(vehicle.get("armorBonus", 0))
	if action == "timeout":
		var raw_damage: int = maxi(6, 18 - armor)
		return {
			"outcome": "timeout",
			"batteryDelta": -14,
			"hullDelta": -raw_damage,
			"cargoDelta": 0,
		}
	var table: Dictionary = SEGMENT_OUTCOMES.get(kind, SEGMENT_OUTCOMES["ash-flats"]) as Dictionary
	var base: Dictionary = table.get(action, table["safe"]) as Dictionary
	var hull_delta: int = int(base["hull"])
	if hull_delta < 0:
		hull_delta = mini(0, hull_delta + armor)
	var cargo_delta: int = int(base["cargo"])
	var battery_delta: int = int(base["battery"])
	if current_battery <= 0 and battery_delta < 0:
		hull_delta -= 8
		cargo_delta = maxi(0, cargo_delta - 1)
	return {
		"outcome": action,
		"batteryDelta": battery_delta,
		"hullDelta": hull_delta,
		"cargoDelta": cargo_delta,
	}


static func _resources_for_score(score: int) -> Array:
	for row in GRANT_TABLE:
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return (row["resources"] as Array).duplicate(true)
	return []
