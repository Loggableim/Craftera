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
	if OS.get_environment("LAST100_GENERATOR_ID_LIVE") == "1":
		await _run_live()
		return
	root.gui_embed_subwindows = true
	if not await _epoch_probe():
		return
	var source := MockSidecar.new()
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_generator.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var original: Node = dialog.get("_client")
	dialog.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	dialog.add_child(client)
	dialog._client = client
	var view := {"bunkerId":"bunker-a", "tick":40, "generator":{"installed":true,"status":"up","condition":3,"conditionMax":4,"output":1,"runTicks":1,"repairTicks":4,"repairCost":1,"canRepair":true}}
	source.last_snapshot = view
	dialog._source_snapshot(view)
	dialog._open()
	await process_frame
	dialog._on_snapshot(view)
	var confirmations := {"count":0}
	dialog.action_confirmed.connect(func(): confirmations.count += 1)
	dialog._submit("run-generator")
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedBunkerId") != "bunker-a" or client.sent[0].payload.get("expectedTick") != 40:
		_fail("Generator action must carry the displayed bunker identity and tick.")
		return
	# Reopening while the request is in flight must retain its original identity.
	dialog.hide()
	dialog._open()
	await process_frame
	var foreign := view.duplicate(true)
	foreign.bunkerId = "bunker-b"
	foreign.tick = 41
	foreign.command = {"type":"run-generator","ok":true}
	foreign.feedback = "Generator ran"
	dialog._on_snapshot(foreign)
	if confirmations.count != 0 or not dialog.status_label.text.to_lower().contains("bunker changed") or not dialog.run_button.disabled or not dialog.repair_button.disabled:
		_fail("A different bunker must not confirm or permit generator actions.")
		return
	dialog.hide()
	var next := view.duplicate(true)
	next.bunkerId = "bunker-b"
	source.last_snapshot = next
	dialog._source_snapshot(next)
	dialog._open()
	await process_frame
	dialog._on_snapshot(next)
	dialog._submit("repair-generator")
	if client.sent.size() != 2 or client.sent.back().payload.get("expectedBunkerId") != "bunker-b" or client.sent.back().payload.get("expectedTick") != 40:
		_fail("Reopened repair must use the newly displayed bunker identity.")
		return
	dialog._command_failed("[generator-bunker-mismatch] The bunker changed")
	if not dialog.status_label.text.to_lower().contains("bunker changed") or not dialog.repair_button.disabled:
		_fail("Host identity rejection must lock the generator dialog.")
		return
	dialog.hide()
	var legacy := view.duplicate(true)
	legacy.erase("bunkerId")
	source.last_snapshot = legacy
	dialog._source_snapshot(legacy)
	dialog._open()
	await process_frame
	dialog._on_snapshot(legacy)
	dialog._submit("run-generator")
	if client.sent.size() != 3 or client.sent.back().payload.has("expectedBunkerId"):
		_fail("A legacy host without an identity must keep the original request shape.")
		return
	print("PASS generator identity, pending reopen, foreign response, repair and legacy.")
	quit(0)


func _epoch_probe() -> bool:
	var source := MockSidecar.new()
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_generator.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var original: Node = dialog.get("_client")
	dialog.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	dialog.add_child(client)
	dialog._client = client
	var view := {"bunkerId":"same-bunker", "sessionEpoch":"epoch-a", "tick":40, "generator":{"installed":true,"status":"up","condition":3,"conditionMax":4,"output":1,"runTicks":1,"repairTicks":4,"repairCost":1,"canRepair":true}}
	source.last_snapshot = view
	dialog._source_snapshot(view)
	dialog._open()
	await process_frame
	dialog._on_snapshot(view)
	var confirmations := {"count":0}
	dialog.action_confirmed.connect(func(): confirmations.count += 1)
	dialog._submit("run-generator")
	if client.sent.size() != 1 or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
		_fail("Generator run must carry the epoch of the displayed snapshot.")
		return false
	var restored := view.duplicate(true)
	restored.sessionEpoch = "epoch-b"
	source.last_snapshot = restored
	dialog._source_snapshot(restored)
	var late := restored.duplicate(true)
	late.command = {"type":"run-generator", "ok":true}
	late.tick = 41
	dialog._on_snapshot(late)
	if confirmations.count != 0 or not dialog.status_label.text.to_lower().contains("unconfirmed") or not dialog.run_button.disabled or not dialog.repair_button.disabled:
		_fail("Same bunker after restore must lock the old pending action as unconfirmed.")
		return false
	dialog.hide()
	dialog._open()
	await process_frame
	dialog._on_snapshot(restored)
	dialog._submit("repair-generator")
	if client.sent.size() != 2 or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("Reopened repair must use the newly displayed epoch.")
		return false
	dialog._command_failed("[session-epoch-mismatch] Session changed")
	if not dialog.run_button.disabled or not dialog.repair_button.disabled or not dialog.status_label.text.to_lower().contains("unconfirmed"):
		_fail("An epoch rejection must leave the action unconfirmed and locked.")
		return false
	dialog.hide()
	var legacy := restored.duplicate(true)
	legacy.erase("sessionEpoch")
	source.last_snapshot = legacy
	dialog._source_snapshot(legacy)
	dialog._open()
	await process_frame
	dialog._on_snapshot(legacy)
	dialog._submit("run-generator")
	if client.sent.size() != 3 or client.sent.back().payload.has("expectedSessionEpoch"):
		_fail("Legacy snapshots must remain usable without adding an epoch field.")
		return false
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS generator session epoch: pending restore, explicit reopen, rejection and legacy.")
	return true


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _run_live() -> void:
	root.gui_embed_subwindows = true
	var bunker = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var report = bunker.get_node("HostReportStub")
	var source: Last100HostSidecarClient = report.get_node("HostSidecarClient")
	if not await _until(func(): return source.connected and source.last_snapshot.get("generator") is Dictionary):
		_fail("Live generator host did not connect.")
		return
	var before: Dictionary = source.last_snapshot.duplicate(true)
	if not before.get("bunkerId") is String or before.generator.condition != 4 or before.materials.get("spare-parts") != 4:
		_fail("Expected isolated persistent generator and four test-fixture parts.")
		return
	(report.get_node("WorkButton") as Button).pressed.emit()
	var work: ConfirmationDialog = report.get_node("WorkDialog")
	(work.get_node("Fields/GeneratorButton") as Button).pressed.emit()
	var dialog = report.get_node("GeneratorDialog")
	if not await _until(func(): return not dialog._refreshing and dialog._view_identity_bound):
		_fail("Generator view did not load.")
		return
	if dialog._view_bunker_id != before.bunkerId:
		_fail("Generator did not bind the displayed host identity.")
		return
	dialog.run_button.pressed.emit()
	if not await _until(func(): return dialog._pending == "" and dialog._tick == int(before.tick) + 1):
		_fail("Run was not confirmed.")
		return
	var ran: Dictionary = dialog._client.last_snapshot
	if ran.bunkerId != before.bunkerId or ran.generator.condition != 3 or ran.materials.power != before.materials.power + 1:
		_fail("Run did not produce the expected confirmed condition and power.")
		return
	dialog.repair_button.pressed.emit()
	if not await _until(func(): return dialog._pending == "" and dialog._tick == int(before.tick) + 5):
		_fail("Repair was not confirmed.")
		return
	var fixed: Dictionary = dialog._client.last_snapshot
	if fixed.bunkerId != before.bunkerId or fixed.generator.condition != 4 or fixed.materials["spare-parts"] != 3:
		_fail("Repair did not charge one part and restore condition.")
		return
	var prior_epoch: Variant = fixed.get("sessionEpoch")
	if not prior_epoch is String or prior_epoch == "":
		_fail("Live snapshot must expose its session epoch.")
		return
	source.post_command("save-checkpoint", {"name":"generator-epoch-probe"})
	if not await _until(func(): return source.last_snapshot.get("command", {}).get("type") == "save-checkpoint" and not source._busy):
		_fail("Live checkpoint save was not confirmed.")
		return
	source.post_command("restore-checkpoint", {"name":"generator-epoch-probe"})
	if not await _until(func(): return source.last_snapshot.get("command", {}).get("type") == "restore-checkpoint" and not source._busy):
		_fail("Live checkpoint restore was not confirmed.")
		return
	var restored: Dictionary = source.last_snapshot
	if restored.get("bunkerId") != before.bunkerId or restored.get("sessionEpoch") == prior_epoch or not dialog.run_button.disabled or not dialog.repair_button.disabled:
		_fail("Restore must rotate the epoch of the same bunker and lock the old generator view.")
		return
	dialog.hide()
	dialog._open()
	if not await _until(func(): return not dialog._refreshing and dialog._tick == int(restored.tick)):
		_fail("Reopened generator did not load the restored snapshot.")
		return
	dialog.run_button.pressed.emit()
	if not await _until(func(): return dialog._pending == "" and dialog._tick == int(restored.tick) + 1):
		_fail("Generator run using the reopened restored snapshot was not confirmed.")
		return
	if dialog._client.last_snapshot.get("sessionEpoch") != restored.get("sessionEpoch"):
		_fail("Confirmed run must belong to the restored epoch.")
		return
	print("PASS live same-bunker save/restore rotates epoch, locks old view and permits deliberate run after reopen.")
	print("PASS live Work → Generator: identity %s; power %d→%d; condition 4→3→4; spare parts 4→3; tick %d→%d." % [before.bunkerId, int(before.materials.power), int(ran.materials.power), int(before.tick), int(fixed.tick)])
	quit(0)
