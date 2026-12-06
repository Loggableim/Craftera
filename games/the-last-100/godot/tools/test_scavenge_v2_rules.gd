extends SceneTree

const V2 := preload("res://scripts/scavenge_sweep_rules_v2.gd")

func _initialize() -> void:
	for seed in ["11", "12"]:
		var state := V2.create_game(seed)
		for step in range(8):
			var spawn: Dictionary = V2.current_spawn(state)
			var input := {"type": "sweep", "step": step, "lane": int(spawn["lane"])}
			if spawn["kind"] == "hazard" or (seed == "11" and step == 5):
				input = {"type": "pass", "step": step}
			elif step == 7:
				input["type"] = "risk"
			state = V2.apply_input(state, input)
		var result := V2.finish(state)
		var expected := 85 if seed == "11" else 65
		if int(result.get("score", -1)) != expected or int(state.get("toolsRemaining", -1)) != 1:
			push_error("Unexpected v2 result for seed %s: %s" % [seed, result])
			quit(1)
			return
		print("seed=%s score=%s transcript=%s result=%s" % [seed, result.score, result.transcriptDigest, result.resultDigest])
	# Rejected commands are intentionally exercised; their Godot error messages are expected.
	var invalid := V2.create_game("11")
	var old: Dictionary = invalid.duplicate(true)
	invalid = V2.apply_input(invalid, {"type": "sweep", "step": 1, "lane": 1})
	if invalid != old:
		_fail("out-of-order step changed state")
		return
	invalid["rulesVersion"] = 1
	old = invalid.duplicate(true)
	invalid = V2.apply_input(invalid, {"type": "sweep", "step": 0, "lane": 1})
	if invalid != old:
		_fail("wrong version changed state")
		return
	invalid = V2.create_game("11")
	for step in range(3):
		var spawn := V2.current_spawn(invalid)
		invalid = V2.apply_input(invalid, {"type": "risk" if step < 2 else "sweep", "step": step, "lane": spawn.lane})
	invalid["toolsRemaining"] = 1
	old = invalid.duplicate(true)
	invalid = V2.apply_input(invalid, {"type": "risk", "step": 3, "lane": 0})
	if invalid != old:
		_fail("risk on hazard changed state")
		return
	invalid = V2.apply_input(invalid, {"type": "pass", "step": 3})
	invalid["toolsRemaining"] = 0
	old = invalid.duplicate(true)
	invalid = V2.apply_input(invalid, {"type": "risk", "step": 4, "lane": 1})
	if invalid != old:
		_fail("risk without charges changed state")
		return
	print("PASS: v2 deterministic risk, version and invalid input rejection")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
