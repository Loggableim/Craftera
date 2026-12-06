extends SceneTree
## Run headless with an isolated user profile and no live sidecar.

const SCAVENGE := preload("res://scenes/scavenge_sweep.tscn")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		push_error("Use an empty, isolated Godot user profile for this test.")
		quit(2)
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.ensure_survival_chips()
	var initial_food := Last100RunState.material_amount("food")
	var initial_scrap := Last100RunState.material_amount("spare-parts")
	# The same-frame duplicate input must not consume two charges or two steps.
	var risk_scene := SCAVENGE.instantiate()
	risk_scene._offline_copy = true
	root.add_child(risk_scene)
	risk_scene._risk_button.pressed.emit()
	risk_scene._risk_button.pressed.emit()
	if int(risk_scene._state.step) != 1 or int(risk_scene._state.toolsRemaining) != 1:
		push_error("A duplicate risk tap must consume only one charge and step.")
		quit(1)
		return
	await process_frame
	risk_scene._risk_button.pressed.emit()
	if int(risk_scene._state.step) != 2 or int(risk_scene._state.toolsRemaining) != 0 or not risk_scene._risk_button.disabled:
		push_error("A later risk tap must consume the second charge and lock risk.")
		quit(1)
		return
	Last100RunState.cancel_scavenge_run(risk_scene._run_id)
	risk_scene.queue_free()
	await process_frame
	# Exercise hazardous and empty-lane choices without finishing or granting loot.
	var practice := SCAVENGE.instantiate()
	practice._offline_copy = true
	root.add_child(practice)
	# Seed 11's fourth search is a hazard; get there through real persisted inputs.
	for i in range(3):
		practice.pass_button.pressed.emit()
		await process_frame
	if not practice.status_label.text.contains("debris"):
		push_error("The hazard must be visible.")
		quit(1)
		return
	practice.lane0_button.pressed.emit()
	if not practice.status_label.text.contains("−5") or practice._state.resolutions[3].outcome != "hazard":
		push_error("A hazardous search must show its actual consequence.")
		quit(1)
		return
	await process_frame
	practice.lane0_button.pressed.emit()
	if not practice.status_label.text.contains("No find") or practice._state.resolutions[4].outcome != "miss":
		push_error("An empty lane must show a miss.")
		quit(1)
		return
	await process_frame
	practice.pass_button.pressed.emit()
	if not practice.status_label.text.contains("No find") or practice._state.resolutions[5].outcome != "miss":
		push_error("Passing must show its actual consequence.")
		quit(1)
		return
	Last100RunState.cancel_scavenge_run(practice._run_id)
	practice.queue_free()
	await process_frame
	var first_digest := ""
	for round_index in range(2):
		var scene := SCAVENGE.instantiate()
		scene._offline_copy = true
		root.add_child(scene)
		if not scene.status_label.text.contains("TRAINING"):
			push_error("First search must teach the choice.")
			quit(1)
			return
		var state: Dictionary = scene.get("_state")
		var last_button: Button
		for spawn: Dictionary in state["board"]["spawns"]:
			var button_path := "Margin/Column/ActionRow/PassButton"
			if spawn["kind"] != "hazard":
				button_path = "Margin/Column/ActionRow/Lane%dButton" % int(spawn["lane"])
			last_button = scene.get_node(button_path) as Button
			last_button.pressed.emit()
			await process_frame
			if int(scene._state["step"]) == 1 and (scene.status_label.text.contains("TRAINING") or scene.lane0_button.text.contains("★") or scene.lane1_button.text.contains("★") or scene.lane2_button.text.contains("★")):
				push_error("Later searches must leave the choice to the player.")
				quit(1)
				return
		var result: Dictionary = scene.get("_last_result")
		if scene.reward_label.text.contains("appliedToKernel") or not scene.reward_label.text.contains("food"):
			push_error("Offline haul must describe actual rewards without internal terms.")
			quit(1)
			return
		var digest := str(result.get("resultDigest", ""))
		# A second delivery of the final button signal still belongs to this play.
		last_button.pressed.emit()
		scene.queue_free()
		await process_frame
		if round_index == 0:
			first_digest = digest
		var food := Last100RunState.material_amount("food")
		var scrap := Last100RunState.material_amount("spare-parts")
		var expected := 2 * (round_index + 1)
		var gained := Last100RunState.consume_last_mats_gained()
		print("Attempt %d: food +%d, spare parts +%d, return feedback %s" % [
			round_index + 1, food - initial_food, scrap - initial_scrap, gained,
		])
		if digest.is_empty() or digest != first_digest or food - initial_food != expected \
				or scrap - initial_scrap != expected or gained != {"food": 2, "spare-parts": 2}:
			push_error("Each identical play must award the displayed loot exactly once.")
			quit(1)
			return
	# Block the temporary save file for an actual UI commit failure, then retry.
	var failed_scene := SCAVENGE.instantiate()
	failed_scene._offline_copy = true
	root.add_child(failed_scene)
	var pending_id: String = failed_scene._run_id
	var temp_path := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	var board: Array = failed_scene._state["board"]["spawns"]
	for spawn: Dictionary in board:
		if int(spawn["step"]) == 7 and DirAccess.make_dir_absolute(temp_path) != OK:
			push_error("Could not create save-failure fixture.")
			quit(1)
			return
		if spawn["kind"] == "hazard":
			failed_scene.pass_button.pressed.emit()
		else:
			failed_scene.call("_submit_sweep", int(spawn["lane"]))
		await process_frame
	if not failed_scene._retry_save_button.visible or not failed_scene.status_label.text.contains("Could not save") or int(failed_scene._state.step) != 7 or Last100RunState.get_scavenge_receipt(pending_id).get("inputs", []).size() != 7 or Last100RunState.material_amount("food") != initial_food + 4 or Last100RunState.get_scavenge_receipt(pending_id).get("status") != "open":
		push_error("A failed save must not award supplies or report success.")
		quit(1)
		return
	if DirAccess.remove_absolute(temp_path) != OK:
		push_error("Could not clear save-failure fixture.")
		quit(1)
		return
	failed_scene._retry_save_button.pressed.emit()
	if failed_scene._retry_save_button.visible or Last100RunState.material_amount("food") != initial_food + 6 or Last100RunState.get_scavenge_receipt(pending_id).get("status") != "local_applied":
		push_error("Retry must commit the same run once after storage recovers.")
		quit(1)
		return
	var receipt: Dictionary = Last100RunState.get_scavenge_receipt(pending_id)
	failed_scene._export_offline_receipt(receipt)
	failed_scene._export_offline_receipt(receipt)
	var replay_log: Variant = JSON.parse_string(FileAccess.get_file_as_string("user://scavenge_input_log.json"))
	if not replay_log is Dictionary or replay_log.get("runId") != pending_id or int(replay_log.get("rulesVersion", 0)) != 2 or Last100RunState.material_amount("food") != initial_food + 6:
		push_error("Export must derive from the receipt without paying again.")
		quit(1)
		return
	failed_scene.queue_free()
	await process_frame
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.material_amount("food") != initial_food + 6 \
			or Last100RunState.material_amount("spare-parts") != initial_scrap + 6:
		push_error("Reload must preserve all committed runs' rewards.")
		quit(1)
		return
	print("PASS: repeated runs, failed save/retry, receipt export and reload.")
	quit(0)
