extends SceneTree

var stop := false
var directory := OS.get_environment("LAST100_SIM10_CAPTURE")
var last_command: Dictionary = {}
var checkpoint_hash := ""

func _initialize() -> void:
	call_deferred("_probe")

func _require(condition: bool, message: String) -> bool:
	if not condition and not stop:
		stop = true
		printerr("FAIL: ", message)
		quit(1)
	return condition

func _wait(condition: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not condition.call() and Time.get_ticks_msec() < deadline:
		await create_timer(0.10).timeout
	return condition.call()

func _limit_window() -> void:
	root.mode = Window.MODE_WINDOWED
	root.size = Vector2i(1280, 720)

func _capture(name: String) -> void:
	if not (name.ends_with("-confirmed") or name.ends_with("-replay")):
		return
	await process_frame
	await RenderingServer.frame_post_draw
	var filename := directory.path_join(name + ".png")
	if _require(root.get_texture().get_image().save_png(filename) == OK, "Could not write " + filename):
		print("QA CAPTURE ", filename)

static func _confirmed_defense(snapshot: Dictionary, wave_id: String, phase: String) -> bool:
	var command: Variant = snapshot.get("command")
	var defense: Variant = snapshot.get("defense")
	if phase != "confirmed" or wave_id.is_empty() or not command is Dictionary or command.get("type") != "finish-defense" or command.get("ok") != true or not defense is Dictionary:
		return false
	var result: Variant = defense.get("lastResult")
	var hash: Variant = snapshot.get("stateHash")
	return result is Dictionary and str(result.get("waveId", "")) == wave_id and str(result.get("reason", "")) != "unanswered" and hash is String and hash.length() == 64 and (snapshot.get("tick") is int or snapshot.get("tick") is float)

func _button(scene: Node, name: String) -> Button:
	return scene.find_child(name, true, false) as Button

func _press(button: Button, name: String) -> bool:
	if not _require(button != null and button.is_visible_in_tree() and not button.disabled, "Unavailable button " + name):
		return false
	var node := button.get_parent()
	while node != null:
		if node is ScrollContainer:
			node.ensure_control_visible(button)
			break
		node = node.get_parent()
	button.pressed.emit()
	return true

func _connect_client(client: Last100HostSidecarClient) -> void:
	client._http.timeout = 20.0
	client.command_failed.connect(func(message): print("QA HTTP error ", message))
	client.snapshot_received.connect(func(snapshot):
		if snapshot.get("command") is Dictionary:
			last_command = snapshot
			print("QA COMMAND ", snapshot["command"]["type"], " ", snapshot.get("stateHash")))

func _connected(client: Last100HostSidecarClient) -> bool:
	return await _wait(func() -> bool:
		if not client.connected and not client._busy:
			client.refresh_snapshot()
		return client.connected)

func _scene(fragment: String) -> bool:
	var reached := await _wait(func() -> bool: return is_instance_valid(current_scene) and current_scene.scene_file_path.contains(fragment))
	if reached:
		_limit_window()
	return _require(reached, "Scene not reached: " + fragment)

func _probe() -> void:
	if not _require(change_scene_to_file("res://scenes/crew_builder.tscn") == OK, "Could not load Crew builder"):
		return
	await scene_changed
	_limit_window()
	var crew := current_scene
	var stub: Node = crew.get_node("CrewAcceptStub")
	var crew_host: Last100HostSidecarClient = stub.get("_sidecar")
	_connect_client(crew_host)
	if not _require(await _connected(crew_host), "Crew screen did not connect"):
		return
	for button: Node in crew.find_children("*", "Button", true, false):
		if button.is_visible_in_tree() and button.text.to_lower().contains("mixed"):
			button.pressed.emit()
			break
	if not _press(_button(crew, "AcceptCrewButton"), "Confirm crew"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "accept-crew"), "Crew confirmation failed"):
		return
	print("QA CREW ", last_command["command"]["detail"])
	await _capture("visible-sim10-crew")
	if not _press(_button(crew, "NextButton"), "Next — Bunker") or not await _scene("bunker_cutaway"):
		return
	var bunker := current_scene
	var navigation := bunker.get_node("FlowChrome/Bar")
	if not _require(navigation.get_child_count() == 2 and _button(navigation, "BackButton") != null and _button(navigation, "NextButton") != null, "Bunker navigation should offer only crew and defense"):
		return
	var bridge := bunker.get_node("HostReportStub")
	var host := bridge.get_node("HostSidecarClient") as Last100HostSidecarClient
	_connect_client(host)
	if not _require(await _connected(host), "Bunker did not connect"):
		return
	var name_field := bridge.get_node("CheckpointRow/CheckpointName") as LineEdit
	name_field.text = "sim10-visible"
	name_field.text_changed.emit(name_field.text)
	if not _press(_button(bridge, "SaveCheckpoint"), "Save checkpoint"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "save-checkpoint"), "Saved checkpoint not confirmed"):
		return
	checkpoint_hash = last_command.stateHash
	var first := await _assign(bridge)
	if first.is_empty():
		return
	if not _press(_button(bridge, "RestoreCheckpoint"), "Restore checkpoint"):
		return
	var confirm: ConfirmationDialog = bridge.get_node("ConfirmRestore")
	if not _press(confirm.get_ok_button(), "Restore confirmation"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "restore-checkpoint"), "Restore not confirmed"):
		return
	if not _require(last_command.stateHash == checkpoint_hash, "Restore hash did not match named checkpoint"):
		return
	var replay := await _assign(bridge)
	if not _require(not replay.is_empty() and replay == first, "A repeated visible assignment returned a different hash"):
		return
	print("QA REPLAY ", checkpoint_hash, " -> ", first)
	await _capture("visible-sim10-work-replay")
	for expedition in range(8):
		if not await _crawl(expedition == 0):
			return
	var before_build := last_command
	if not _press(_button(current_scene, "ExpandButton"), "Expand") or not await _scene("expand_bay"):
		return
	var expansion: Variant = current_scene
	var build_host := expansion.get_node("ExpandSidecarClient") as Last100HostSidecarClient
	_connect_client(build_host)
	if not _require(await _connected(build_host), "Expand screen disconnected"):
		return
	var classroom: Button
	for row: Node in expansion.room_column.get_children():
		if row is Button and row.text.contains("Classroom"):
			classroom = row
			break
	if not _press(classroom, "Choose Classroom") or not _press(_button(expansion, "ConfirmBuild"), "Confirm classroom build"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "expand-spend"), "Classroom build not confirmed"):
		return
	if not _require(last_command.builtRoomIds.has("room.classroom") and int(last_command.materials.get("wood", 0)) == int(before_build.materials.get("wood", 0)) - 8, "Classroom debit or build projection incorrect"):
		return
	await _capture("visible-sim10-classroom")
	if not _press(_button(expansion, "ContinueButton"), "Continue after classroom") or not await _scene("bunker_cutaway"):
		return
	bridge = current_scene.get_node("HostReportStub")
	host = bridge.get_node("HostSidecarClient") as Last100HostSidecarClient
	_connect_client(host)
	if not _require(await _connected(host), "Bunker after construction did not connect"):
		return
	var lesson_mid := bridge.get_node("CheckpointRow/CheckpointName") as LineEdit
	lesson_mid.text = "sim10-before-lesson"
	lesson_mid.text_changed.emit(lesson_mid.text)
	if not _press(_button(bridge, "SaveCheckpoint"), "Save before lesson"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("feedback", "").contains("sim10-before-lesson")), "Lesson checkpoint not persisted"):
		return
	var before_lesson_hash: String = last_command.stateHash
	var first_lesson := await _teach(bridge)
	if first_lesson.is_empty():
		return
	if not _press(_button(bridge, "RestoreCheckpoint"), "Restore before lesson"):
		return
	if not _press((bridge.get_node("ConfirmRestore") as ConfirmationDialog).get_ok_button(), "Confirm lesson restore"):
		return
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "restore-checkpoint") and last_command.stateHash == before_lesson_hash, "Restored lesson hash differs"):
		return
	var second_lesson := await _teach(bridge)
	if not _require(not second_lesson.is_empty() and second_lesson == first_lesson, "Lesson replay hash differs"):
		return
	print("QA LESSON REPLAY ", before_lesson_hash, " -> ", first_lesson)
	for expedition in range(2):
		if not await _scavenge():
			return
	if not await _generator():
		return
	if not await _defense():
		return
	if not await _natural_trade_and_arrival():
		return
	if not stop:
		quit(0)

func _crawl(capture: bool) -> bool:
	if not _press(_button(current_scene, "RuinCrawlButton"), "Ruin Crawl") or not await _scene("ruin_crawl"):
		return false
	var ruin: Variant = current_scene
	var ruin_host := ruin.get_node("RuinSidecarClient") as Last100HostSidecarClient
	_connect_client(ruin_host)
	if not _require(await _connected(ruin_host) and ruin._reward_binding.get("valid") == true, "Ruin host reward snapshot unavailable"):
		return false
	last_command = {}
	for index in range(6):
		var action: Button = ruin.skip_button if index == 3 else ruin.enter_button
		if not _press(action, "Ruin action " + str(index + 1)):
			return false
		await process_frame
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "minigame-reward"), "Ruin payout not confirmed by host"):
		return false
	if capture:
		print("QA RUIN PAYOUT ", last_command.command.detail)
		await _capture("visible-sim10-ruin-payout")
	return _press(ruin.close_button, "Return from Ruin") and await _scene("bunker_cutaway")

func _teach(bridge: Node) -> String:
	if not _press(_button(bridge, "WorkButton"), "Work"):
		return ""
	var work := bridge.get_node("WorkDialog") as ConfirmationDialog
	if not _press(work.find_child("TeachElectrical", true, false) as Button, "Teach Electrical"):
		return ""
	var dialog := bridge.get_node("TrainingDialog") as ConfirmationDialog
	if not _require(await _wait(func() -> bool: return dialog.visible and not dialog.get_ok_button().disabled), "Lesson dialog did not become ready"):
		return ""
	if not _press(dialog.get_ok_button(), "Run lesson"):
		return ""
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "teach-skill"), "Lesson was not confirmed"):
		return ""
	if not _require(last_command.get("lastLesson", {}).get("toBand") == "competent", "Learner band did not improve"):
		return ""
	await _capture("visible-sim10-lesson")
	var result: String = last_command.stateHash
	# Release the exclusive window before the automated Restore button signal.
	dialog.hide()
	await process_frame
	return result

func _assign(bridge: Node) -> String:
	if not _press(_button(bridge, "WorkButton"), "Assign work"):
		return ""
	var work := bridge.get_node("WorkDialog") as ConfirmationDialog
	var resident := work.get_node("Fields/Resident") as OptionButton
	var job := work.get_node("Fields/Job") as OptionButton
	var candidate := _index(resident, "e5")
	var choice := _index(job, "job.circulate-air")
	if not _require(candidate >= 0 and choice >= 0, "Work did not show an eligible resident/job"):
		return ""
	resident.select(candidate)
	resident.item_selected.emit(candidate)
	job.select(choice)
	job.item_selected.emit(choice)
	if not _press(work.get_ok_button(), "Confirm job"):
		return ""
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "assign-job"), "Work assignment not confirmed"):
		return ""
	if not _require(last_command.command.detail.get("jobId") == "job.circulate-air", "Work confirmation did not match selected job"):
		return ""
	var result: String = last_command.stateHash
	work.hide()
	await process_frame
	return result

func _index(options: OptionButton, id: String) -> int:
	for i in range(options.item_count):
		if options.get_item_metadata(i) == id:
			return i
	return -1

func _scavenge() -> bool:
	if not _press(_button(current_scene, "ScavengeButton"), "Scavenge") or not await _scene("scavenge_sweep"):
		return false
	var sweep: Variant = current_scene
	var sweep_host := sweep.get_node("ScavengeSidecarClient") as Last100HostSidecarClient
	_connect_client(sweep_host)
	if not _require(await _connected(sweep_host) and sweep._reward_binding.get("valid") == true, "Scavenge host reward snapshot unavailable"):
		return false
	last_command = {}
	while not sweep._finished:
		var spawn: Dictionary = Last100ScavengeSweepRules.current_spawn(sweep._state)
		var action: Button = sweep.pass_button if spawn.get("kind") == "hazard" else [sweep.lane0_button, sweep.lane1_button, sweep.lane2_button][int(spawn.get("lane", 0))]
		if not _press(action, "Sweep lane"):
			return false
		await process_frame
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "minigame-reward"), "Scavenge payout not confirmed"):
		return false
	print("QA SPARE PARTS ", last_command.materials.get("spare-parts", 0))
	return _press(sweep.close_button, "Return from Scavenge") and await _scene("bunker_cutaway")

func _generator() -> bool:
	var bridge := current_scene.get_node("HostReportStub")
	var host := bridge.get_node("HostSidecarClient") as Last100HostSidecarClient
	_connect_client(host)
	if not _require(await _connected(host), "Bunker did not connect for generator"):
		return false
	if not _press(_button(bridge, "WorkButton"), "Work"):
		return false
	var work := bridge.get_node("WorkDialog") as ConfirmationDialog
	if not _press(work.find_child("GeneratorButton", true, false) as Button, "Generator"):
		return false
	var generator: Variant = bridge.get_node("GeneratorDialog")
	_connect_client(generator._client)
	if not _require(await _wait(func() -> bool: return generator.visible and not generator.run_button.disabled), "Generator cycle unavailable"):
		return false
	var condition := int(generator._generator.get("condition", 0))
	for cycle in range(condition):
		last_command = {}
		if not _press(generator.run_button, "Run generator"):
			return false
		if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "run-generator"), "Run not confirmed"):
			return false
	if not _require(last_command.generator.get("status") == "down" and not generator.repair_button.disabled, "Worn generator did not allow funded repair"):
		return false
	await _capture("visible-sim10-generator-down")
	if not _press(generator.repair_button, "Repair generator"):
		return false
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "repair-generator" and last_command.generator.get("status") == "up"), "Repair not confirmed"):
		return false
	await _capture("visible-sim10-generator-repaired")
	generator.get_ok_button().pressed.emit()
	return true

func _defense() -> bool:
	var attack := _button(current_scene, "AttackButton")
	if attack == null:
		for node: Node in current_scene.find_children("*", "Button", true, false):
			if node.text == "Attack" and node.is_visible_in_tree():
				attack = node
				break
	if not _press(attack, "Attack") or not await _scene("attack_interstitial"):
		return false
	if not _press(_button(current_scene, "RaidHoldButton"), "Hold the ridge") or not await _scene("raid_hold"):
		return false
	var raid: Variant = current_scene
	_connect_client(raid.get_node("RaidSidecarClient") as Last100HostSidecarClient)
	if not _require(await _wait(func() -> bool: return raid._desktop_phase == "playing"), "Defense did not start through Hold the ridge"):
		return false
	last_command = {}
	for index in range(5):
		var pressure: int = Last100RaidHoldRules.current_wave(raid._state).get("pressure", 1)
		var action: Button = [raid.hold_button, raid.reinforce_button, raid.turret_button][pressure - 1]
		if index == 0:
			action = raid.turret_button if pressure == 1 else raid.hold_button
		if not _press(action, "Defense wave " + str(index + 1)):
			return false
		await process_frame
	if not _require(await _wait(func() -> bool: return _confirmed_defense(last_command, str(raid._desktop_wave_id), str(raid._desktop_phase))), "Defense outcome not confirmed"):
		return false
	var confirmed := last_command.duplicate(true)
	var wave_id := str(raid._desktop_wave_id)
	print("QA DEFENSE ", confirmed.get("defense", {}))
	await _capture("visible-sim10-defense-confirmed")
	if stop:
		return false
	var marker := FileAccess.open(directory.path_join("defense-pending.json"), FileAccess.WRITE)
	if not _require(marker != null, "Cannot write defense evidence marker"):
		return false
	marker.store_string(JSON.stringify({"confirmed": true, "waveId": wave_id, "tick": confirmed.tick, "stateHash": confirmed.stateHash, "screenshot": "visible-sim10-defense-confirmed.png"}))
	marker.close()
	return true

func _respond_to(event_id: String, choice_id: String, shot: String) -> bool:
	if not _press(_button(current_scene, "IncidentButton"), "Incident") or not await _scene("event_decision"):
		return false
	var event: Variant = current_scene
	var client: Last100HostSidecarClient = event.get("_sidecar")
	if not _require(client != null, "Incident client unavailable"):
		return false
	_connect_client(client)
	if not _require(await _wait(func() -> bool: return event._loaded_from_sidecar and event._event.get("eventId") == event_id), "Expected natural event " + event_id):
		return false
	var choice: Button
	for option: Node in event.choice_column.get_children():
		if option.get_meta("incident_choice_id", "") == choice_id:
			choice = option
			break
	await _capture(shot + "-decision")
	last_command = {}
	if not _press(choice, choice_id):
		return false
	if not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "event-choose"), "Incident decision not confirmed"):
		return false
	if not _require(event.honesty_label.is_visible_in_tree() and event.honesty_label.text == "Bunker decision confirmed" and event.consequence_label.is_visible_in_tree() and not event.consequence_label.text.is_empty(), "Confirmed incident feedback not visible"):
		return false
	print("QA CONFIRMED VIEW ", event.honesty_label.text, " | ", event.consequence_label.text)
	print("QA NATURAL EVENT ", event_id, " ", last_command.command.detail)
	await _capture(shot + "-confirmed")
	return _press(event.continue_button, "Continue to bunker") and await _scene("bunker_cutaway")

func _natural_trade_and_arrival() -> bool:
	var raid: Variant = current_scene
	if not _press(raid.close_button, "Back to bunker") or not await _scene("bunker_cutaway"):
		return false
	var radio := false
	var arrival := false
	var traded := false
	for step in range(160):
		var bridge := current_scene.get_node("HostReportStub")
		var client := bridge.get_node("HostSidecarClient") as Last100HostSidecarClient
		if not client.has_meta("natural_driver"):
			_connect_client(client)
			client.set_meta("natural_driver", true)
		if not _require(await _connected(client), "Bunker lost authority"):
			return false
		var snapshot := client.last_snapshot
		var pending: Variant = snapshot.get("pendingEvent")
		if pending is Dictionary:
			var id := str(pending.get("eventId", ""))
			if id == "event.rival-radio":
				if not await _respond_to(id, "open-trade", "visible-sim10-rival-radio"):
					return false
				radio = true
				continue
			if id == "event.refugee-at-door":
				if not await _respond_to(id, "admit", "visible-sim10-arrival"):
					return false
				var outcome: Dictionary = last_command.command.detail.get("arrival", {})
				if not _require(int(outcome.get("livingAfter", 0)) == int(outcome.get("livingBefore", 0)) + 3, "The three travelers were not actually admitted"):
					return false
				arrival = true
				continue
			return _require(false, "Unexpected naturally drawn incident " + id)
		if not traded and radio and bool(snapshot.get("trade", {}).get("active", false)):
			if not await _buy_from_rival(bridge, snapshot):
				return false
			traded = true
		if radio and arrival and traded:
			print("QA NATURAL PASS tick=", last_command.get("tick"), " hash=", last_command.get("stateHash"))
			return true
		if client.paused:
			last_command = {}
			if not _press(_button(current_scene, "PauseButton"), "Resume") or not _require(await _wait(func() -> bool: return not client.paused), "Resume not confirmed"):
				return false
		var previous_tick := int(client.last_snapshot.get("tick", -1))
		var hud := current_scene.get_node("HUD")
		var advance_button := Last100HudBinder.find_time_button(hud._mounted_shell(), "SpeedButton")
		if not _press(advance_button, "HUD +1 tick") or not _require(await _wait(func() -> bool: return int(client.last_snapshot.get("tick", -1)) == previous_tick + 1), "HUD did not advance exactly one tick"):
			return false
	return _require(false, "Natural route exhausted without both encounters")

func _buy_from_rival(bridge: Node, snapshot: Dictionary) -> bool:
	if not _press(_button(bridge, "WorkButton"), "Work"):
		return false
	var work := bridge.get_node("WorkDialog")
	if not _press(_button(work, "TradeButton"), "Trade"):
		return false
	var dialog: Variant = bridge.get_node("TradeDialog")
	var offers: Node = dialog.get_node("Fields/Scroll/Content/Offers")
	var client: Last100HostSidecarClient = dialog.get("_client")
	_connect_client(client)
	if not _require(await _wait(func() -> bool: return dialog.visible and offers.get_child_count() > 0), "No merchant offers appeared"):
		return false
	await _capture("visible-sim10-trade-offers")
	var buy: Button
	for option: Node in offers.get_children():
		if option is Button and option.text.contains("40 Gold"):
			buy = option
			break
	last_command = {}
	if not _press(buy, "Buy spare parts") or not _require(await _wait(func() -> bool: return last_command.get("command", {}).get("type") == "trade-rival"), "Trade not confirmed"):
		return false
	if not _require(int(last_command.trade.gold) == int(snapshot.trade.gold) - 40 and int(last_command.materials.get("spare-parts", 0)) == int(snapshot.materials.get("spare-parts", 0)) + 4, "Trade amount differs"):
		return false
	var confirmed_gold := int(last_command.trade.gold)
	var hud := current_scene.get_node("HUD")
	var gold_label := Last100HudBinder._chip_label(hud, "Gold")
	if not _require(gold_label != null, "Bunker gold label not found"):
		return false
	if not _require(await _wait(func() -> bool:
		return gold_label.text.is_valid_float() and float(gold_label.text) == confirmed_gold
	), "Bunker HUD did not refresh to the confirmed gold balance"):
		return false
	print("QA NATURAL TRADE ", last_command.command.detail)
	await _capture("visible-sim10-trade-confirmed")
	return _press(dialog.get_ok_button(), "Close trade")

