extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func refresh_snapshot() -> void:
		pass
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type":type, "payload":payload.duplicate(true)})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if OS.get_environment("LAST100_ARRIVAL_LIVE") == "1":
		await _run_live()
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var scene = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	var original: Node = scene.get_node("EventSidecarClient")
	scene.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	scene.add_child(client)
	scene._sidecar = client
	var arrival := {"eventId":"event.refugee-at-door", "occurrenceId":"event-scheduled-0", "title":"Arrival", "arrival":{"canAdmit":true,"members":[],"upkeepDelta":{"food":3,"water":3}}, "choices":[{"id":"admit","label":"Admit","hint":"","immediateTags":[]},{"id":"quarantine","label":"Quarantine","hint":"","immediateTags":[]}]}
	var first := {"bunkerId":"bunker-a", "materials":{"medicine":1}, "pendingEvent":arrival}
	scene._on_sidecar_snapshot(first)
	if not scene.prompt_label.text.contains("Admitting them increases daily consumption by 3 food and 3 water."):
		_fail("The offer must identify extra daily consumption before admission.")
		return
	scene._on_choice_pressed("admit")
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedBunkerId") != "bunker-a" or client.sent[0].payload.get("occurrenceId") != "event-scheduled-0":
		_fail("Arrival decision must carry the displayed bunker and occurrence identities.")
		return
	var foreign := {"bunkerId":"bunker-b", "command":{"type":"event-choose","ok":true,"detail":{"appliedToKernel":true,"choiceId":"admit","arrival":{"decision":"admitted","livingBefore":8,"livingAfter":11,"upkeepDelta":{"food":3,"water":3}}}}}
	scene._on_sidecar_snapshot(foreign)
	if scene._last_applied_to_kernel or scene.consequence_label.text.contains("Travelers admitted") or scene.continue_button.disabled:
		_fail("A foreign bunker must not produce a confirmed arrival and must allow return.")
		return
	scene.queue_free()
	await process_frame
	var before_choice = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(before_choice)
	var before_original: Node = before_choice.get_node("EventSidecarClient")
	before_choice.remove_child(before_original)
	before_original.queue_free()
	var before_client := MockSidecar.new()
	before_choice.add_child(before_client)
	before_choice._sidecar = before_client
	before_choice._on_sidecar_snapshot(first)
	var changed := first.duplicate(true)
	changed.bunkerId = "bunker-b"
	before_choice._on_sidecar_snapshot(changed)
	before_choice._on_choice_pressed("admit")
	if not before_client.sent.is_empty() or not before_choice.consequence_label.text.contains("Bunker changed") or before_choice.continue_button.disabled:
		_fail("A bunker switch before choosing must block the old arrival and allow return.")
		return
	before_choice.queue_free()
	await process_frame
	var legacy_scene = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(legacy_scene)
	var legacy_original: Node = legacy_scene.get_node("EventSidecarClient")
	legacy_scene.remove_child(legacy_original)
	legacy_original.queue_free()
	var legacy_client := MockSidecar.new()
	legacy_scene.add_child(legacy_client)
	legacy_scene._sidecar = legacy_client
	var legacy := first.duplicate(true)
	legacy.erase("bunkerId")
	legacy_scene._on_sidecar_snapshot(legacy)
	legacy_scene._on_choice_pressed("admit")
	if legacy_client.sent.size() != 1 or (legacy_client.sent[0].payload.has("expectedBunkerId") or legacy_client.sent[0].payload.has("expectedSessionEpoch")):
		_fail("A legacy host without a bunker ID must retain its prior request shape.")
		return
	var legacy_reply := foreign.duplicate(true)
	legacy_reply.erase("bunkerId")
	legacy_scene._on_sidecar_snapshot(legacy_reply)
	if not legacy_scene._last_applied_to_kernel or not legacy_scene.consequence_label.text.contains("8 → 11"):
		_fail("A matching legacy response must remain usable.")
		return
	if not legacy_scene.consequence_label.text.contains("Daily consumption: +3 food, +3 water."):
		_fail("The confirmed admission must label the extra food and water as daily consumption.")
		return
	legacy_scene.queue_free()
	await process_frame
	for choice in ["admit", "quarantine"]:
		var epoch_scene = load("res://scenes/event_decision.tscn").instantiate()
		root.add_child(epoch_scene)
		var epoch_original: Node = epoch_scene.get_node("EventSidecarClient")
		epoch_scene.remove_child(epoch_original)
		epoch_original.queue_free()
		var epoch_client := MockSidecar.new()
		epoch_scene.add_child(epoch_client)
		epoch_scene._sidecar = epoch_client
		var epoch_a := first.duplicate(true)
		epoch_a.sessionEpoch = "epoch-a"
		epoch_scene._on_sidecar_snapshot(epoch_a)
		epoch_scene._on_choice_pressed(choice)
		if epoch_client.sent.size() != 1 or epoch_client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a" or epoch_client.sent[0].payload.get("occurrenceId") != "event-scheduled-0":
			_fail("Arrival %s must include the displayed epoch and occurrence." % choice)
			return
		var epoch_b := epoch_a.duplicate(true)
		epoch_b.sessionEpoch = "epoch-b"
		epoch_scene._on_sidecar_snapshot(epoch_b)
		var late := foreign.duplicate(true)
		late.bunkerId = "bunker-a"
		late.sessionEpoch = "epoch-a"
		late.command.detail.choiceId = choice
		epoch_scene._on_sidecar_snapshot(late)
		if epoch_scene._last_applied_to_kernel or not epoch_scene.consequence_label.text.to_lower().contains("unconfirmed") or epoch_scene.continue_button.disabled:
			_fail("Restoring the same occurrence must mark pending %s unconfirmed and allow return." % choice)
			return
		var sent_count := epoch_client.sent.size()
		epoch_scene._on_choice_pressed(choice)
		if epoch_client.sent.size() != sent_count:
			_fail("An old arrival panel must remain locked after epoch change.")
			return
		epoch_scene.queue_free()
		await process_frame
		var reopened = load("res://scenes/event_decision.tscn").instantiate()
		root.add_child(reopened)
		var reopened_original: Node = reopened.get_node("EventSidecarClient")
		reopened.remove_child(reopened_original)
		reopened_original.queue_free()
		var reopened_client := MockSidecar.new()
		reopened.add_child(reopened_client)
		reopened._sidecar = reopened_client
		reopened._on_sidecar_snapshot(epoch_b)
		reopened._on_choice_pressed(choice)
		if reopened_client.sent.size() != 1 or reopened_client.sent[0].payload.get("expectedSessionEpoch") != "epoch-b":
			_fail("Reopened arrival must deliberately use the new epoch.")
			return
		reopened._on_command_failed("[session-epoch-mismatch] Session changed")
		sent_count = reopened_client.sent.size()
		reopened._on_choice_pressed(choice)
		if reopened_client.sent.size() != sent_count or not reopened.consequence_label.text.to_lower().contains("unconfirmed"):
			_fail("Host epoch rejection must lock the old arrival as unconfirmed.")
			return
		reopened.queue_free()
		await process_frame
	if not _test_rival_radio_binding():
		return
	print("PASS arrival epochs: admit, quarantine, same occurrence restore, late replies, reopen, rejection and legacy.")
	print("PASS arrival sends displayed identity, rejects foreign confirmation and supports legacy hosts.")
	quit(0)


func _test_rival_radio_binding() -> bool:
	for restored in [false, true]:
		var scene = load("res://scenes/event_decision.tscn").instantiate()
		root.add_child(scene)
		var old_client: Node = scene.get_node("EventSidecarClient")
		scene.remove_child(old_client)
		old_client.queue_free()
		var client := MockSidecar.new()
		scene.add_child(client)
		scene._sidecar = client
		var shown := {
			"bunkerId": "bunker-a", "sessionEpoch": "before-restore",
			"pendingEvent": {"eventId": "event.rival-radio", "occurrenceId": "radio-1", "title": "Rival radio",
				"choices": [{"id": "open-trade", "label": "Open a trade channel", "immediateTags": []}]},
		}
		scene._on_sidecar_snapshot(shown)
		scene._on_choice_pressed("open-trade")
		if client.sent.size() != 1 or client.sent[0].payload != {
			"expectedBunkerId": "bunker-a", "expectedSessionEpoch": "before-restore",
			"occurrenceId": "radio-1", "choiceId": "open-trade",
		} or not scene.continue_button.disabled:
			_fail("Radio must send the displayed identity and wait for its host confirmation.")
			return false
		var reply := {"bunkerId": "bunker-a", "sessionEpoch": "before-restore", "command": {
			"type": "event-choose", "ok": true, "detail": {"choiceId": "open-trade", "appliedToKernel": true,
				"resolved": {"eventId": "event.rival-radio", "occurrenceId": "other-radio"}},
		}}
		scene._on_sidecar_snapshot(reply)
		if scene._last_applied_to_kernel or not scene.continue_button.disabled:
			_fail("An unrelated event response must not complete the pending radio choice.")
			return false
		if restored:
			var replacement := shown.duplicate(true)
			replacement.sessionEpoch = "after-restore"
			scene._on_sidecar_snapshot(replacement)
		reply.command.detail.resolved.occurrenceId = "radio-1"
		scene._on_sidecar_snapshot(reply)
		if scene._last_applied_to_kernel == restored or scene.continue_button.disabled:
			_fail("Only a matching radio reply in the original epoch may be confirmed.")
			return false
		if restored and not scene.consequence_label.text.contains("unconfirmed"):
			_fail("Restoring the same radio occurrence must mark the pending choice unconfirmed.")
			return false
		scene.queue_free()
	print("PASS radio identity: bound request, unrelated reply ignored, matching confirmation and stale restore rejection.")
	return true


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _run_live() -> void:
	var scene = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	var client: Last100HostSidecarClient = scene.get_node("EventSidecarClient")
	if not await _until(func(): return scene._loaded_from_sidecar and not scene._event_bunker_id.is_empty()):
		_fail("Live arrival and stable bunker identity did not load together.")
		return
	var before: Dictionary = client.last_snapshot
	var displayed: String = scene._event_bunker_id
	if before.get("bunkerId") != displayed or before.get("pendingEvent", {}).get("eventId") != "event.refugee-at-door":
		_fail("Live incident identity does not match the displayed host event.")
		return
	var prior_epoch: Variant = before.get("sessionEpoch")
	if not prior_epoch is String or prior_epoch == "" or int(before.materials.get("medicine", 0)) < 1:
		_fail("Live arrival fixture requires an epoch and one medicine.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = client.base_url
	controller.post_command("save-checkpoint", {"name":"arrival-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Arrival checkpoint save failed.")
		return
	controller.post_command("restore-checkpoint", {"name":"arrival-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Arrival checkpoint restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.bunkerId != displayed or restored.sessionEpoch == prior_epoch or restored.stateHash != before.stateHash or restored.pendingEvent.occurrenceId != before.pendingEvent.occurrenceId:
		_fail("Restore must retain bunker, occurrence and hash while rotating epoch.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	for choice in ["admit", "quarantine"]:
		rejected.message = ""
		controller.post_command("event-choose", {"choiceId":choice, "occurrenceId":before.pendingEvent.occurrenceId, "expectedBunkerId":displayed, "expectedSessionEpoch":prior_epoch})
		if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
			_fail("Old %s request was not rejected: %s" % [choice, rejected.message])
			return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect restored arrival state.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.pendingEvent != restored.pendingEvent:
		_fail("Rejected old arrival choices changed host state.")
		return
	client.refresh_snapshot()
	if not await _until(func(): return scene.continue_button.disabled == false and scene.consequence_label.text.to_lower().contains("changed")):
		_fail("Old arrival panel did not lock after restore.")
		return
	scene.queue_free()
	await process_frame
	scene = load("res://scenes/event_decision.tscn").instantiate()
	root.add_child(scene)
	client = scene.get_node("EventSidecarClient")
	if not await _until(func(): return scene._loaded_from_sidecar and client.last_snapshot.get("sessionEpoch") == restored.sessionEpoch):
		_fail("Reopened arrival did not load the current epoch.")
		return
	scene._on_choice_pressed("admit")
	if not await _until(func(): return not scene._kernel_post_pending and scene._last_applied_to_kernel):
		_fail("Live arrival did not receive confirmation.")
		return
	var after: Dictionary = client.last_snapshot
	if after.get("bunkerId") != displayed or not scene.consequence_label.text.contains("8 → 11") or int(after.supplies.upkeep) != int(before.supplies.upkeep) + 3 or after.stateHash == before.stateHash:
		_fail("Live arrival consequence does not match the confirmed host outcome.")
		return
	print("PASS live arrival: displayed bunker %s, 8 → 11 residents, upkeep +3." % displayed)
	quit(0)
