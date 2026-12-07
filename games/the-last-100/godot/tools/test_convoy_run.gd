extends SceneTree
## Headless verification for Convoy Run rules, JS digest parity, garage unlocks,
## electric power spend, 3D scene flow, and Bunker Action Rail integration.

var _failures: Array[String] = []


func _check(cond: bool, msg: String) -> void:
	if not cond:
		_failures.append(msg)
		printerr("FAIL: ", msg)


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	# 1. Exact JS parity on seed 11, buggy-mk1, 6x safe
	var state: Dictionary = Last100ConvoyRunRules.create_game(11, {"vehicleId": "buggy-mk1"})
	var expected_kinds := ["wreck-pile", "bridge-chasm", "bridge-chasm", "ash-flats", "bridge-chasm", "bridge-chasm"]
	var segs: Array = (state["board"] as Dictionary)["segments"] as Array
	_check(segs.size() == 6, "board must have 6 segments")
	for i in range(6):
		_check(str((segs[i] as Dictionary)["kind"]) == expected_kinds[i], "segment %d kind mismatch" % i)
		state = Last100ConvoyRunRules.apply_input(state, {"type": "choose", "choice": "safe", "step": i})
	var res: Dictionary = Last100ConvoyRunRules.finish(state)
	_check(int(res["score"]) == 86, "expected JS-parity score 86, got %d" % int(res["score"]))
	_check(str(res["transcriptDigest"]) == "fbe8b122", "expected transcriptDigest fbe8b122, got %s" % str(res["transcriptDigest"]))
	_check(str(res["resultDigest"]) == "ffe995bb", "expected resultDigest ffe995bb, got %s" % str(res["resultDigest"]))
	_check(bool((res["summary"] as Dictionary)["cleanFinish"]) == true, "expected cleanFinish true")

	# 2. RunState: electric power spend, Gold purchase, and 3-clean-run Iron Vanguard achievement
	Last100RunState.reset()
	var power_before: int = int(Last100RunState.get_survival_chips()["power"])
	var spend := Last100RunState.convoy_spend_power("buggy-mk1")
	_check(bool(spend.get("ok", false)), "convoy_spend_power should succeed")
	_check(int(Last100RunState.get_survival_chips()["power"]) == power_before - 6, "power should drop by 6")

	var buy := Last100RunState.convoy_purchase_vehicle("ash-runner")
	_check(bool(buy.get("ok", false)), "buying ash-runner with 60 starting gold should succeed")
	_check(Last100RunState.convoy_is_vehicle_unlocked("ash-runner"), "ash-runner should be unlocked")
	_check(int(Last100RunState.get_survival_chips()["gold"]) == 25, "gold should drop from 60 to 25")

	_check(not Last100RunState.convoy_is_vehicle_unlocked("iron-vanguard"), "iron-vanguard starts locked")
	for r_idx in range(3):
		Last100RunState.convoy_record_run("test-clean-%d" % r_idx, res, true)
	_check(Last100RunState.convoy_is_vehicle_unlocked("iron-vanguard"), "iron-vanguard should unlock after 3 clean runs")

	# 3. Scene flow: instantiate convoy_run.tscn, launch, play 6 choices, reach summary
	var scene := load("res://scenes/convoy_run.tscn") as PackedScene
	_check(scene != null, "convoy_run.tscn should load")
	if scene != null:
		var inst := scene.instantiate()
		root.add_child(inst)
		await process_frame
		await process_frame
		inst.call("_on_launch_pressed")
		await process_frame
		for step in range(6):
			inst.call("_on_choice_pressed", "safe")
		await process_frame
		_check(int(inst.get("_phase")) == 2, "convoy_run should reach SUMMARY phase after 6 choices")
		inst.queue_free()
		await process_frame

	# 4. Bunker Action Rail includes ConvoyRunButton
	var bunker_scene := load("res://scenes/bunker_cutaway.tscn") as PackedScene
	_check(bunker_scene != null, "bunker_cutaway.tscn should load")
	if bunker_scene != null:
		var bunker := bunker_scene.instantiate()
		root.add_child(bunker)
		await process_frame
		await process_frame
		var convoy_btn := bunker.find_child("ConvoyRunButton", true, false) as Button
		_check(convoy_btn != null and convoy_btn.text == "Convoy Run", "Bunker Action Rail must expose ConvoyRunButton")
		bunker.queue_free()
		await process_frame

	if _failures.is_empty():
		print("PASS: test_convoy_run (JS parity + unlocks + 3D scene + Action Rail)")
		quit(0)
	else:
		printerr("FAILED: %d assertions" % _failures.size())
		quit(1)
