class_name Last100ScavengeSweepRules
extends RefCounted
## Offline GDScript port of minigames/scavengeSweep.js scoring.
## Mirrors createGame / applyInput / finish for the presentation demo.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "scavenge-sweep"
const TIME_LIMIT := 8
const LANES := 3
const KINDS := ["food", "spare-parts", "food", "spare-parts", "hazard"]

const GRANT_TABLE := [
	{"minScore": 0, "maxScore": 19, "resources": []},
	{"minScore": 20, "maxScore": 49, "resources": [{"resource": "spare-parts", "amount": 1, "label": "scrap"}]},
	{"minScore": 50, "maxScore": 79, "resources": [
		{"resource": "spare-parts", "amount": 1, "label": "scrap"},
		{"resource": "food", "amount": 1, "label": "food"},
	]},
	{"minScore": 80, "maxScore": 100, "resources": [
		{"resource": "spare-parts", "amount": 2, "label": "scrap"},
		{"resource": "food", "amount": 2, "label": "food"},
	]},
]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized := _normalize_seed(seed_value)
	var board := _read_spawns(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"step": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "steps",
		"boardSource": board["boardSource"],
		"board": {"spawns": board["spawns"]},
		"resolutions": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not scavenge-sweep")
		return next
	var step: int = int(next.get("step", 0))
	if step >= int(next.get("timeLimit", TIME_LIMIT)):
		push_error("scavenge step budget is spent")
		return next
	var type: String = str(input.get("type", ""))
	if type != "sweep" and type != "drag" and type != "pass":
		push_error("input.type must be sweep, drag, or pass")
		return next
	if not input.has("step") or int(input["step"]) != step:
		push_error("input.step must be the next scavenge step")
		return next
	var lane: Variant = null
	if type != "pass":
		if not input.has("lane"):
			push_error("lane must be 0, 1, or 2")
			return next
		lane = int(input["lane"])
		if int(lane) < 0 or int(lane) >= LANES:
			push_error("lane must be 0, 1, or 2")
			return next
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var spawns_raw: Variant = board.get("spawns", [])
	var spawns: Array = spawns_raw if spawns_raw is Array else []
	var spawn_raw: Variant = spawns[step] if step >= 0 and step < spawns.size() else {}
	var spawn: Dictionary = spawn_raw if spawn_raw is Dictionary else {}
	var scored: Dictionary = _points_for(spawn, lane)
	var resolutions: Array = next["resolutions"]
	resolutions.append({
		"step": step,
		"type": type,
		"lane": lane,
		"outcome": scored["outcome"],
		"points": scored["points"],
	})
	var inputs: Array = next["inputs"]
	inputs.append({
		"type": type,
		"step": int(input["step"]),
		"lane": null if type == "pass" else lane,
	})
	var transcript: Array = next["transcript"]
	transcript.append(_canonical_input(input))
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
	var transcript_digest: String = _transcript_digest(GAME_ID, str(next.get("seed", "")), transcript)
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
		"resultDigest": _result_digest(GAME_ID, str(next.get("seed", "")), score, rewards, transcript_digest),
	}


static func current_spawn(state: Dictionary) -> Dictionary:
	var step: int = int(state.get("step", 0))
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var spawns_raw: Variant = board.get("spawns", [])
	var spawns: Array = spawns_raw if spawns_raw is Array else []
	if step < 0 or step >= spawns.size():
		return {}
	var spawn_raw: Variant = spawns[step]
	return spawn_raw if spawn_raw is Dictionary else {}


static func _normalize_seed(seed_value: Variant) -> String:
	if typeof(seed_value) == TYPE_INT:
		return str(seed_value)
	if typeof(seed_value) == TYPE_FLOAT and float(seed_value) == floor(float(seed_value)):
		return str(int(seed_value))
	if typeof(seed_value) == TYPE_STRING and str(seed_value).strip_edges() != "":
		return str(seed_value)
	return "1"


static func _read_spawns(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("spawns"):
		return {"spawns": _spawn_from_seed(seed_value), "boardSource": "seed"}
	var rows: Array = options["spawns"]
	var spawns: Array = []
	for i in range(rows.size()):
		var row: Dictionary = rows[i]
		spawns.append({
			"step": i,
			"lane": int(row.get("lane", 0)),
			"kind": str(row.get("kind", "food")),
		})
	return {"spawns": spawns, "boardSource": "override"}


static func _spawn_from_seed(seed_value: String) -> Array:
	var next := _rng_for("scavenge", seed_value)
	var spawns: Array = []
	for step in range(TIME_LIMIT):
		spawns.append({
			"step": step,
			"lane": next.call() % LANES,
			"kind": KINDS[next.call() % KINDS.size()],
		})
	return spawns


static func _points_for(spawn: Dictionary, lane: Variant) -> Dictionary:
	if lane == null or int(lane) != int(spawn.get("lane", -1)):
		return {"points": 0, "outcome": "miss"}
	var kind := str(spawn.get("kind", ""))
	if kind == "hazard":
		return {"points": -5, "outcome": "hazard"}
	if kind == "food":
		return {"points": 10, "outcome": "food"}
	return {"points": 15, "outcome": "spare-parts"}


static func _resources_for_score(score: int) -> Array:
	for row in GRANT_TABLE:
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return (row["resources"] as Array).duplicate(true)
	return []


static func _canonical_input(input: Dictionary) -> String:
	var keys: Array = input.keys()
	keys.sort()
	var parts: Array = []
	for key in keys:
		parts.append("%s:%s" % [str(key), str(input[key])])
	return ",".join(parts)


static func _hash_seed(text: String) -> int:
	## Same FNV-1a path as minigames/shared.js hashSeed.
	var hash_value := 2166136261
	for i in text.length():
		hash_value = _to_i32(hash_value ^ text.unicode_at(i))
		hash_value = _imul(hash_value, 16777619)
	return hash_value & 0xFFFFFFFF


static func _imul(a: int, b: int) -> int:
	## JS Math.imul: signed 32-bit multiply.
	var aa := _to_i32(a)
	var bb := _to_i32(b)
	var ah := ((aa & 0xFFFFFFFF) >> 16) & 0xFFFF
	var al := aa & 0xFFFF
	var bh := ((bb & 0xFFFFFFFF) >> 16) & 0xFFFF
	var bl := bb & 0xFFFF
	var low := al * bl
	var mid := (((ah * bl + al * bh) << 16) & 0xFFFFFFFF)
	return _to_i32((low + mid) & 0xFFFFFFFF)


static func _to_i32(value: int) -> int:
	var signed := value & 0xFFFFFFFF
	if signed >= 0x80000000:
		return signed - 0x100000000
	return signed


static func _ushr(value: int, bits: int) -> int:
	return (value & 0xFFFFFFFF) >> bits


static func _rng_for(label: String, seed_value: String) -> Callable:
	## mulberry32 from minigames/shared.js.
	var state := {"a": _hash_seed("%s:%s" % [label, seed_value])}
	return func() -> int:
		var a := _to_i32(int(state["a"]))
		a = _to_i32(a + 0x6D2B79F5)
		state["a"] = a
		var t := _imul(a ^ _ushr(a, 15), 1 | a)
		t = _to_i32((t + _imul(t ^ _ushr(t, 7), 61 | t)) ^ t)
		return (t ^ _ushr(t, 14)) & 0xFFFFFFFF


static func _to_digest(value: int) -> String:
	var hex := "%x" % (value & 0xFFFFFFFF)
	while hex.length() < 8:
		hex = "0" + hex
	return hex


static func _transcript_digest(game_id: String, seed_value: String, transcript: Array) -> String:
	var text := "%s|%s" % [game_id, seed_value]
	for row in transcript:
		text += "|%s" % str(row)
	return _to_digest(_hash_seed(text))


static func _reward_canon(reward: Dictionary) -> String:
	if str(reward.get("kind", "")) == "resource":
		return "resource:%s:%s" % [str(reward.get("resource", "")), str(reward.get("amount", 0))]
	return "infra:%s:%s:%s:%s" % [
		str(reward.get("tag", "")),
		str(reward.get("reduction", 0)),
		str(reward.get("assetId", "")),
		str(reward.get("edgeId", "")),
	]


static func _result_digest(game_id: String, seed_value: String, score: int, rewards: Array, transcript: String) -> String:
	var text := "%s|%s|%s|%s" % [game_id, seed_value, str(score), transcript]
	for reward in rewards:
		text += "|%s" % _reward_canon(reward)
	return _to_digest(_hash_seed(text))
