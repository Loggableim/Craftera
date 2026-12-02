class_name Last100RuinCrawlRules
extends RefCounted
## Offline GDScript port of minigames/ruinCrawl.js scoring.
## Does not touch the JavaScript kernel. appliedToKernel stays false.

const GAME_ID := "ruin-crawl"
const TIME_LIMIT := 6
const SITE_COUNT := 6
const KINDS := ["metal", "wood", "construction-material", "medicine", "hazard", "empty"]

const GRANT_TABLE := [
	{"minScore": 0, "maxScore": 19, "resources": []},
	{"minScore": 20, "maxScore": 49, "resources": [
		{"resource": "construction-material", "amount": 1, "label": "construction-material"},
	]},
	{"minScore": 50, "maxScore": 79, "resources": [
		{"resource": "construction-material", "amount": 1, "label": "construction-material"},
		{"resource": "metal", "amount": 1, "label": "metal"},
		{"resource": "wood", "amount": 1, "label": "wood"},
	]},
	{"minScore": 80, "maxScore": 100, "resources": [
		{"resource": "construction-material", "amount": 2, "label": "construction-material"},
		{"resource": "metal", "amount": 1, "label": "metal"},
		{"resource": "wood", "amount": 1, "label": "wood"},
		{"resource": "medicine", "amount": 1, "label": "medicine"},
	]},
]


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	var normalized: String = Last100MinigameShared.normalize_seed(seed_value)
	var board: Dictionary = _read_sites(options, normalized)
	return {
		"gameId": GAME_ID,
		"seed": normalized,
		"step": 0,
		"timeLimit": TIME_LIMIT,
		"timeUnit": "steps",
		"boardSource": board["boardSource"],
		"board": {"sites": board["sites"]},
		"resolutions": [],
		"inputs": [],
		"transcript": [],
		"optional": true,
		"mandatoryForSurvival": false,
	}


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var next: Dictionary = state.duplicate(true)
	if str(next.get("gameId", "")) != GAME_ID:
		push_error("state is not ruin-crawl")
		return next
	var step: int = int(next.get("step", 0))
	if step >= int(next.get("timeLimit", TIME_LIMIT)):
		push_error("ruin step budget is spent")
		return next
	var type: String = str(input.get("type", ""))
	if type != "enter" and type != "skip" and type != "pass":
		push_error("input.type must be enter, skip, or pass")
		return next
	if not input.has("step") or int(input["step"]) != step:
		push_error("input.step must be the next ruin step")
		return next
	if not input.has("site"):
		push_error("site must be 0 through 5")
		return next
	var site: int = int(input["site"])
	if site < 0 or site >= SITE_COUNT or site != step:
		push_error("site must match the current step")
		return next
	var board_raw: Variant = next.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var sites_raw: Variant = board.get("sites", [])
	var sites: Array = sites_raw if sites_raw is Array else []
	var site_raw: Variant = sites[step] if step >= 0 and step < sites.size() else {}
	var site_row: Dictionary = site_raw if site_raw is Dictionary else {}
	var kind: String = str(site_row.get("kind", "empty"))
	var entered: bool = type == "enter"
	var scored: Dictionary = _points_for(kind, entered)
	var resolved_type: String = "skip" if type == "pass" else type
	var resolutions: Array = next["resolutions"]
	resolutions.append({
		"step": step,
		"type": resolved_type,
		"site": site,
		"kind": kind,
		"outcome": scored["outcome"],
		"points": scored["points"],
	})
	var inputs: Array = next["inputs"]
	inputs.append({
		"type": resolved_type,
		"step": int(input["step"]),
		"site": site,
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
	# Item drops stay off the resource reward digest so grant tables stay stable.
	var item_drops: Array = _item_drops_for_score(str(next.get("seed", "")), score)
	return {
		"gameId": GAME_ID,
		"seed": next.get("seed", ""),
		"score": score,
		"scoreScale": "points-0-100",
		"rewards": rewards,
		"itemDrops": item_drops,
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


static func current_site(state: Dictionary) -> Dictionary:
	var step: int = int(state.get("step", 0))
	var board_raw: Variant = state.get("board", {})
	var board: Dictionary = board_raw if board_raw is Dictionary else {}
	var sites_raw: Variant = board.get("sites", [])
	var sites: Array = sites_raw if sites_raw is Array else []
	if step < 0 or step >= sites.size():
		return {}
	var site_raw: Variant = sites[step]
	return site_raw if site_raw is Dictionary else {}


static func _read_sites(options: Dictionary, seed_value: String) -> Dictionary:
	if not options.has("sites"):
		return {"sites": _sites_from_seed(seed_value), "boardSource": "seed"}
	var rows: Array = options["sites"]
	var sites: Array = []
	for i in range(rows.size()):
		var row: Dictionary = rows[i]
		sites.append({
			"site": i,
			"kind": str(row.get("kind", "empty")),
		})
	return {"sites": sites, "boardSource": "override"}


static func _sites_from_seed(seed_value: String) -> Array:
	var next := Last100MinigameShared.rng_for("ruin", seed_value)
	var sites: Array = []
	for site in range(SITE_COUNT):
		sites.append({
			"site": site,
			"kind": KINDS[next.call() % KINDS.size()],
		})
	return sites


static func _points_for(kind: String, entered: bool) -> Dictionary:
	if not entered:
		return {"points": 0, "outcome": "skip"}
	if kind == "hazard":
		return {"points": -15, "outcome": "hazard"}
	if kind == "empty":
		return {"points": 0, "outcome": "empty"}
	if kind == "metal":
		return {"points": 20, "outcome": "metal"}
	if kind == "wood":
		return {"points": 15, "outcome": "wood"}
	if kind == "medicine":
		return {"points": 15, "outcome": "medicine"}
	return {"points": 25, "outcome": "construction-material"}


static func _resources_for_score(score: int) -> Array:
	for row in GRANT_TABLE:
		if score >= int(row["minScore"]) and score <= int(row["maxScore"]):
			return (row["resources"] as Array).duplicate(true)
	return []


static func _item_drops_for_score(seed_value: String, score: int) -> Array:
	## Presentation stubs mirroring minigames/ruinCrawl.js itemDrops shape.
	## Not part of resultDigest. Host/run_state applies inventory later.
	if score < 20:
		return []
	var pool := [
		{
			"itemId": "item.tool.crowbar",
			"conditionId": "good",
			"name": "Crowbar",
			"sprite": {"base": "tools/crowbar.png"},
			"tradeValue": 14,
		},
		{
			"itemId": "item.materials.scrap-bundle",
			"conditionId": "good",
			"name": "Scrap bundle",
			"sprite": {"base": "materials/scrap_bundle.png"},
			"tradeValue": 10,
		},
		{
			"itemId": "item.gear.filter-mask",
			"conditionId": "poor",
			"name": "Filter mask",
			"sprite": {"base": "gear/filter_mask.png"},
			"tradeValue": 8,
		},
		{
			"itemId": "item.electronics.relay-board",
			"conditionId": "good",
			"name": "Relay board",
			"sprite": {"base": "electronics/relay_board.png"},
			"tradeValue": 22,
		},
		{
			"itemId": "item.weapon.pipe-spear",
			"conditionId": "good",
			"name": "Pipe spear",
			"sprite": {"base": "weapons/pipe_spear.png"},
			"tradeValue": 18,
		},
		{
			"itemId": "item.tool.fire-extinguisher",
			"conditionId": "good",
			"name": "Fire extinguisher",
			"category": "tools",
			"sprite": {"base": "tools/ratchet_set.png"},
			"tradeValue": 18,
			"tags": ["fire-safety"],
		},
	]
	var lucky: bool = score >= 80
	var count: int = 2 if lucky else 1
	var drops: Array = []
	var hash_base: int = Last100MinigameShared.hash_seed("%s:item-cat" % seed_value)
	for i in range(count):
		var idx: int = abs(hash_base + i * 17) % pool.size()
		var row: Dictionary = (pool[idx] as Dictionary).duplicate(true)
		if lucky:
			row["conditionId"] = "top"
			row["tradeValue"] = int(row.get("tradeValue", 1)) + 6
		row["instanceId"] = "%s:item:%s" % [seed_value, str(i)]
		drops.append(row)
	return drops
