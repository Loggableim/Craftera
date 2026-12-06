extends AcceptDialog

signal action_confirmed

@onready var condition_label: Label = $Fields/Scroll/Content/Condition
@onready var details_label: Label = $Fields/Scroll/Content/Details
@onready var run_button: Button = $Fields/Run
@onready var repair_button: Button = $Fields/Repair
@onready var status_label: Label = $Fields/Status

var _client: Last100HostSidecarClient
var _source: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _generator: Dictionary = {}
var _tick := -1
var _pending := ""
var _refreshing := false
var _view_bunker_id := ""
var _view_identity_bound := false
var _view_session_epoch := ""
var _identity_changed := false


func bind_client(source: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_source = source
	_work_dialog = work_dialog
	get_parent().get_viewport().size_changed.connect(_schedule_fit)
	_open_button = Button.new()
	_open_button.name = "GeneratorButton"
	_open_button.text = "Generator"
	_open_button.custom_minimum_size.y = 48
	_open_button.hide()
	_work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)
	run_button.pressed.connect(_submit.bind("run-generator"))
	repair_button.pressed.connect(_submit.bind("repair-generator"))
	_source.snapshot_received.connect(_source_snapshot)
	_source.sidecar_unavailable.connect(_source_unavailable)
	_client = Last100HostSidecarClient.new()
	_client.fetch_snapshot_on_ready = false
	add_child(_client)
	_client.snapshot_received.connect(_on_snapshot)
	_client.command_failed.connect(_command_failed)
	_client.sidecar_unavailable.connect(_connection_lost)
	_source_snapshot(_source.last_snapshot)


func _source_snapshot(snapshot: Dictionary) -> void:
	if _view_identity_bound and (_snapshot_bunker_id(snapshot) != _view_bunker_id or _snapshot_epoch(snapshot) != _view_session_epoch):
		_lock_changed_bunker()
	var offered: Variant = snapshot.get("generator")
	_open_button.visible = _source.is_desktop() and offered is Dictionary and offered.get("installed") == true
	_open_button.disabled = not _source.connected


func _source_unavailable(_message: String) -> void:
	_open_button.disabled = true


func _open() -> void:
	if _open_button.disabled:
		return
	_work_dialog.hide()
	if _pending != "":
		status_label.text = "Waiting for bunker confirmation…"
		_popup_fitted.call_deferred()
		return
	_view_bunker_id = ""
	_view_session_epoch = ""
	_view_identity_bound = false
	_identity_changed = false
	_generator = {}
	_tick = -1
	_refreshing = true
	status_label.text = "Checking the generator…"
	_update_display()
	_popup_fitted.call_deferred()
	_client.refresh_snapshot()


func _schedule_fit() -> void:
	_fit_window.call_deferred()


func _popup_fitted() -> void:
	popup_centered()
	_fit_window.call_deferred()


func _fit_window() -> void:
	if not visible:
		return
	var viewport := get_parent().get_viewport().get_visible_rect().size
	var target := Vector2i(int(minf(620, viewport.x - 40)), int(minf(430, viewport.y - 60)))
	size = target
	position = Vector2i((Vector2(viewport) - Vector2(size)) * 0.5)


func _snapshot_bunker_id(snapshot: Dictionary) -> String:
	var raw: Variant = snapshot.get("bunkerId")
	return raw if raw is String else ""


func _snapshot_epoch(snapshot: Dictionary) -> String:
	var raw: Variant = snapshot.get("sessionEpoch")
	return raw if raw is String else ""


func _lock_changed_bunker() -> void:
	if _identity_changed:
		return
	var was_pending := _pending != ""
	_identity_changed = true
	_pending = ""
	_refreshing = false
	_generator = {}
	_tick = -1
	status_label.text = "Bunker changed or session changed. Action unconfirmed; close and reopen." if was_pending else "Bunker changed or session changed. Close and reopen."
	_update_display()


func _on_snapshot(snapshot: Dictionary) -> void:
	if _identity_changed:
		return
	# A late command response is not the fresh snapshot requested on reopen.
	if _refreshing and snapshot.get("command") is Dictionary:
		return
	var incoming_id := _snapshot_bunker_id(snapshot)
	var incoming_epoch := _snapshot_epoch(snapshot)
	if _view_identity_bound and (incoming_id != _view_bunker_id or incoming_epoch != _view_session_epoch):
		_lock_changed_bunker()
		return
	if not _view_identity_bound:
		_view_bunker_id = incoming_id
		_view_session_epoch = incoming_epoch
		_view_identity_bound = true
	var command: Variant = snapshot.get("command")
	if _pending != "":
		var expected := _pending
		_pending = ""
		if not command is Dictionary or command.get("type") != expected or command.get("ok") != true:
			_generator = {}
			_tick = -1
			status_label.text = "Action unconfirmed. Reopen to check the generator."
			_update_display()
			return
		var response_tick: Variant = snapshot.get("tick")
		if not (response_tick is int or response_tick is float) or response_tick < _tick or response_tick != floor(response_tick):
			_generator = {}
			_tick = -1
			status_label.text = "Action unconfirmed. Reopen to check the generator."
			_update_display()
			return
		status_label.text = "%s · %d hour(s) elapsed." % [
			str(snapshot.get("feedback", "Action confirmed.")), int(response_tick) - _tick,
		]
		action_confirmed.emit()
	elif _refreshing:
		status_label.text = "Choose an action."
	_refreshing = false
	var data: Variant = snapshot.get("generator")
	var tick: Variant = snapshot.get("tick")
	if data is Dictionary and data.get("installed") == true and (tick is int or tick is float) and tick >= 0 and tick == floor(tick):
		_generator = data.duplicate(true)
		_tick = int(tick)
	else:
		_generator = {}
		_tick = -1
		status_label.text = "Generator status unavailable. Reopen to check again."
	_update_display()


func _update_display() -> void:
	var ready := not _generator.is_empty() and _client.connected and _tick >= 0 and _pending == "" and not _refreshing
	if _generator.is_empty():
		condition_label.text = "Generator status unavailable."
		details_label.text = ""
	else:
		condition_label.text = "Condition %d / %d · %s" % [
			int(_generator.get("condition", 0)), int(_generator.get("conditionMax", 0)),
			"Operating" if _generator.get("status") == "up" else "Stopped",
		]
		details_label.text = "Run: +%d power, %d hour(s).\nRepair: %d spare parts, %d hour(s)." % [
			int(_generator.get("output", 0)), int(_generator.get("runTicks", 0)),
			int(_generator.get("repairCost", 0)), int(_generator.get("repairTicks", 0)),
		]
	run_button.disabled = not ready or _generator.get("status") != "up"
	repair_button.disabled = not ready or _generator.get("canRepair") != true
	if visible:
		_fit_window.call_deferred()


func _submit(command: String) -> void:
	if _pending != "" or _refreshing or _identity_changed or not _client.connected or _tick < 0:
		return
	if (command == "run-generator" and run_button.disabled) or (command == "repair-generator" and repair_button.disabled):
		return
	_pending = command
	status_label.text = "Waiting for bunker confirmation…"
	_update_display()
	var payload := {"expectedTick": _tick}
	if _view_bunker_id != "":
		payload["expectedBunkerId"] = _view_bunker_id
	if _view_session_epoch != "":
		payload["expectedSessionEpoch"] = _view_session_epoch
	_client.post_command(command, payload)


func _command_failed(_message: String) -> void:
	if _pending == "":
		return
	if _message.contains("[generator-bunker-mismatch]") or _message.contains("[session-epoch-mismatch]"):
		_lock_changed_bunker()
		return
	_pending = ""
	_generator = {}
	_tick = -1
	status_label.text = "Action unconfirmed. Reopen to check the generator."
	_update_display()


func _connection_lost(_message: String) -> void:
	if _identity_changed:
		return
	_pending = ""
	_refreshing = false
	_generator = {}
	_tick = -1
	status_label.text = "Connection lost. Reopen to check the generator."
	_update_display()
