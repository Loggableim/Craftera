extends SceneTree
## Run headless with an isolated user profile.

const RAID := preload("res://scenes/raid_hold.tscn")
const ACTIONS := {"place_turret": "TurretButton", "reinforce": "ReinforceButton", "hold_fire": "HoldFireButton"}
const STRONG_ACTIONS := {1: "hold_fire", 2: "reinforce", 3: "place_turret"}


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if "--breach-flow" in OS.get_cmdline_user_args():
		await _breach_bunker_flow()
		return
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an empty, isolated Godot user profile for this test.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	for held in [true, false]:
		Last100RunState.reset()
		var scene := RAID.instantiate()
		root.add_child(scene)
		var status := scene.find_child("Status", true, false) as Label
		var reward := scene.find_child("Reward", true, false) as Label
		var close := scene.find_child("CloseButton", true, false) as Button
		var meter := scene.find_child("PressureMeter", true, false) as ProgressBar
		if meter == null or meter.visible:
			_fail("Expected a pressure meter that appears in the offline display.")
			return
		scene.call("_enable_offline_display")
		var reference := Last100RaidHoldRules.create_game("11")
		for step in range(Last100RaidHoldRules.TIME_LIMIT):
			var pressure := int(Last100RaidHoldRules.current_wave(reference)["pressure"])
			var strong_action: String = STRONG_ACTIONS[pressure]
			var marked := 0
			for button_name: String in ACTIONS.values():
				var action_button := scene.find_child(button_name, true, false) as Button
				if action_button.text.contains("★"):
					marked += 1
			if not meter.visible or int(meter.value) != pressure or marked != 0:
				_fail("Each wave must show pressure without marking the answer.")
				return
			if scene.find_child("BattleStage", true, false) == null:
				_fail("Offline defense needs a visible battle stage.")
				return
			if step > 0 and not status.text.contains("Last wave"):
				_fail("Later waves should retain the previous wave's points feedback.")
				return
			var action := strong_action if held else ("reinforce" if pressure == 1 else "hold_fire")
			var button := scene.find_child(ACTIONS[action], true, false) as Button
			button.pressed.emit()
			reference = Last100RaidHoldRules.apply_input(reference, {"type": action, "wave": step, "step": step})
		var result: Dictionary = scene.get("_last_result")
		var expected := Last100RaidHoldRules.finish(reference)
		if result.get("resultDigest") != expected["resultDigest"] or (int(result["score"]) >= 50) != held:
			_fail("The offline display should preserve the scored result for the same actions.")
			return
		var victory := scene.find_child("VictoryButton", true, false) as Button
		var game_over := scene.find_child("GameOverButton", true, false) as Button
		if meter.visible or victory.visible or game_over.visible or not close.visible or close.disabled:
			_fail("Raid aftermath should provide one return path for either offline outcome.")
			return
		if not status.text.contains("held" if held else "breached") \
				or not reward.text.contains("Morale") or not reward.text.contains("Bunker scar"):
			_fail("Both offline outcomes should explain the bunker consequences.")
			return
		if not Last100RunState.load_from_disk() or Last100RunState.bunker_scar_level != (1 if held else 3):
			_fail("The raid consequence should survive disk reload.")
			return
		var replay := "user://raid_test_%s.json" % ("held" if held else "breached")
		if DirAccess.copy_absolute("user://raid_hold_input_log.json", replay) != OK:
			_fail("Could not retain the scored input log for JavaScript replay.")
			return
		print("%s: %s · %s" % ["Held" if held else "Breached", status.text, reward.text.replace("\n", " · ")])
		await create_timer(0.65).timeout
		scene.queue_free()
		await process_frame
	print("PASS: offline raid pressure, onboarding, parity, aftermath, and reload.")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)


func _breach_bunker_flow() -> void:
	if not OS.has_feature("android"):
		_fail("Android feature required"); return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(960, 540)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var transition := root.get_node_or_null("Last100Transition")
	if transition: root.remove_child(transition)
	var cold := "--cold" in OS.get_cmdline_user_args()
	if not cold:
		if FileAccess.file_exists(Last100RunState.SAVE_PATH):
			_fail("Use isolated fresh profile"); return
		Last100RunState.reset()
		Last100RunState.set_crew_roster([{"id":"ash","displayName":"Ash"},{"id":"mira","displayName":"Mira"},{"id":"holt","displayName":"Holt"},{"id":"rook","displayName":"Rook"}], false)
		Last100RunState.day = 3
		if not Last100RunState.save():
			_fail("Could not save starting fixture"); return
		var morale_before := Last100RunState.morale
		var scene := RAID.instantiate()
		root.add_child(scene)
		current_scene = scene
		for i in 4: await process_frame
		for step in Last100RaidHoldRules.TIME_LIMIT:
			var pressure := int(Last100RaidHoldRules.current_wave(scene._state)["pressure"])
			var action := "reinforce" if pressure == 1 else "hold_fire"
			(scene.find_child(ACTIONS[action], true, false) as Button).pressed.emit()
			await process_frame
		var result: Dictionary = scene._last_result
		var receipt: Dictionary = Last100RunState.get_raid_receipt(scene._run_id)
		if not scene._finished or int(result.get("score", 100)) >= 50 or scene.status_label.text != "Gate breached" or not scene.reward_label.text.contains("Morale -20") or not scene.reward_label.text.contains("Bunker scar 3/") or receipt.get("status") != "local_applied" or Last100RunState.bunker_scar_level != 3 or not is_equal_approx(Last100RunState.morale, morale_before - 20.0) or not Last100RunState.flags.get("flag.raid-breached", false):
			_fail("Breach result and confirmed gameplay cost must match: %s %s" % [scene.status_label.text,scene.reward_label.text]); return
		print("PASS breach score=",result.score," transcript=",result.transcriptDigest," result=",result.resultDigest," receipt=",scene.reward_label.text.replace("\n"," | "))
		scene.close_button.pressed.emit()
		for i in 6: await process_frame
		if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn" or Last100RunState.bunker_scar_level != 3 or not Last100RunState.flags.get("flag.raid-breached", false):
			_fail("Confirmed breach must return to the real bunker with state intact"); return
		print("PASS actual bunker return after confirmed breach")
	else:
		var menu = load("res://scenes/main_menu.tscn").instantiate()
		root.add_child(menu)
		current_scene = menu
		for i in 4: await process_frame
		var next := menu.find_child("NextButton", true, false) as Button
		if next == null or next.text != "Continue bunker":
			_fail("Cold menu must offer Continue bunker"); return
		next.pressed.emit()
		for i in 8: await process_frame
		if current_scene == null or current_scene.scene_file_path != "res://scenes/bunker_cutaway.tscn" or Last100RunState.bunker_scar_level != 3 or not is_equal_approx(Last100RunState.morale, 30.0) or not Last100RunState.flags.get("flag.raid-breached", false):
			_fail("Cold Continue must restore breached bunker and morale"); return
		var ids := Last100RunState.raid_runs.keys()
		if ids.size() != 1:
			_fail("Expected exactly one raid receipt"); return
		var receipt: Dictionary = Last100RunState.get_raid_receipt(str(ids[0]))
		var before := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
		var morale := Last100RunState.morale
		var materials := Last100RunState.materials.duplicate(true)
		var duplicate := Last100RunState.commit_raid_run(str(ids[0]), receipt.result, receipt.inputs)
		if not duplicate.get("ok", false) or not duplicate.get("duplicate", false) or Last100RunState.morale != morale or Last100RunState.bunker_scar_level != 3 or Last100RunState.materials != materials or FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) != before:
			_fail("Replaying the same persisted receipt must not pay or write twice"); return
		print("PASS Cold Continue retains breach and duplicate receipt does not reapply")
	current_scene.queue_free()
	current_scene = null
	await process_frame
	quit(0)
