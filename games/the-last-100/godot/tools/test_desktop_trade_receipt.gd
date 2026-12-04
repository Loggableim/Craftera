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
	root.gui_embed_subwindows = true
	var path := "user://rival_trade_pending.json"
	if FileAccess.file_exists(path) or DirAccess.dir_exists_absolute(ProjectSettings.globalize_path(path)):
		_fail("Use an isolated Godot profile without an existing outbox.")
		return
	var source := MockSidecar.new()
	root.add_child(source)
	var work := ConfirmationDialog.new()
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	work.add_child(fields)
	root.add_child(work)
	var view := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-b", "trade":{"bunkerId":"bunker-a", "active":true, "gold":20, "materials":{"spare-parts":4}, "offers":[]}}
	source.last_snapshot = view
	for variant in ["missing", "foreign-bunker", "foreign-transaction", "foreign-offer", "foreign-receipt", "stale-response", "stale-observation", "legacy-404", "matching", "matching-sale"]:
		var offer_id := "sell-spare-parts" if variant == "matching-sale" else "buy-spare-parts"
		var pending := {"offerId":offer_id, "transactionId":"tx-1", "expectedBunkerId":"bunker-a", "expectedSessionEpoch":"epoch-a"}
		var file := FileAccess.open(path, FileAccess.WRITE)
		if file == null:
			_fail("Could not prepare isolated outbox.")
			return
		file.store_string(JSON.stringify(pending))
		file.close()
		var dialog = load("res://scenes/desktop_trade.tscn").instantiate()
		root.add_child(dialog)
		dialog.bind_client(source, work)
		var original: Node = dialog._client
		dialog.remove_child(original)
		original.queue_free()
		var client := MockSidecar.new()
		dialog.add_child(client)
		dialog._client = client
		dialog._on_snapshot(view)
		var button := dialog.find_child("CheckTradeReceipt", true, false) as Button
		if button == null or button.disabled or not button.visible:
			_fail("Current receipt lookup must be offered for an old outbox.")
			return
		var confirmations := {"count":0}
		dialog.trade_confirmed.connect(func(): confirmations.count += 1)
		dialog._receipt_busy = true
		dialog._receipt_pending = dialog._pending.duplicate(true)
		dialog._receipt_epoch = "epoch-b"
		dialog._receipt_stale = false
		var response := {"ok":true, "bunkerId":"bunker-a", "sessionEpoch":"epoch-b", "transactionId":"tx-1", "offerId":offer_id,
			"receipt":{"transactionId":"tx-1", "offerId":offer_id, "resource":"spare-parts", "quantity":4,
				"direction":"sell" if variant == "matching-sale" else "buy", "gold":20 if variant == "matching-sale" else 40}}
		var code := 200
		if variant == "missing":
			response.receipt = null
		elif variant == "foreign-bunker":
			response.bunkerId = "bunker-b"
		elif variant == "foreign-transaction":
			response.transactionId = "tx-other"
		elif variant == "foreign-offer":
			response.offerId = "buy-food"
		elif variant == "foreign-receipt":
			response.receipt.transactionId = "tx-other"
		elif variant == "stale-response":
			response.sessionEpoch = "epoch-c"
		elif variant == "stale-observation":
			dialog._receipt_stale = true
		elif variant == "legacy-404":
			code = 404
		dialog._receipt_completed(HTTPRequest.RESULT_SUCCESS, code, PackedStringArray(), JSON.stringify(response).to_utf8_buffer())
		if not client.sent.is_empty():
			_fail("Receipt lookup must never issue a trade POST: " + variant)
			return
		if variant in ["matching", "matching-sale"]:
			var expected := "Sold 4 spare parts for 20 Gold." if variant == "matching-sale" else "Bought 4 spare parts for 40 Gold."
			if confirmations.count != 1 or not dialog._pending.is_empty() or FileAccess.file_exists(path) \
					or not dialog._receipt_note.to_lower().contains("confirmed") or not dialog._receipt_note.contains(expected):
				_fail("Exact current receipt must show the transaction once and clear the outbox.")
				return
		else:
			if confirmations.count != 0 or dialog._pending != pending or not FileAccess.file_exists(path) or not dialog._receipt_note.to_lower().contains("unconfirmed"):
				_fail("Receipt case must remain unconfirmed with durable outbox: " + variant)
				return
			if DirAccess.remove_absolute(ProjectSettings.globalize_path(path)) != OK:
				_fail("Could not clean the isolated fixture.")
				return
		dialog.queue_free()
		await process_frame
	work.queue_free()
	source.queue_free()
	await process_frame
	print("PASS receipt UI: exact match, missing, foreign IDs, stale epoch, legacy 404 and no POST.")
	quit(0)
