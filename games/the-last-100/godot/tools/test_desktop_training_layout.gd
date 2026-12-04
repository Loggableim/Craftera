extends SceneTree

const TRAINING := preload("res://scenes/desktop_training.tscn")

class FixtureClient extends Last100HostSidecarClient:
	var sent: Dictionary = {}

	func _ready() -> void:
		_desktop = true
		connected = true
		last_snapshot = {
			"tick": 40,
			"training": {
				"classroomBuilt": true,
				"skillId": "skill.electrical",
				"ticks": 8,
				"residents": [
					{"id": "e2", "band": "expert", "canTeach": true},
					{"id": "e4", "band": "novice", "canTeach": false},
				],
			},
		}

	func refresh_snapshot() -> void:
		pass

	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent = {"type": type, "payload": payload}


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if OS.get_environment("LAST100_TRAINING_LIVE") == "1":
		await _run_live()
		return
	root.gui_embed_subwindows = true
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_DISABLED
	var client := FixtureClient.new()
	root.add_child(client)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog := TRAINING.instantiate() as ConfirmationDialog
	root.add_child(dialog)
	dialog.call("bind_client", client, work)
	for dimensions in [Vector2i(1100, 600), Vector2i(1440, 810)]:
		root.size = dimensions
		dialog.call("_open")
		await process_frame
		await process_frame
		var bounds := Rect2i(Vector2i.ZERO, dimensions)
		var dialog_bounds := Rect2i(Vector2i.ZERO, dialog.size)
		var footer: Array[Button] = [dialog.get_ok_button(), dialog.get_cancel_button()]
		for button in footer:
			var local_rect := Rect2i(button.get_global_rect())
			var screen_rect := local_rect
			screen_rect.position += dialog.position
			if not dialog.visible or not button.visible or not local_rect.has_area() \
					or not dialog_bounds.encloses(local_rect) or not bounds.encloses(screen_rect):
				push_error("%s outside %s: %s" % [button.text, dimensions, screen_rect])
				quit(1)
				return
		dialog.hide()
	dialog.call("_open")
	await process_frame
	dialog.get_ok_button().pressed.emit()
	if client.sent != {"type": "teach-skill", "payload": {
		"teacherId": "e2", "learnerId": "e4", "skillId": "skill.electrical", "expectedTick": 40,
	}}:
		push_error("Teach did not submit the real command payload.")
		quit(1)
		return
	var response := client.last_snapshot.duplicate(true)
	response["tick"] = 48
	response["training"]["residents"][1]["band"] = "competent"
	response["command"] = {"type":"teach-skill", "ok":true, "detail":{"teacherId":"e2", "learnerId":"e4", "skillId":"skill.electrical", "fromBand":"novice", "toBand":"competent", "ticks":8, "appliedToKernel":true}}
	response["lastLesson"] = {"teacherId":"e2", "learnerId":"e4", "skillId":"skill.electrical", "fromBand":"novice", "toBand":"competent", "ticks":8}
	client.snapshot_received.emit(response)
	if not (dialog.get_node("Fields/Status") as Label).text.contains("Competent · 8 hours") or not (dialog.get_node("Fields/Status") as Label).text.contains("Next lesson: 8 hours"):
		push_error("Confirmed lesson feedback was not shown.")
		quit(1)
		return
	var restored := client.last_snapshot.duplicate(true)
	restored["command"] = {"type":"restore-checkpoint", "ok":true}
	client.snapshot_received.emit(restored)
	var after_restore := (dialog.get_node("Fields/Status") as Label).text
	if after_restore.contains("reached Competent") or not after_restore.contains("8 hours"):
		push_error("Restore must clear the old lesson result and show the next lesson cost: " + after_restore)
		quit(1)
		return
	dialog.get_ok_button().pressed.emit()
	var no_op := response.duplicate(true)
	no_op["command"]["detail"]["appliedToKernel"] = false
	client.snapshot_received.emit(no_op)
	var unconfirmed := (dialog.get_node("Fields/Status") as Label).text
	if not unconfirmed.to_lower().contains("unconfirmed") or unconfirmed.contains("reached Competent"):
		push_error("A non-applied lesson must not replay an old success: " + unconfirmed)
		quit(1)
		return
	client.snapshot_received.emit(restored)
	dialog.get_ok_button().pressed.emit()
	client.command_failed.emit("[stale-tick] Refresh the bunker.")
	if not dialog.get_ok_button().disabled:
		push_error("A stale lesson must wait for a fresh host snapshot.")
		quit(1)
		return
	client.snapshot_received.emit(restored)
	if dialog.get_ok_button().disabled:
		push_error("Fresh host state must re-enable a valid lesson.")
		quit(1)
		return
	dialog.get_ok_button().pressed.emit()
	var long_error := "The bunker rejected this lesson. ".repeat(20)
	client.command_failed.emit(long_error)
	await process_frame
	var status := dialog.get_node("Fields/Status") as Label
	if status.tooltip_text != long_error or not status.text.contains("Next lesson: 8 hours") or dialog.size.y > 320:
		push_error("Long feedback must stay readable without expanding the dialog.")
		quit(1)
		return
	var missing_cost := restored.duplicate(true)
	missing_cost["training"].erase("ticks")
	client.snapshot_received.emit(missing_cost)
	if not (work.get_node("Fields/TeachElectrical") as Button).disabled or not dialog.call("_next_lesson_cost").contains("unavailable"):
		push_error("Missing host lesson cost must not appear as zero or enable teaching.")
		quit(1)
		return
	var no_expert := restored.duplicate(true)
	no_expert["training"]["residents"][0]["canTeach"] = false
	client.snapshot_received.emit(no_expert)
	if not (work.get_node("Fields/TeachElectrical") as Button).disabled:
		push_error("Lesson must be unavailable without a qualified teacher.")
		quit(1)
		return
	dialog.hide()
	# Multiple pairs and a different bunker reusing the same resident IDs.
	var multi_client := FixtureClient.new()
	root.add_child(multi_client)
	var first: Dictionary = multi_client.last_snapshot.duplicate(true)
	first["bunkerId"] = "bunker-a"
	first.training.residents.append({"id":"e3", "band":"expert", "canTeach":true})
	first.training.residents.append({"id":"e5", "band":"novice", "canTeach":false})
	multi_client.last_snapshot = first
	var multi = TRAINING.instantiate()
	root.add_child(multi)
	var multi_work := ConfirmationDialog.new()
	var multi_fields := VBoxContainer.new()
	multi_fields.name = "Fields"
	multi_work.add_child(multi_fields)
	root.add_child(multi_work)
	multi.bind_client(multi_client, multi_work)
	multi._open()
	await process_frame
	var teachers: OptionButton = multi.get_node("Fields/Teacher")
	var learners: OptionButton = multi.get_node("Fields/Learner")
	if teachers.item_count != 2 or learners.item_count != 2:
		push_error("Both qualified teachers and learners must be selectable.")
		quit(1)
		return
	teachers.select(1)
	learners.select(1)
	multi.get_ok_button().pressed.emit()
	if multi_client.sent.get("payload", {}).get("teacherId") != "e3" or multi_client.sent.get("payload", {}).get("learnerId") != "e5" or multi_client.sent.get("payload", {}).get("expectedBunkerId") != "bunker-a":
		push_error("The selected teacher and learner must be sent to the host.")
		quit(1)
		return
	var other := first.duplicate(true)
	other["bunkerId"] = "bunker-b"
	multi_client.snapshot_received.emit(other)
	if not multi.get_ok_button().disabled or not (multi.get_node("Fields/Status") as Label).text.to_lower().contains("bunker changed") or not (multi.get_node("Fields/Status") as Label).text.to_lower().contains("unconfirmed"):
		push_error("A changed bunker must disable the open lesson and mark an in-flight request unconfirmed.")
		quit(1)
		return
	multi_client.last_snapshot = other
	multi_client.snapshot_received.emit(other)
	if not (multi.get_node("Fields/Status") as Label).text.to_lower().contains("unconfirmed"):
		push_error("Later snapshots must not hide the unconfirmed request.")
		quit(1)
		return
	multi.hide()
	multi._open()
	await process_frame
	if multi.get_ok_button().disabled or (multi.get_node("Fields/Status") as Label).text.to_lower().contains("bunker changed"):
		push_error("Closing and reopening must allow the new bunker's eligible pairs.")
		quit(1)
		return
	# Restore can retain bunker ID and tick while invalidating a pending lesson.
	multi.hide()
	var epoch_a := first.duplicate(true)
	epoch_a.sessionEpoch = "epoch-a"
	multi_client.last_snapshot = epoch_a
	multi._open()
	await process_frame
	multi.get_ok_button().pressed.emit()
	if multi_client.sent.get("payload", {}).get("expectedSessionEpoch") != "epoch-a":
		push_error("Lesson must use the epoch of the displayed snapshot.")
		quit(1)
		return
	var epoch_b := epoch_a.duplicate(true)
	epoch_b.sessionEpoch = "epoch-b"
	multi_client.last_snapshot = epoch_b
	multi_client.snapshot_received.emit(epoch_b)
	var late := response.duplicate(true)
	late.bunkerId = "bunker-a"
	late.sessionEpoch = "epoch-a"
	multi_client.snapshot_received.emit(late)
	var epoch_status := multi.get_node("Fields/Status") as Label
	if not multi.get_ok_button().disabled or not epoch_status.text.to_lower().contains("unconfirmed") or epoch_status.text.contains("reached Competent"):
		push_error("Same-bunker restore must lock the old pending lesson and ignore late success: " + epoch_status.text)
		quit(1)
		return
	multi.hide()
	multi_client.last_snapshot = epoch_b
	multi._open()
	await process_frame
	multi.get_ok_button().pressed.emit()
	if multi_client.sent.get("payload", {}).get("expectedSessionEpoch") != "epoch-b":
		push_error("A deliberately reopened lesson must use the current epoch.")
		quit(1)
		return
	multi_client.command_failed.emit("[session-epoch-mismatch] Session changed")
	if not multi.get_ok_button().disabled or not epoch_status.text.to_lower().contains("unconfirmed"):
		push_error("A host epoch mismatch must lock the stale lesson as unconfirmed: " + epoch_status.text)
		quit(1)
		return
	multi.hide()
	var legacy_epoch := epoch_b.duplicate(true)
	legacy_epoch.erase("sessionEpoch")
	multi_client.last_snapshot = legacy_epoch
	multi._open()
	await process_frame
	multi.get_ok_button().pressed.emit()
	if multi_client.sent.get("payload", {}).has("expectedSessionEpoch"):
		push_error("Legacy lesson requests must omit the absent epoch.")
		quit(1)
		return
	print("PASS: teaching epoch pending, same-bunker restore, late reply, reopen, rejection and legacy.")
	print("PASS: fixed Teach and Close footer at 1100 × 600 and 1440 × 810, with lesson payload and feedback.")
	quit()


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _run_live() -> void:
	root.gui_embed_subwindows = true
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var bridge = bunker.get_node("HostReportStub")
	var client: Last100HostSidecarClient = bridge.get_node("HostSidecarClient")
	var deadline := Time.get_ticks_msec() + 30000
	while not client.connected and Time.get_ticks_msec() < deadline:
		if not client._busy and client._queue.is_empty():
			client.refresh_snapshot()
		await create_timer(0.5).timeout
	if not await _until(func(): return client.connected and client.last_snapshot.get("training", {}).get("classroomBuilt") == true and not client._busy):
		push_error("Prepared live classroom host unavailable.")
		quit(1)
		return
	var checkpoint_name := "lesson-" + str(int(Time.get_unix_time_from_system()))
	client.post_command("save-checkpoint", {"name":checkpoint_name})
	if not await _until(func(): return client.last_snapshot.get("command", {}).get("type") == "save-checkpoint" and not client._busy):
		push_error("Lesson checkpoint was not saved.")
		quit(1)
		return
	var before: Dictionary = client.last_snapshot
	var work: ConfirmationDialog = bridge.get_node("WorkDialog")
	var dialog: ConfirmationDialog = bridge.get_node("TrainingDialog")
	(bridge.get_node("WorkButton") as Button).pressed.emit()
	var button := work.get_node("Fields/TeachElectrical") as Button
	if button.disabled:
		push_error("Teach action must be available in Work.")
		quit(1)
		return
	button.pressed.emit()
	await process_frame
	var status := dialog.get_node("Fields/Status") as Label
	var learner := dialog.get_node("Fields/Learner") as OptionButton
	var learner_id := str(learner.get_item_metadata(learner.selected))
	if not status.text.contains("8 hours"):
		push_error("Lesson cost not visible before submission.")
		quit(1)
		return
	dialog.get_ok_button().pressed.emit()
	if not await _until(func(): return not dialog._pending and client.last_snapshot.get("command", {}).get("type") == "teach-skill"):
		push_error("Live lesson did not finish.")
		quit(1)
		return
	var taught: Dictionary = client.last_snapshot
	if taught.lastLesson.learnerId != learner_id or taught.tick != before.tick + 8 or not status.text.contains("reached") or not status.text.contains("Next lesson: 8 hours"):
		push_error("Live confirmation or next lesson cost incorrect: " + status.text)
		quit(1)
		return
	if not await _until(func(): return not client._busy and client._queue.is_empty()):
		push_error("Client did not become idle.")
		quit(1)
		return
	client.post_command("restore-checkpoint", {"name":checkpoint_name})
	if not await _until(func(): return client.last_snapshot.get("command", {}).get("type") == "restore-checkpoint" and not client._busy):
		push_error("Live restore did not finish.")
		quit(1)
		return
	var restored: Dictionary = client.last_snapshot.duplicate(true)
	if restored.get("bunkerId") != before.get("bunkerId") or restored.get("sessionEpoch") == before.get("sessionEpoch") or restored.stateHash != before.stateHash or status.text.contains("reached") or not dialog.get_ok_button().disabled:
		push_error("Restored same-bunker lesson must rotate epoch, restore hash and lock old view: " + status.text)
		quit(1)
		return
	var verifier := Last100HostSidecarClient.new()
	verifier.fetch_snapshot_on_ready = false
	root.add_child(verifier)
	verifier.base_url = client.base_url
	var rejected := {"message":""}
	verifier.command_failed.connect(func(message): rejected.message = message)
	verifier.post_command("teach-skill", {"teacherId":taught.lastLesson.teacherId, "learnerId":learner_id, "skillId":"skill.electrical", "expectedTick":before.tick, "expectedBunkerId":before.bunkerId, "expectedSessionEpoch":before.sessionEpoch})
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		push_error("Old lesson epoch was not rejected: " + rejected.message)
		quit(1)
		return
	client.refresh_snapshot()
	if not await _until(func(): return not client._busy and client.last_snapshot.get("sessionEpoch") == restored.sessionEpoch and not client.last_snapshot.has("command")):
		push_error("Could not inspect restored lesson state.")
		quit(1)
		return
	var checked: Dictionary = client.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.training != restored.training:
		push_error("Rejected stale lesson changed tick, hash, command count or training.")
		quit(1)
		return
	dialog.hide()
	button.pressed.emit()
	await process_frame
	dialog.get_ok_button().pressed.emit()
	if not await _until(func(): return not dialog._pending and client.last_snapshot.get("command", {}).get("type") == "teach-skill" and client.last_snapshot.get("command", {}).get("ok") == true):
		push_error("Deliberately reopened lesson was not confirmed: " + status.text)
		quit(1)
		return
	if client.last_snapshot.get("sessionEpoch") != restored.sessionEpoch or client.last_snapshot.tick != restored.tick + 8:
		push_error("Reopened lesson must commit against the restored epoch.")
		quit(1)
		return
	verifier.queue_free()
	print("PASS live Work → Teach: same-bunker restore, stale lesson rejection without mutation and deliberate reopened lesson.")
	quit(0)
