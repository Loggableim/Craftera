extends RefCounted
## Scavenge Sweep v2, offline expedition rules. The v1 rules remain unchanged.
## Two expedition tool charges are independent of bunker inventory.

const V1 := preload("res://scripts/scavenge_sweep_rules.gd")
const RULES_VERSION := 2
const INITIAL_TOOLS := 2


static func create_game(seed_value: Variant, options: Dictionary = {}) -> Dictionary:
	if not options.is_empty():
		push_error("v2 does not accept board overrides")
		return {}
	var state: Dictionary = V1.create_game(seed_value)
	state["rulesVersion"] = RULES_VERSION
	state["toolsRemaining"] = INITIAL_TOOLS
	return state


static func current_spawn(state: Dictionary) -> Dictionary:
	return V1.current_spawn(state)


static func apply_input(state: Dictionary, input: Dictionary) -> Dictionary:
	var unchanged := state.duplicate(true)
	if str(state.get("gameId", "")) != "scavenge-sweep" or typeof(state.get("rulesVersion")) != TYPE_INT or int(state.get("rulesVersion", 0)) != RULES_VERSION or typeof(state.get("toolsRemaining")) != TYPE_INT or int(state.get("toolsRemaining", -1)) < 0 or int(state.get("toolsRemaining", -1)) > INITIAL_TOOLS:
		push_error("Invalid scavenge v2 state")
		return unchanged
	var step: int = int(state.get("step", 0))
	if step >= int(state.get("timeLimit", 8)):
		push_error("scavenge step budget is spent")
		return unchanged
	if not input.has("step") or typeof(input["step"]) != TYPE_INT or int(input["step"]) != step:
		push_error("input.step must be the next scavenge step")
		return unchanged
	var action := str(input.get("type", ""))
	if action not in ["pass", "sweep", "drag", "risk"]:
		push_error("invalid scavenge action")
		return unchanged
	var normalized: Dictionary = {"type": action, "step": step}
	if action != "pass":
		if not input.has("lane") or typeof(input["lane"]) != TYPE_INT or int(input["lane"]) < 0 or int(input["lane"]) >= 3:
			push_error("lane must be 0, 1, or 2")
			return unchanged
		normalized["lane"] = int(input["lane"])
	elif input.has("lane") and input["lane"] != null:
		push_error("pass cannot specify a lane")
		return unchanged
	for key in input:
		if key not in ["type", "step", "lane"]:
			push_error("unsupported scavenge input key")
			return unchanged
	if action == "risk":
		var spawn := current_spawn(state)
		if int(state.get("toolsRemaining", 0)) <= 0 or int(normalized["lane"]) != int(spawn.get("lane", -1)) or str(spawn.get("kind", "")) == "hazard":
			push_error("risk requires a tool and a visible non-hazard find")
			return unchanged
		var safe_input := {"type": "sweep", "step": step, "lane": normalized["lane"]}
		var next: Dictionary = V1.apply_input(state, safe_input)
		var roll: Callable = V1._rng_for("scavenge-risk-v2", "%s:%s" % [str(state.get("seed", "")), str(step)])
		var success: bool = int(roll.call()) % 100 < 50
		var resolutions: Array = next["resolutions"]
		resolutions[resolutions.size() - 1] = {"step": step, "type": "risk", "lane": normalized["lane"], "outcome": "risk-success" if success else "risk-fail", "points": 25 if success else -5}
		var inputs: Array = next["inputs"]
		inputs[inputs.size() - 1] = normalized.duplicate(true)
		var transcript: Array = next["transcript"]
		transcript[transcript.size() - 1] = V1._canonical_input(normalized)
		next["toolsRemaining"] = int(state["toolsRemaining"]) - 1
		return next
	return V1.apply_input(state, normalized)


static func finish(state: Dictionary) -> Dictionary:
	if typeof(state.get("rulesVersion")) != TYPE_INT or int(state.get("rulesVersion", 0)) != RULES_VERSION:
		push_error("Unsupported scavenge rules version")
		return {}
	var result: Dictionary = V1.finish(state)
	var text := "scavenge-sweep|v2|tools:2|%s" % str(state.get("seed", ""))
	for row in state.get("transcript", []):
		text += "|%s" % str(row)
	var transcript_digest: String = V1._to_digest(V1._hash_seed(text))
	result["rulesVersion"] = RULES_VERSION
	result["transcriptDigest"] = transcript_digest
	result["resultDigest"] = V1._result_digest("scavenge-sweep:v2:tools:2", str(state.get("seed", "")), int(result["score"]), result["rewards"], transcript_digest)
	return result
