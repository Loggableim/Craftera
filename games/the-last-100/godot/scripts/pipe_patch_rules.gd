class_name Last100PipePatchRules
extends RefCounted
## Offline GDScript port of minigames/pipePatch.js scoring.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "pipe-patch"
const TIME_LIMIT := 6
const NODES := ["inlet", "n0", "n1", "n2", "outlet"]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var board: Dictionary = _read_links(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"attempts": 0,
		"wrongAttempts": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "attempts",
		"boardSource": board["boardSource"],
		"assetId": options.get("assetId", null),
		"edgeId": options.get("edgeId", null),
		"board": {
			"nodes": NODES.duplicate(),
			"links": board["links"],
			"correctKeys": board["correctKeys"],
			"decoys": board["decoys"],
		},
		"connectedKeys": [],
		"attemptedKeys": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not pipe-patch")
		return next
	if int(next.get("attempts", 0)) >= int(next.get("timeLimit", TIME_LIMIT)):
		push_error("pipe attempt budget is spent")
		return next
	if str(input.get("type", "")) != "connect":
		push_error("input.type must be connect")
		return next
	var from_node: String = str(input.get("from", ""))
	var to_node: String = str(input.get("to", ""))
	if from_node == "" or to_node == "" or from_node == to_node:
		push_error("connect requires distinct from and to")
		return next
	if NODES.find(from_node) < 0 or NODES.find(to_node) < 0:
		push_error("connect nodes must be on the pipe board")
		return next
	var key: String = _link_key(from_node, to_node)
	var attempted: Array = next["attemptedKeys"]
	if attempted.find(key) >= 0:
		push_error("that pipe link was already attempted")
		return next
	var board: Dictionary = next["board"]
	var correct_keys: Array = board["correctKeys"]
	var correct: bool = correct_keys.find(key) >= 0
	attempted.append(key)
	next["attempts"] = int(next["attempts"]) + 1
	if correct:
		var connected: Array = next["connectedKeys"]
		connected.append(key)
	else:
		next["wrongAttempts"] = int(next["wrongAttempts"]) + 1
	var inputs: Array = next["inputs"]
	inputs.append({"type": "connect", "from": from_node, "to": to_node})
	var transcript: Array = next["transcript"]
	transcript.append(Last100MinigameShared.canonical_input(input))
	return next


static func finish(state: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	var connected_raw: Variant = next.get("connectedKeys", [])
	var connected: Array = connected_raw if connected_raw is Array else []
	var wrong: int = int(next.get("wrongAttempts", 0))
	var success: bool = connected.size() == links.size()
	var perfect: bool = success and wrong == 0
	var score: int = 0
	if success:
		score = maxi(25, 100 - (wrong * 15))
	var rewards: Array = []
	if success:
		rewards.append({
			"kind": "infra-damage",
			"tag": "wear.damaged",
			"reduction": 25,
			"assetId": next.get("assetId", null),
			"edgeId": next.get("edgeId", null),
			"label": "wear.damaged -25",
		})
		if perfect:
			rewards.append({
				"kind": "infra-damage",
				"tag": "infrastructure-fault",
				"reduction": 25,
				"assetId": next.get("assetId", null),
				"edgeId": null,
				"label": "infrastructure-fault -25",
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
		"success": success,
		"perfect": perfect,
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
		"timeUnit": next.get("timeUnit", "attempts"),
		"stepsResolved": int(next.get("attempts", 0)),
		"transcriptDigest": transcript_digest,
		"resultDigest": Last100MinigameShared.result_digest(
			GAME_ID, str(next.get("seed", "")), score, rewards, transcript_digest
		),
	}


static func candidate_links(state: Dictionary) -> Array:
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var links_raw: Variant = board.get("links", [])
	var links: Array = links_raw if links_raw is Array else []
	var decoys_raw: Variant = board.get("decoys", [])
	var decoys: Array = decoys_raw if decoys_raw is Array else []
	var out: Array = []
	for row in links:
		if typeof(row) == TYPE_DICTIONARY:
			out.append(row.duplicate(true))
	for row in decoys:
		if typeof(row) == TYPE_DICTIONARY:
			out.append(row.duplicate(true))
	return out


static func _link_key(from_node: String, to_node: String) -> String:
	if from_node < to_node:
		return "%s|%s" % [from_node, to_node]
	return "%s|%s" % [to_node, from_node]


static func _read_links(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("links"):
		var links: Array = _chain_from_seed(seed_value)
		var keyed: Dictionary = _keys_for(links)
		return {
			"links": links,
			"correctKeys": keyed["keys"],
			"decoys": [_decoy_for(keyed["correct"])],
			"boardSource": "seed",
		}
	var rows: Array = options["links"]
	var links_override: Array = []
	for i in range(rows.size()):
		var row: Dictionary = rows[i]
		links_override.append({"from": str(row.get("from", "")), "to": str(row.get("to", ""))})
	var keyed_override: Dictionary = _keys_for(links_override)
	var decoys: Array = [_decoy_for(keyed_override["correct"])]
	if options.has("decoys") and options["decoys"] is Array:
		decoys = []
		for decoy_item in options["decoys"]:
			if typeof(decoy_item) != TYPE_DICTIONARY:
				continue
			var decoy: Dictionary = decoy_item
			decoys.append({"from": str(decoy.get("from", "")), "to": str(decoy.get("to", ""))})
	return {
		"links": links_override,
		"correctKeys": keyed_override["keys"],
		"decoys": decoys,
		"boardSource": "override",
	}


static func _chain_from_seed(seed_value: String) -> Array:
	var next: Callable = Last100MinigameShared.rng_for("pipe", seed_value)
	var mids: Array = _shuffle(["n0", "n1", "n2"], next)
	var chain: Array = ["inlet", mids[0], mids[1], mids[2], "outlet"]
	var links: Array = []
	for i in range(chain.size() - 1):
		links.append({"from": str(chain[i]), "to": str(chain[i + 1])})
	return links


static func _shuffle(items: Array, next: Callable) -> Array:
	var copy: Array = items.duplicate()
	for i in range(copy.size() - 1, 0, -1):
		var j: int = int(next.call()) % (i + 1)
		var tmp: Variant = copy[i]
		copy[i] = copy[j]
		copy[j] = tmp
	return copy


static func _keys_for(links: Array) -> Dictionary:
	var correct: Dictionary = {}
	var keys: Array = []
	for row_item in links:
		if typeof(row_item) != TYPE_DICTIONARY:
			continue
		var row: Dictionary = row_item
		var key: String = _link_key(str(row.get("from", "")), str(row.get("to", "")))
		correct[key] = true
		keys.append(key)
	return {"correct": correct, "keys": keys}


static func _decoy_for(correct: Dictionary) -> Dictionary:
	var candidates: Array = [
		{"from": "n0", "to": "n1"},
		{"from": "n0", "to": "n2"},
		{"from": "n1", "to": "n2"},
		{"from": "n0", "to": "outlet"},
		{"from": "n1", "to": "inlet"},
		{"from": "n2", "to": "inlet"},
	]
	for row_item in candidates:
		var row: Dictionary = row_item
		var key: String = _link_key(str(row["from"]), str(row["to"]))
		if not correct.has(key):
			return row.duplicate(true)
	return {"from": "n0", "to": "outlet"}
