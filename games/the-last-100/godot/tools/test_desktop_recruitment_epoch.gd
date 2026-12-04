extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func refresh_snapshot() -> void:
		pass
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type,"payload":payload.duplicate(true)})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if OS.get_environment("LAST100_RECRUITMENT_EPOCH_LIVE") == "1":
		await _run_live()
		return
	root.gui_embed_subwindows = true
	var source := MockSidecar.new()
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_recruitment.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var original: Node = dialog.get_node("RecruitmentClient")
	dialog.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	dialog.add_child(client)
	dialog._client = client
	var view := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "recruitment":{"bunkerId":"bunker-a", "options":[{"groupSize":1,"available":true,"requiredSupplies":{"food":9,"water":9}},{"groupSize":2,"available":true,"requiredSupplies":{"food":10,"water":10}}]}}
	source.last_snapshot = view
	dialog._launcher_sync(view)
	dialog._open()
	await process_frame
	dialog._sync(view)
	dialog._invite(2)
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedBunkerId") != "bunker-a" or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
		_fail("Invitation must carry the displayed bunker identity and epoch.")
		return
	var restored := view.duplicate(true)
	restored.sessionEpoch = "epoch-b"
	source.last_snapshot = restored
	dialog._launcher_sync(restored)
	var late := view.duplicate(true)
	late.command = {"type":"invite-travelers","ok":true,"detail":{"groupSize":2,"occurrenceId":"recruit-1"}}
	late.pendingEvent = {"eventId":"event.refugee-at-door","occurrenceId":"recruit-1"}
	dialog._sync(late)
	if dialog.status.text.contains("Invitation confirmed") or not dialog.status.text.to_lower().contains("unconfirmed") or not dialog._buttons[0].disabled or not dialog._buttons[1].disabled:
		_fail("Same-bunker restore must lock the old pending invitation as unconfirmed.")
		return
	dialog.hide()
	dialog._open()
	await process_frame
	dialog._sync(restored)
	dialog._invite(1)
	if client.sent.size() != 2 or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("Only a deliberate invitation after reopen may use the new epoch.")
		return
	dialog._failed("[session-epoch-mismatch] Session changed")
	if not dialog.status.text.to_lower().contains("unconfirmed") or not dialog._buttons[0].disabled or not dialog._buttons[1].disabled:
		_fail("Host epoch rejection must lock the invitation as unconfirmed.")
		return
	dialog.hide()
	var legacy := restored.duplicate(true)
	legacy.erase("sessionEpoch")
	source.last_snapshot = legacy
	dialog._open()
	await process_frame
	dialog._sync(legacy)
	dialog._invite(1)
	if client.sent.size() != 3 or client.sent.back().payload.has("expectedSessionEpoch") or client.sent.back().payload.get("expectedBunkerId") != "bunker-a":
		_fail("Legacy invitations must keep bunker identity and omit an absent epoch.")
		return
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS recruitment epoch: pending restore, late reply, explicit reopen, rejection and legacy.")
	quit(0)


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())

func _run_live() -> void:
	root.gui_embed_subwindows = true
	var source := Last100HostSidecarClient.new()
	root.add_child(source)
	if not await _until(func(): return source.connected and source.last_snapshot.get("recruitment") is Dictionary and not source._busy):
		_fail("Live recruitment host unavailable.")
		return
	var before: Dictionary = source.last_snapshot.duplicate(true)
	if not before.get("sessionEpoch") is String or before.get("pendingEvent") != null:
		_fail("Fixture requires a session epoch and no pending event.")
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_recruitment.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._open()
	if not await _until(func(): return dialog.visible and not dialog.refresh.disabled and not dialog._buttons[0].disabled):
		_fail("Fixture does not offer a recruitable single traveler: " + dialog.status.text)
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = source.base_url
	controller.post_command("save-checkpoint", {"name":"recruitment-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Recruitment checkpoint save failed.")
		return
	controller.post_command("restore-checkpoint", {"name":"recruitment-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Recruitment checkpoint restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch or restored.stateHash != before.stateHash:
		_fail("Recruitment restore must retain bunker and hash but rotate epoch.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	controller.post_command("invite-travelers", {"expectedBunkerId":before.bunkerId, "expectedSessionEpoch":before.sessionEpoch, "groupSize":1})
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Stale invitation was not rejected: " + rejected.message)
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect restored invitation state.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.pendingEvent != restored.pendingEvent or checked.recruitment != restored.recruitment:
		_fail("Rejected old invitation changed the host state.")
		return
	source.refresh_snapshot()
	if not await _until(func(): return dialog._buttons[0].disabled and dialog.status.text.to_lower().contains("changed")):
		_fail("Old invitation view did not lock after restore.")
		return
	dialog.hide()
	dialog._open()
	if not await _until(func(): return not dialog.refresh.disabled and not dialog._buttons[0].disabled):
		_fail("Reopened recruitment view did not load fresh eligible options.")
		return
	dialog._invite(1)
	if not await _until(func(): return dialog._pending_group == 0 and dialog.status.text.contains("Invitation confirmed")):
		_fail("Reopened invitation was not confirmed: " + dialog.status.text)
		return
	var accepted: Dictionary = dialog._client.last_snapshot
	if accepted.pendingEvent.get("eventId") != "event.refugee-at-door" or accepted.sessionEpoch != restored.sessionEpoch:
		_fail("Confirmed invitation did not open the expected host encounter.")
		return
	print("PASS live recruitment: same-bunker restore, stale invitation rejected without mutation, deliberate fresh invitation confirmed.")
	quit(0)
