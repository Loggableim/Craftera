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
	if OS.get_environment("LAST100_SUPPLIES_EPOCH_LIVE") == "1":
		await _run_live()
		return
	root.gui_embed_subwindows = true
	for kind in ["configure", "upgrade"]:
		var source := MockSidecar.new()
		root.add_child(source)
		var work := ConfirmationDialog.new()
		var fields := VBoxContainer.new()
		fields.name = "Fields"
		work.add_child(fields)
		root.add_child(work)
		var dialog = load("res://scenes/desktop_supplies.tscn").instantiate()
		root.add_child(dialog)
		dialog.bind_client(source, work)
		var original: Node = dialog.get("_client")
		dialog.remove_child(original)
		original.queue_free()
		var client := MockSidecar.new()
		dialog.add_child(client)
		dialog._client = client
		var view := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "tick":40, "supplies":{"enabled":false,"upkeep":4,"stations":[{"roomId":"room.water-treatment","resource":"water","built":true,"staffed":true,"output":12,"power":2,"level":1,"slots":1,"workers":1,"nextUpgrade":{"level":2,"slots":3,"cost":{"metal":8,"construction-material":4},"affordable":true}}]},"materials":{"food":10,"water":10,"power":10,"metal":20,"construction-material":20}}
		source.last_snapshot = view
		dialog._source_snapshot(view)
		dialog._open()
		await process_frame
		dialog._on_snapshot(view)
		var confirmations := {"count":0}
		dialog.action_confirmed.connect(func(): confirmations.count += 1)
		if kind == "configure":
			dialog._submit()
		else:
			dialog._submit_upgrade("water")
		if client.sent.size() != 1 or client.sent[0].payload.get("expectedSessionEpoch") != "epoch-a":
			_fail("%s must carry the displayed session epoch." % kind)
			return
		var restored := view.duplicate(true)
		restored.sessionEpoch = "epoch-b"
		source.last_snapshot = restored
		dialog._source_snapshot(restored)
		var late := view.duplicate(true)
		if kind == "configure":
			late.supplies.enabled = true
			late.command = {"type":"configure-supply-shifts","ok":true,"detail":{"enabled":true}}
		else:
			late.supplies.stations[0].level = 2
			late.supplies.stations[0].slots = 3
			late.command = {"type":"upgrade-supply","ok":true,"detail":{"roomId":"room.water-treatment","level":2,"appliedToKernel":true,"cost":{"metal":8,"construction-material":4}}}
		dialog._on_snapshot(late)
		if confirmations.count != 0 or not dialog.status.text.to_lower().contains("unconfirmed") or not dialog.toggle.disabled or not dialog.water_upgrade.disabled:
			_fail("%s pending across same-bunker restore must remain unconfirmed and locked." % kind)
			return
		dialog.hide()
		dialog._open()
		await process_frame
		dialog._on_snapshot(restored)
		if kind == "configure":
			dialog._submit()
		else:
			dialog._submit_upgrade("water")
		if client.sent.size() != 2 or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-b":
			_fail("Reopened %s must deliberately use the current epoch." % kind)
			return
		dialog._command_failed("[session-epoch-mismatch] Session changed")
		if not dialog.status.text.to_lower().contains("unconfirmed") or not dialog.toggle.disabled or not dialog.water_upgrade.disabled:
			_fail("Host epoch rejection must lock %s as unconfirmed." % kind)
			return
		dialog.hide()
		var legacy := restored.duplicate(true)
		legacy.erase("sessionEpoch")
		source.last_snapshot = legacy
		dialog._open()
		await process_frame
		dialog._on_snapshot(legacy)
		if kind == "configure":
			dialog._submit()
		else:
			dialog._submit_upgrade("water")
		if client.sent.size() != 3 or client.sent.back().payload.has("expectedSessionEpoch"):
			_fail("Legacy %s must remain usable without an epoch field." % kind)
			return
		dialog.queue_free()
		work.queue_free()
		source.queue_free()
		await process_frame
	print("PASS supplies configure/upgrade epoch: pending, restore, late reply, reopen, rejection and legacy.")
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
	if not await _until(func(): return source.connected and source.last_snapshot.get("supplies") is Dictionary and not source._busy):
		_fail("Live supplies host unavailable.")
		return
	var before: Dictionary = source.last_snapshot.duplicate(true)
	if not before.get("sessionEpoch") is String or before.materials.get("metal", 0) < 8 or before.materials.get("construction-material", 0) < 4:
		_fail("Isolated fixture requires epoch, 8 metal and 4 construction material.")
		return
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = load("res://scenes/desktop_supplies.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._open()
	if not await _until(func(): return dialog.visible and not dialog._refreshing and not dialog.water_upgrade.disabled):
		_fail("Initial supply view did not load a purchasable water upgrade.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = source.base_url
	controller.post_command("save-checkpoint", {"name":"supplies-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Supply checkpoint save failed.")
		return
	controller.post_command("restore-checkpoint", {"name":"supplies-epoch-probe"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Supply checkpoint restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch or restored.stateHash != before.stateHash:
		_fail("Supply restore must retain bunker and hash but rotate the epoch.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	for request in [{"type":"configure-supply-shifts","enabled":not bool(restored.supplies.enabled)}, {"type":"upgrade-supply","roomId":"room.water-treatment","expectedLevel":1}]:
		rejected.message = ""
		var payload: Dictionary = request.duplicate(true)
		var type: String = payload.type
		payload.erase("type")
		payload.expectedSessionEpoch = before.sessionEpoch
		controller.post_command(type, payload)
		if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
			_fail("Stale %s was not rejected: %s" % [type, rejected.message])
			return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect restored supply state.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.tick != restored.tick or checked.stateHash != restored.stateHash or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.supplies != restored.supplies:
		_fail("Rejected old supply commands changed state or materials.")
		return
	source.refresh_snapshot()
	if not await _until(func(): return dialog.toggle.disabled and dialog.water_upgrade.disabled and dialog.status.text.to_lower().contains("changed")):
		_fail("Old supply view did not lock after restore.")
		return
	dialog.hide()
	dialog._open()
	if not await _until(func(): return not dialog._refreshing and not dialog.water_upgrade.disabled):
		_fail("Reopened supplies did not load restored upgrade.")
		return
	dialog._submit_upgrade("water")
	if not await _until(func(): return not dialog._pending and dialog.status.text.contains("upgraded to level 2")):
		_fail("Reopened water upgrade was not confirmed: " + dialog.status.text)
		return
	var upgraded: Dictionary = dialog._client.last_snapshot
	if upgraded.materials.metal != restored.materials.metal - 8 or upgraded.materials["construction-material"] != restored.materials["construction-material"] - 4:
		_fail("Confirmed water upgrade charged unexpected material costs.")
		return
	if not await _until(func(): return not dialog._client._busy and not dialog.toggle.disabled):
		_fail("Supply toggle unavailable after confirmed upgrade.")
		return
	dialog._submit()
	if not await _until(func(): return not dialog._pending and dialog._client.last_snapshot.get("command", {}).get("type") == "configure-supply-shifts" and dialog._client.last_snapshot.get("command", {}).get("ok") == true):
		_fail("Reopened supply configuration was not confirmed: " + dialog.status.text)
		return
	if dialog._client.last_snapshot.supplies.enabled == restored.supplies.enabled:
		_fail("Confirmed supply configuration did not change desired state.")
		return
	print("PASS live supplies: same-bunker restore, stale upgrade/configure rejection, no mutation, confirmed paid upgrade and configure after reopen.")
	quit(0)
