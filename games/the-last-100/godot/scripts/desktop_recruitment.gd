extends AcceptDialog

const DialogTheme := preload("res://scripts/desktop_supplies.gd")

@onready var status: Label = $Fields/Status
@onready var refresh: Button = $Fields/Refresh
@onready var _buttons: Array[Button] = [$Fields/InviteOne, $Fields/InviteTwo, $Fields/InviteThree]
@onready var _details: Array[Label] = [$Fields/OneDetail, $Fields/TwoDetail, $Fields/ThreeDetail]

var _client: Node
var _launcher: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _bunker_id := ""
var _view_epoch := ""
var _view_bound := false
var _identity_changed := false
var _refreshing := false
var _unconfirmed := false
var _pending_group := 0

func _ready() -> void:
	DialogTheme.apply_teal_dialog_theme(self, [status] + _details, _buttons + [refresh, get_ok_button()])
	refresh.pressed.connect(_refresh)
	for index in _buttons.size():
		_buttons[index].pressed.connect(_invite.bind(index + 1))

func bind_client(launcher: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_launcher = launcher
	_work_dialog = work_dialog
	_open_button = Button.new()
	_open_button.name = "InviteTravelers"
	_open_button.text = "Invite travelers"
	_open_button.custom_minimum_size.y = 40
	_work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)

	var client := Last100HostSidecarClient.new()
	client.name = "RecruitmentClient"
	client.fetch_snapshot_on_ready = false
	client.base_url = launcher.base_url
	add_child(client)
	_client = client
	client.snapshot_received.connect(_sync)
	client.command_failed.connect(_failed)
	client.sidecar_unavailable.connect(_failed)
	launcher.snapshot_received.connect(_launcher_sync)
	launcher.sidecar_unavailable.connect(_launcher_failed)
	_launcher_sync(launcher.last_snapshot)

func _launcher_sync(snapshot: Dictionary) -> void:
	_open_button.visible = _launcher.is_desktop()
	_open_button.disabled = not _launcher.connected or not (snapshot.get("recruitment") is Dictionary)
	_open_button.tooltip_text = "Requires a connected desktop bunker." if _open_button.disabled else ""
	if (visible or _pending_group != 0) and (_bunker_id != _id(snapshot) or (_view_bound and _view_epoch != _epoch(snapshot))):
		_show_bunker_changed()

func _launcher_failed(_message: String) -> void:
	_open_button.disabled = true

func _id(snapshot: Dictionary) -> String:
	var bunker: Variant = snapshot.get("bunkerId")
	return bunker if bunker is String else ""

func _epoch(snapshot: Dictionary) -> String:
	var value: Variant = snapshot.get("sessionEpoch")
	return value if value is String else ""

func _open() -> void:
	_work_dialog.hide()
	if _pending_group != 0:
		status.text = "Waiting for bunker confirmation…"
		_lock_options("Waiting for the bunker to confirm.")
		popup_centered.call_deferred(Vector2i(460, 350))
		return
	_bunker_id = _id(_launcher.last_snapshot)
	_view_epoch = ""
	_view_bound = false
	_identity_changed = false
	_unconfirmed = false
	popup_centered.call_deferred(Vector2i(460, 350))
	_refresh()

func _lock_options(message: String) -> void:
	for index in _buttons.size():
		_buttons[index].disabled = true
		_details[index].text = message

func _refresh() -> void:
	if not _client or not _client.is_desktop() or _pending_group != 0 or _identity_changed:
		return
	if _launcher:
		_client.base_url = _launcher.base_url
	refresh.disabled = true
	_refreshing = true
	status.text = "Checking invitation options…"
	_lock_options("Waiting for bunker status.")
	_client.refresh_snapshot()

func _show_bunker_changed() -> void:
	var was_pending := _pending_group != 0 or _unconfirmed
	_identity_changed = true
	_pending_group = 0
	_refreshing = false
	refresh.disabled = true
	status.text = "Bunker changed or session changed. Invitation unconfirmed. Close and reopen." if was_pending else "Bunker changed or session changed. Close and reopen to view invitation options."
	_lock_options("Close and reopen.")

func _sync(snapshot: Dictionary) -> void:
	if _identity_changed:
		return
	if _refreshing and snapshot.get("command") is Dictionary:
		return
	var incoming_epoch := _epoch(snapshot)
	if _bunker_id != _id(snapshot) or (_view_bound and incoming_epoch != _view_epoch):
		_show_bunker_changed()
		return
	if not _view_bound:
		_view_epoch = incoming_epoch
		_view_bound = true
	_refreshing = false
	var requested := _pending_group
	_pending_group = 0
	refresh.disabled = false
	if _bunker_id != _id(snapshot):
		_show_bunker_changed()
		return
	var recruitment: Variant = snapshot.get("recruitment")
	if _bunker_id.is_empty() or not (recruitment is Dictionary) or recruitment.get("bunkerId") != _bunker_id:
		status.text = "Invitation options are unavailable for this bunker."
		_lock_options("Unavailable.")
		return
	var pending: Variant = snapshot.get("pendingEvent")
	var travelers_waiting: bool = pending is Dictionary and pending.get("eventId") == "event.refugee-at-door"
	if requested > 0:
		var command: Variant = snapshot.get("command")
		var detail: Variant = command.get("detail") if command is Dictionary and command.get("type") == "invite-travelers" else null
		if not travelers_waiting or not (detail is Dictionary) or int(detail.get("groupSize", 0)) != requested \
			or str(detail.get("occurrenceId", "")).is_empty() or detail.get("occurrenceId") != pending.get("occurrenceId"):
			status.text = "Invitation could not be confirmed. Refresh options before trying again."
			_lock_options("Refresh required.")
			return
		status.text = "Invitation confirmed. Open Incident in the bunker to decide whether to admit the travelers."
	else:
		status.text = "Travelers are waiting. Open Incident in the bunker to decide whether to admit them." \
			if travelers_waiting else "Choose how many travelers to invite."
	if travelers_waiting and _launcher:
		_launcher.refresh_snapshot()
	_show_options(recruitment.get("options"), travelers_waiting)

func _show_options(options: Variant, travelers_waiting: bool) -> void:
	_lock_options("No option returned by the host.")
	if not (options is Array):
		return
	for option: Variant in options:
		if not (option is Dictionary):
			continue
		var group_size: int = int(option.get("groupSize", 0))
		if group_size < 1 or group_size > _buttons.size():
			continue
		var index := group_size - 1
		var supplies: Variant = option.get("requiredSupplies")
		if option.get("available") == true and supplies is Dictionary and not travelers_waiting:
			_buttons[index].disabled = not _client.connected
			_details[index].text = "First full day: %d food and %d water in stock." % [int(supplies.get("food", 0)), int(supplies.get("water", 0))]
		else:
			_details[index].text = _humanize_room_ids(str(option.get("reason", "Resolve the current arrival first." if travelers_waiting else "Unavailable.")))


func _humanize_room_ids(text: String) -> String:
	var out := text
	var idx := out.find("room.")
	while idx != -1:
		var end := idx + 5
		while end < out.length():
			var code := out.unicode_at(end)
			var is_slug := (code >= 97 and code <= 122) or (code >= 48 and code <= 57) or code == 45
			if not is_slug:
				break
			end += 1
		var raw_id := out.substr(idx, end - idx)
		var label := raw_id.trim_prefix("room.").replace("-", " ").capitalize()
		out = out.substr(0, idx) + label + out.substr(end)
		idx = out.find("room.", idx + label.length())
	return out

func _invite(group_size: int) -> void:
	if _buttons[group_size - 1].disabled or _pending_group != 0 or not _client or not _client.connected:
		return
	_pending_group = group_size
	refresh.disabled = true
	status.text = "Sending invitation…"
	_lock_options("Waiting for the bunker to confirm.")
	var payload := {"expectedBunkerId": _bunker_id, "groupSize": group_size}
	if _view_epoch != "":
		payload["expectedSessionEpoch"] = _view_epoch
	_client.post_command("invite-travelers", payload)

func _failed(message: String) -> void:
	if _pending_group != 0 and (message.contains("[session-epoch-mismatch]") or message.contains("[recruitment-bunker-mismatch]")):
		_show_bunker_changed()
		return
	_unconfirmed = _unconfirmed or _pending_group != 0
	_pending_group = 0
	_refreshing = false
	refresh.disabled = false
	status.text = ("Invitation unconfirmed. " if _unconfirmed else "") + message + "\nRefresh options to check the bunker state."
	_lock_options("Refresh required.")
