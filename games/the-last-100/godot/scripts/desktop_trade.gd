extends AcceptDialog

signal trade_confirmed

const PENDING_PATH := "user://rival_trade_pending.json"
const DialogTheme := preload("res://scripts/desktop_supplies.gd")

@onready var balance_label: Label = $Fields/Scroll/Content/Balance
@onready var offers_column: VBoxContainer = $Fields/Scroll/Content/Offers
@onready var retry_button: Button = $Fields/Retry
@onready var status_label: Label = $Fields/Status

var _source: Last100HostSidecarClient
var _client: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _trade: Dictionary = {}
var _pending: Dictionary = {}
var _busy := false
var _refreshing := false
var _pending_unreadable := false
var _view_epoch := ""
var _invalidated := false
var _discard_button: Button
var _discard_confirmation: ConfirmationDialog
var _receipt_button: Button
var _receipt_request: HTTPRequest
var _receipt_busy := false
var _receipt_stale := false
var _receipt_epoch := ""
var _receipt_pending: Dictionary = {}
var _receipt_note := ""


func _ready() -> void:
	DialogTheme.apply_teal_dialog_theme(self, [balance_label, status_label], [retry_button, get_ok_button()])


func _exit_tree() -> void:
	if is_instance_valid(_open_button):
		_open_button.queue_free()


func bind_client(source: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_source = source
	_work_dialog = work_dialog
	_open_button = Button.new()
	_open_button.name = "TradeButton"
	_open_button.text = "Rival trade"
	_open_button.custom_minimum_size.y = 48
	work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)
	retry_button.pressed.connect(_retry)
	_discard_button = Button.new()
	_discard_button.name = "DiscardTradeRequest"
	_discard_button.text = "Discard unconfirmed request…"
	_discard_button.custom_minimum_size.y = 48
	$Fields.add_child(_discard_button)
	$Fields.move_child(_discard_button, retry_button.get_index() + 1)
	_discard_confirmation = ConfirmationDialog.new()
	_discard_confirmation.name = "ConfirmDiscardTrade"
	_discard_confirmation.title = "Discard unconfirmed request?"
	_discard_confirmation.dialog_text = "The previous trade may have completed before the bunker changed. Discard its saved request and choose again only after checking your inventory."
	add_child(_discard_confirmation)
	_discard_button.pressed.connect(func(): _discard_confirmation.popup_centered())
	_discard_confirmation.confirmed.connect(_discard_pending)
	_receipt_button = Button.new()
	_receipt_button.name = "CheckTradeReceipt"
	_receipt_button.text = "Check current trade record"
	_receipt_button.custom_minimum_size.y = 48
	$Fields.add_child(_receipt_button)
	$Fields.move_child(_receipt_button, retry_button.get_index() + 1)
	_receipt_button.pressed.connect(_check_receipt)
	DialogTheme.style_teal_button(_discard_button)
	DialogTheme.style_teal_button(_receipt_button)
	DialogTheme.apply_teal_dialog_theme(_discard_confirmation, [], [_discard_confirmation.get_ok_button(), _discard_confirmation.get_cancel_button()])
	_receipt_request = HTTPRequest.new()
	_receipt_request.name = "ReceiptRequest"
	_receipt_request.timeout = 5.0
	add_child(_receipt_request)
	_receipt_request.request_completed.connect(_receipt_completed)
	_source.snapshot_received.connect(_source_snapshot)
	_source.sidecar_unavailable.connect(_source_unavailable)
	if not get_parent().get_viewport().size_changed.is_connected(_fit_window):
		get_parent().get_viewport().size_changed.connect(_fit_window)
	_client = Last100HostSidecarClient.new()
	_client.fetch_snapshot_on_ready = false
	add_child(_client)
	_client.snapshot_received.connect(_on_snapshot)
	_client.command_failed.connect(_command_failed)
	_client.sidecar_unavailable.connect(_connection_lost)
	_load_pending()
	_source_snapshot(_source.last_snapshot)


func _source_snapshot(snapshot: Dictionary) -> void:
	if _receipt_busy and _snapshot_has_identity(snapshot):
		var incoming_epoch: Variant = snapshot.get("sessionEpoch")
		if snapshot.get("bunkerId") != _receipt_pending.get("expectedBunkerId") or incoming_epoch != _receipt_epoch:
			_receipt_stale = true
	if not _pending.is_empty() and _snapshot_has_identity(snapshot) and not _pending_matches(snapshot):
		_invalidated = true
		if status_label:
			status_label.text = "Trade unconfirmed. Bunker session changed; check inventory before discarding the request."
		if _client:
			_render()
	_open_button.visible = _source.is_desktop() and snapshot.get("trade") is Dictionary
	_open_button.disabled = not _source.connected


func _source_unavailable(_message: String) -> void:
	_open_button.disabled = true


func _open() -> void:
	_work_dialog.hide()
	if _busy:
		status_label.text = "Waiting for trade confirmation…"
		_popup_fitted.call_deferred()
		return
	_trade = {}
	_refreshing = true
	status_label.text = "Checking the trade channel…"
	_render()
	_popup_fitted.call_deferred()
	_client.refresh_snapshot()


func _popup_fitted() -> void:
	popup_centered()
	_fit_window.call_deferred()


func _fit_window() -> void:
	if not visible:
		return
	var bounds := get_parent().get_viewport().get_visible_rect().size
	var fields := $Fields as VBoxContainer
	var scroll := $Fields/Scroll as ScrollContainer
	var content := $Fields/Scroll/Content as VBoxContainer
	# Preserve the dialog chrome and pinned feedback, but do not stretch a short
	# offer list across an otherwise empty window. Long lists still scroll.
	var chrome_height := maxf(0.0, float(size.y) - fields.size.y)
	var fixed_height := fields.get_combined_minimum_size().y - scroll.get_combined_minimum_size().y
	var body_height := maxf(scroll.get_combined_minimum_size().y, content.get_combined_minimum_size().y)
	var wanted_height := ceilf(chrome_height + fixed_height + body_height)
	size = Vector2i(int(minf(760, bounds.x - 40)), int(minf(wanted_height, minf(560, bounds.y - 60))))
	position = Vector2i((bounds - Vector2(size)) * 0.5)


func _trade_confirmation(message: String, receipt: Dictionary) -> String:
	var direction: Variant = receipt.get("direction")
	var resource: Variant = receipt.get("resource")
	var quantity: Variant = receipt.get("quantity")
	var confirmed_price: Variant = receipt.get("gold")
	if not direction in ["buy", "sell"] or not resource is String or resource.strip_edges().is_empty():
		return message
	if not (quantity is int or quantity is float) or not (confirmed_price is int or confirmed_price is float):
		return message
	if quantity <= 0 or confirmed_price <= 0 or quantity != int(quantity) or confirmed_price != int(confirmed_price):
		return message
	var action := "Bought" if direction == "buy" else "Sold"
	return "%s %s %d %s for %d Gold." % [message, action, int(quantity), resource.replace("-", " "), int(confirmed_price)]


func _on_snapshot(snapshot: Dictionary) -> void:
	if _receipt_busy and (snapshot.get("bunkerId") != _receipt_pending.get("expectedBunkerId") or snapshot.get("sessionEpoch") != _receipt_epoch):
		_receipt_stale = true
	if _refreshing and snapshot.get("command") is Dictionary:
		return
	if not _pending.is_empty() and not _pending_matches(snapshot):
		_invalidated = true
	if _busy:
		_busy = false
		var command: Variant = snapshot.get("command")
		var detail: Variant = command.get("detail") if command is Dictionary else null
		if command is Dictionary and command.get("type") == "trade-rival" and command.get("ok") == true and detail is Dictionary and detail.get("transactionId") == _pending.get("transactionId") and detail.get("offerId") == _pending.get("offerId") and not _invalidated and _pending_matches(snapshot):
			var message := str(snapshot.get("feedback", "Trade confirmed.")) if _clear_pending() else "Trade confirmed, but the saved request could not be cleared."
			status_label.text = _trade_confirmation(message, detail)
			trade_confirmed.emit()
		else:
			status_label.text = "Trade unconfirmed. Check or retry the same trade."
	elif _refreshing:
		status_label.text = "Choose an offer." if _pending.is_empty() else "A previous trade is unconfirmed. Check or retry it."
	_refreshing = false
	var trade: Variant = snapshot.get("trade")
	_trade = trade.duplicate(true) if trade is Dictionary else {}
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	_view_epoch = raw_epoch if raw_epoch is String else ""
	if _trade.is_empty():
		status_label.text = "Trade status unavailable."
	_render()


func _render() -> void:
	for child in offers_column.get_children():
		offers_column.remove_child(child)
		child.queue_free()
	var materials: Variant = _trade.get("materials", {})
	if not materials is Dictionary:
		materials = {}
	balance_label.text = "Gold %d · Spare parts %d · Medicine %d · Food %d" % [
		int(_trade.get("gold", 0)), int(materials.get("spare-parts", 0)),
		int(materials.get("medicine", 0)), int(materials.get("food", 0)),
	]
	if not _trade.is_empty() and _trade.get("active") != true:
		status_label.text = "Trade channel closed. Open the rival channel and wait for contact."
	if _pending_unreadable:
		status_label.text = "Saved trade request cannot be read. New trades are unavailable."
	elif _invalidated and not _pending.is_empty():
		status_label.text = "Trade unconfirmed. Bunker session changed; check inventory before discarding the request."
	if _receipt_note != "":
		status_label.text = _receipt_note
	var offers: Variant = _trade.get("offers", [])
	if offers is Array:
		for offer in offers:
			if not offer is Dictionary:
				continue
			var button := Button.new()
			button.custom_minimum_size.y = 48
			DialogTheme.style_teal_button(button)
			button.add_theme_color_override("font_disabled_color", Color("8da0a6"))
			var resource := str(offer.get("resource", "")).replace("-", " ").capitalize()
			var buying: bool = offer.get("direction") == "buy"
			button.text = "%s %d %s · %d Gold" % [
				"Buy" if buying else "Sell", int(offer.get("quantity", 0)), resource, int(offer.get("gold", 0)),
			]
			var affordable := int(_trade.get("gold", 0)) >= int(offer.get("gold", 0)) if buying else int(materials.get(offer.get("resource", ""), 0)) >= int(offer.get("quantity", 0))
			button.disabled = _busy or _refreshing or _pending_unreadable or not _pending.is_empty() or not _client.connected or _trade.get("active") != true or not affordable
			button.pressed.connect(_choose.bind(str(offer.get("id", ""))))
			offers_column.add_child(button)
	retry_button.visible = not _pending.is_empty()
	retry_button.disabled = _busy or _refreshing or _invalidated or not _client.connected
	if _discard_button:
		_discard_button.visible = _invalidated and not _pending.is_empty()
		_discard_button.disabled = _busy or _refreshing or _receipt_busy
	if _receipt_button:
		_receipt_button.visible = _invalidated and not _pending.is_empty() and _view_epoch != ""
		_receipt_button.disabled = _busy or _refreshing or _receipt_busy or not _client.connected
	_fit_window.call_deferred()


func _choose(offer_id: String) -> void:
	if _busy or _refreshing or _pending_unreadable or not _pending.is_empty() or not _client.connected or offer_id.is_empty():
		return
	_receipt_note = ""
	var random := Crypto.new().generate_random_bytes(16).hex_encode()
	var bunker_id: Variant = _trade.get("bunkerId")
	if not bunker_id is String or bunker_id.is_empty():
		status_label.text = "Bunker identity unavailable. Reopen to check."
		return
	_pending = {"offerId": offer_id, "transactionId": "trade_" + random, "expectedBunkerId": bunker_id}
	if _view_epoch != "":
		_pending["expectedSessionEpoch"] = _view_epoch
	var temp_path := PENDING_PATH + ".tmp"
	var file := FileAccess.open(temp_path, FileAccess.WRITE)
	if file == null:
		_pending = {}
		status_label.text = "Could not save this trade request."
		_render()
		return
	file.store_string(JSON.stringify(_pending))
	file.flush()
	var write_error := file.get_error()
	file.close()
	var target := ProjectSettings.globalize_path(PENDING_PATH)
	var temporary := ProjectSettings.globalize_path(temp_path)
	var rename_error := ERR_CANT_CREATE
	if write_error == OK and not FileAccess.file_exists(PENDING_PATH):
		rename_error = DirAccess.rename_absolute(temporary, target)
	if rename_error != OK:
		DirAccess.remove_absolute(temporary)
		_pending = {}
		_pending_unreadable = FileAccess.file_exists(PENDING_PATH)
		status_label.text = "Could not save this trade request."
		_render()
		return
	_retry()


func _retry() -> void:
	if _busy or _refreshing or _invalidated or _pending.is_empty() or not _client.connected:
		return
	if _trade.get("bunkerId") != _pending.get("expectedBunkerId") or not _pending_epoch_matches(_view_epoch):
		status_label.text = "This trade belongs to a different bunker."
		return
	_busy = true
	status_label.text = "Waiting for trade confirmation…"
	_render()
	_client.post_command("trade-rival", _pending)


func _command_failed(_message: String) -> void:
	if not _busy:
		return
	_busy = false
	if _message.contains("[session-epoch-mismatch]") or _message.contains("[trade-bunker-mismatch]"):
		_invalidated = true
	status_label.text = "Trade unconfirmed. Check or retry the same trade."
	_render()


func _connection_lost(_message: String) -> void:
	_busy = false
	_refreshing = false
	status_label.text = "Connection lost. Reopen to check the trade."
	_render()


func _snapshot_has_identity(snapshot: Dictionary) -> bool:
	var trade: Variant = snapshot.get("trade")
	return snapshot.get("bunkerId") is String or (trade is Dictionary and trade.get("bunkerId") is String)


func _pending_epoch_matches(epoch: String) -> bool:
	var saved: Variant = _pending.get("expectedSessionEpoch")
	return (saved is String and saved != "" and saved == epoch) if epoch != "" else not _pending.has("expectedSessionEpoch")


func _pending_matches(snapshot: Dictionary) -> bool:
	var trade: Variant = snapshot.get("trade")
	var id: Variant = snapshot.get("bunkerId")
	if not trade is Dictionary or trade.get("bunkerId") != _pending.get("expectedBunkerId"):
		return false
	if id != null and id != _pending.get("expectedBunkerId"):
		return false
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var epoch: String = raw_epoch if raw_epoch is String else ""
	return _pending_epoch_matches(epoch)


func _discard_pending() -> void:
	if _busy or _refreshing or _receipt_busy or not _invalidated or _pending.is_empty():
		return
	if not _clear_pending():
		status_label.text = "Could not discard the saved request. Check your inventory before trying again."
		_render()
		return
	_invalidated = false
	_receipt_note = ""
	_trade = {}
	_refreshing = true
	status_label.text = "Request discarded. Checking current inventory…"
	_render()
	_client.refresh_snapshot()


func _check_receipt() -> void:
	if _receipt_busy or _busy or _refreshing or not _invalidated or _pending.is_empty() or _view_epoch == "" or not _client.connected:
		return
	_receipt_pending = _pending.duplicate(true)
	_receipt_epoch = _view_epoch
	_receipt_stale = false
	_receipt_busy = true
	_receipt_note = "Checking the current bunker record…"
	_render()
	var url := "%s/trade-receipt?bunkerId=%s&transactionId=%s&offerId=%s" % [
		_client.base_url, str(_receipt_pending.get("expectedBunkerId", "")).uri_encode(),
		str(_receipt_pending.get("transactionId", "")).uri_encode(), str(_receipt_pending.get("offerId", "")).uri_encode(),
	]
	var error := _receipt_request.request(url)
	if error != OK:
		_receipt_busy = false
		_receipt_note = "Trade unconfirmed. Current record could not be checked."
		_render()


func _receipt_completed(result: int, code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	if not _receipt_busy:
		return
	_receipt_busy = false
	var data: Variant = JSON.parse_string(body.get_string_from_utf8())
	var receipt: Variant = data.get("receipt") if data is Dictionary else null
	var valid: bool = result == HTTPRequest.RESULT_SUCCESS and code == 200 and data is Dictionary and data.get("ok") == true \
		and not _receipt_stale and _view_epoch == _receipt_epoch and _pending == _receipt_pending \
		and data.get("sessionEpoch") == _receipt_epoch and data.get("bunkerId") == _receipt_pending.get("expectedBunkerId") \
		and data.get("transactionId") == _receipt_pending.get("transactionId") and data.get("offerId") == _receipt_pending.get("offerId")
	if not valid:
		_receipt_note = "Trade unconfirmed. Current record could not be checked."
	elif receipt is Dictionary and receipt.get("transactionId") == _receipt_pending.get("transactionId") and receipt.get("offerId") == _receipt_pending.get("offerId"):
		if _clear_pending():
			_invalidated = false
			_receipt_note = _trade_confirmation("Trade confirmed in the current bunker record.", receipt)
		else:
			_receipt_note = _trade_confirmation("Trade confirmed in the current bunker, but the saved request could not be cleared.", receipt)
		trade_confirmed.emit()
	elif receipt == null:
		_receipt_note = "No matching record in the current bunker. The earlier trade remains unconfirmed."
	else:
		_receipt_note = "Trade unconfirmed. Current record could not be checked."
	_render()


func _load_pending() -> void:
	if not FileAccess.file_exists(PENDING_PATH):
		return
	var file := FileAccess.open(PENDING_PATH, FileAccess.READ)
	if file == null:
		_pending_unreadable = true
		return
	var value: Variant = JSON.parse_string(file.get_as_text())
	if value is Dictionary and value.get("offerId") is String and value.get("transactionId") is String and value.get("expectedBunkerId") is String:
		_pending = value
	else:
		_pending_unreadable = true


func _clear_pending() -> bool:
	if FileAccess.file_exists(PENDING_PATH):
		var error := DirAccess.remove_absolute(ProjectSettings.globalize_path(PENDING_PATH))
		if error != OK:
			return false
	_pending = {}
	return true
