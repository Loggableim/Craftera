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

func _make_dialog(source: MockSidecar, work: ConfirmationDialog):
	var dialog = load("res://scenes/desktop_trade.tscn").instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	var original: Node = dialog._client
	dialog.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	dialog.add_child(client)
	dialog._client = client
	return dialog

func _run() -> void:
	root.gui_embed_subwindows = true
	var path := "user://rival_trade_pending.json"
	if FileAccess.file_exists(path) or DirAccess.dir_exists_absolute(ProjectSettings.globalize_path(path)):
		_fail("Use an isolated Godot profile without an existing trade outbox.")
		return
	var source := MockSidecar.new()
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var dialog = _make_dialog(source, work)
	var view := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "trade":{"bunkerId":"bunker-a", "active":true,"gold":60,"materials":{"spare-parts":0},"offers":[{"id":"buy-parts", "direction":"buy", "resource":"spare-parts", "quantity":4, "gold":40}]}}
	source.last_snapshot = view
	dialog._source_snapshot(view)
	dialog._open()
	await process_frame
	dialog._on_snapshot(view)
	dialog._choose("buy-parts")
	if dialog._client.sent.size() != 1 or dialog._pending.get("expectedSessionEpoch") != "epoch-a" or not FileAccess.file_exists(path):
		_fail("New trade must persist its displayed epoch before submission.")
		return
	var saved: Dictionary = dialog._pending.duplicate(true)
	dialog._command_failed("transport lost")
	dialog._retry()
	if dialog._client.sent.size() != 2 or dialog._client.sent.back().payload != saved:
		_fail("Same-epoch retry must use the exact persisted transaction ID and epoch.")
		return
	dialog._command_failed("transport lost")
	var restored := view.duplicate(true)
	restored.sessionEpoch = "epoch-b"
	source.last_snapshot = restored
	dialog._source_snapshot(restored)
	dialog._on_snapshot(restored)
	var sent_count: int = dialog._client.sent.size()
	dialog._retry()
	if dialog._client.sent.size() != sent_count or dialog._pending != saved or not dialog.status_label.text.to_lower().contains("unconfirmed"):
		_fail("Restored epoch must block an old retry and preserve it as unconfirmed.")
		return
	dialog.queue_free()
	await process_frame
	dialog = _make_dialog(source, work)
	dialog._source_snapshot(restored)
	dialog._open()
	await process_frame
	dialog._on_snapshot(restored)
	if dialog._pending != saved:
		_fail("Unconfirmed old request must survive scene restart.")
		return
	dialog._retry()
	if not dialog._client.sent.is_empty():
		_fail("Restart must not silently retag an old outbox with the new epoch.")
		return
	var discard := dialog.find_child("DiscardTradeRequest", true, false) as Button
	var confirmation := dialog.find_child("ConfirmDiscardTrade", true, false) as ConfirmationDialog
	if discard == null or confirmation == null or discard.disabled:
		_fail("An old unconfirmed request needs an explicit discard action.")
		return
	discard.pressed.emit()
	await process_frame
	if dialog._pending.is_empty() or not confirmation.visible:
		_fail("Discard must require an explicit confirmation before clearing.")
		return
	confirmation.confirmed.emit()
	if not dialog._pending.is_empty() or FileAccess.file_exists(path):
		_fail("Confirmed discard must clear the persisted old request.")
		return
	var post_discard_count: int = dialog._client.sent.size()
	dialog._choose("buy-parts")
	if dialog._client.sent.size() != post_discard_count:
		_fail("Discard must require a fresh snapshot before a new choice.")
		return
	dialog._on_snapshot(restored)
	# Older outbox files predate the epoch contract and must not be sent to a
	# modern host, even if the bunker ID matches.
	var file := FileAccess.open(path, FileAccess.WRITE)
	file.store_string(JSON.stringify({"offerId":"buy-parts","transactionId":"legacy-tx","expectedBunkerId":"bunker-a"}))
	file.close()
	dialog.queue_free()
	await process_frame
	dialog = _make_dialog(source, work)
	dialog._source_snapshot(restored)
	dialog._open()
	await process_frame
	dialog._on_snapshot(restored)
	dialog._retry()
	if not dialog._client.sent.is_empty() or dialog._pending.is_empty():
		_fail("Epochless old outbox must remain unconfirmed and unsent to a modern host.")
		return
	discard = dialog.find_child("DiscardTradeRequest", true, false) as Button
	confirmation = dialog.find_child("ConfirmDiscardTrade", true, false) as ConfirmationDialog
	discard.pressed.emit()
	await process_frame
	confirmation.confirmed.emit()
	if FileAccess.file_exists(path):
		_fail("Confirmed legacy discard must remove the old outbox.")
		return
	dialog._on_snapshot(restored)
	# Only an exact positive transaction/offer/bunker/epoch response may clear
	# the durable outbox and notify the main bunker client.
	for variant in ["foreign-transaction", "foreign-bunker", "foreign-epoch", "matching"]:
		dialog.queue_free()
		await process_frame
		dialog = _make_dialog(source, work)
		dialog._source_snapshot(restored)
		dialog._open()
		await process_frame
		dialog._on_snapshot(restored)
		var confirmations := {"count":0}
		dialog.trade_confirmed.connect(func(): confirmations.count += 1)
		dialog._choose("buy-parts")
		if not dialog._busy or dialog._pending.is_empty() or not FileAccess.file_exists(path):
			_fail("Response identity case %s did not persist and submit." % variant)
			return
		var reply := restored.duplicate(true)
		reply.command = {"type":"trade-rival","ok":true,"detail":{"offerId":"buy-parts","transactionId":dialog._pending.transactionId}}
		if variant == "foreign-transaction":
			reply.command.detail.transactionId = "other-transaction"
		elif variant == "foreign-bunker":
			reply.bunkerId = "bunker-b"
			reply.trade.bunkerId = "bunker-b"
		elif variant == "foreign-epoch":
			reply.sessionEpoch = "epoch-other"
		dialog._on_snapshot(reply)
		if variant == "matching":
			if confirmations.count != 1 or not dialog._pending.is_empty() or FileAccess.file_exists(path):
				_fail("Matching positive trade response must confirm and clear its outbox.")
				return
		else:
			if confirmations.count != 0 or dialog._pending.is_empty() or not FileAccess.file_exists(path):
				_fail("%s response must neither confirm nor clear the outbox." % variant)
				return
			if not dialog._clear_pending():
				_fail("Could not clean test outbox between identity fixtures.")
				return
	dialog.queue_free()
	await process_frame
	dialog = _make_dialog(source, work)
	dialog._source_snapshot(restored)
	dialog._open()
	await process_frame
	dialog._on_snapshot(restored)
	if dialog._refreshing or dialog._busy or not dialog._pending.is_empty() or dialog._trade.get("active") != true:
		_fail("Save-failure fixture must start with a fresh actionable snapshot.")
		return
	# A directory at the outbox path gives a deterministic persistence failure.
	var dir_error := DirAccess.make_dir_absolute(ProjectSettings.globalize_path(path))
	if dir_error != OK:
		_fail("Could not prepare isolated persistence-failure fixture.")
		return
	dialog._choose("buy-parts")
	if not dialog._client.sent.is_empty() or not dialog.status_label.text.to_lower().contains("could not save"):
		_fail("An attempted trade must report outbox persistence failure and send nothing.")
		return
	DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS trade epoch: saved same-ID retry, restore/restart lock, old outbox, confirmed discard and save failure.")
	quit(0)
