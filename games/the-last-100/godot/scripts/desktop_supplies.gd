extends AcceptDialog

signal action_confirmed

@onready var overview: Label = $Fields/Scroll/Body/Overview
@onready var stations_label: Label = $Fields/Scroll/Body/Stations
@onready var last_day: Label = $Fields/Scroll/Body/LastDay
@onready var water_upgrade: Button = $Fields/Scroll/Body/WaterUpgrade
@onready var food_upgrade: Button = $Fields/Scroll/Body/FoodUpgrade
@onready var toggle: Button = $Fields/Toggle
@onready var status: Label = $Fields/Status

var _source: Last100HostSidecarClient
var _client: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _supplies: Dictionary = {}
var _stocks: Dictionary = {}
var _materials: Dictionary = {}
var _pending := false
var _pending_kind := ""
var _pending_room := ""
var _pending_level := 0
var _pending_next_level := 0
var _pending_next_slots := 0
var _pending_cost: Dictionary = {}
var _desired := false
var _refreshing := false
var _last_day_text := "LAST DAY · no confirmed report in this session."
var _receipt_bunker_id := ""
var _receipt_epoch := ""
var _view_bunker_id := ""
var _view_session_epoch := ""
var _view_bound := false
var _identity_changed := false
var _unconfirmed := false


func _ready() -> void:
	apply_teal_dialog_theme(self, [overview, last_day, stations_label, status], [toggle, water_upgrade, food_upgrade, get_ok_button()])
	last_day.add_theme_color_override("font_color", Color("8fe0ce"))


static func style_teal_button(button: Button) -> void:
	if button == null:
		return
	var specs := {
		"normal": ["29454d", "57898a"],
		"hover": ["345761", "6ea8a9"],
		"pressed": ["233b42", "57898a"],
		"disabled": ["1e2d34", "3b4f56"],
	}
	for state in specs:
		var style := StyleBoxFlat.new()
		style.bg_color = Color(specs[state][0])
		style.border_color = Color(specs[state][1])
		style.set_border_width_all(1)
		style.set_corner_radius_all(5)
		style.set_content_margin_all(8)
		button.add_theme_stylebox_override(state, style)
	for color_name in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(color_name, Color("eef8f7"))
	button.add_theme_color_override("font_disabled_color", Color("8da0a6"))


static func apply_teal_dialog_theme(dialog: AcceptDialog, labels: Array = [], buttons: Array = []) -> void:
	if dialog == null:
		return
	var panel := StyleBoxFlat.new()
	panel.bg_color = Color("18252e")
	panel.border_color = Color("52717b")
	panel.set_border_width_all(1)
	panel.set_corner_radius_all(8)
	panel.set_content_margin_all(18)
	dialog.add_theme_stylebox_override("panel", panel)
	for label in labels:
		if label is Control:
			label.add_theme_color_override("font_color", Color("e4edf0"))
	for button in buttons:
		if button is Button:
			style_teal_button(button)


func bind_client(source: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_source = source
	_work_dialog = work_dialog
	if not get_parent().get_viewport().size_changed.is_connected(_fit_window):
		get_parent().get_viewport().size_changed.connect(_fit_window)
	_open_button = Button.new()
	_open_button.name = "DailySuppliesButton"
	_open_button.text = "Daily supplies"
	_open_button.custom_minimum_size = Vector2(48, 48)
	_open_button.hide()
	_work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)
	toggle.pressed.connect(_submit)
	water_upgrade.pressed.connect(_submit_upgrade.bind("water"))
	food_upgrade.pressed.connect(_submit_upgrade.bind("food"))
	_source.snapshot_received.connect(_source_snapshot)
	_source.sidecar_unavailable.connect(_source_unavailable)
	_client = Last100HostSidecarClient.new()
	_client.fetch_snapshot_on_ready = false
	add_child(_client)
	_client.snapshot_received.connect(_on_snapshot)
	_client.command_failed.connect(_command_failed)
	_client.sidecar_unavailable.connect(_connection_lost)
	_source_snapshot(_source.last_snapshot)


func _valid_view(value: Variant) -> bool:
	return value is Dictionary and value.get("enabled") is bool and _amount(value.get("upkeep")) >= 0 and value.get("stations") is Array


func _amount(value: Variant) -> int:
	if (value is int or value is float) and is_finite(float(value)) and float(value) >= 0 and float(value) == floor(float(value)):
		return int(value)
	return -1


func _apply_saved_day(snapshot: Dictionary) -> bool:
	var supplies: Variant = snapshot.get("supplies")
	if not supplies is Dictionary or not supplies.has("lastDay"):
		return false # Older sidecars retain the in-session command receipt.
	if _view_bound and (visible or _pending) and (_snapshot_id(snapshot) != _view_bunker_id or _snapshot_epoch(snapshot) != _view_session_epoch):
		return true
	_last_day_text = "LAST DAY · no confirmed report in this session."
	var receipt: Variant = supplies.lastDay
	if receipt is Dictionary and receipt.size() == 4 and _amount(receipt.get("day")) >= 0 and _amount(receipt.get("tick")) >= 0 and _amount(receipt.get("tick")) <= _amount(snapshot.get("tick")) and int(receipt.tick) % 24 == 0 and int(receipt.day) == int(receipt.tick) / 24 and receipt.get("shifts") is Array and receipt.has("powerDispatch"):
		var descriptions: PackedStringArray = []
		var seen: Array[String] = []
		var valid: bool = receipt.shifts.size() <= 2
		for shift: Variant in receipt.shifts:
			if not shift is Dictionary or shift.size() != 3 or str(shift.get("resource", "")) not in ["water", "food"] or str(shift.get("resource", "")) in seen or _amount(shift.get("produced")) < 0 or _amount(shift.get("powerSpent")) < 0:
				valid = false
				break
			seen.append(str(shift.resource))
			descriptions.append("%s +%d (power −%d)" % [str(shift.resource).capitalize(), int(shift.produced), int(shift.powerSpent)])
		var dispatch: Variant = receipt.powerDispatch
		if dispatch != null and (not dispatch is Dictionary or dispatch.size() != 3 or _amount(dispatch.get("potentialPower")) < 0 or _amount(dispatch.get("fuelCost")) < 0 or _amount(dispatch.get("wear")) < 0):
			valid = false
		if valid:
			_last_day_text = "LAST DAY · confirmed: " + (", ".join(descriptions) if not descriptions.is_empty() else "no supply production reported")
			if dispatch == null:
				_last_day_text += "\nGenerator did not run during the last advance."
			else:
				_last_day_text += "\nGenerator ran: +%d power, %d fuel used, %d condition used." % [int(dispatch.potentialPower), int(dispatch.fuelCost), int(dispatch.wear)]
			_receipt_bunker_id = _snapshot_id(snapshot)
			_receipt_epoch = _snapshot_epoch(snapshot)
	if last_day:
		last_day.text = _last_day_text
	return true


func _source_snapshot(snapshot: Dictionary) -> void:
	var incoming_id := _snapshot_id(snapshot)
	var incoming_epoch := _snapshot_epoch(snapshot)
	if _receipt_bunker_id != "" and (incoming_id != _receipt_bunker_id or incoming_epoch != _receipt_epoch):
		_last_day_text = "LAST DAY · no confirmed report in this session."
		_receipt_bunker_id = ""
		_receipt_epoch = ""
	if _view_bound and (visible or _pending) and (_snapshot_id(snapshot) != _view_bunker_id or _snapshot_epoch(snapshot) != _view_session_epoch):
		_lock_changed_session()
	_open_button.visible = _source.is_desktop() and _valid_view(snapshot.get("supplies"))
	_open_button.disabled = not _source.connected
	var has_saved_day := _apply_saved_day(snapshot)
	var command: Variant = snapshot.get("command")
	if not has_saved_day and command is Dictionary and command.get("type") == "advance" and command.get("ok") == true:
		var detail: Variant = command.get("detail")
		if detail is Dictionary and int(detail.get("daysApplied", 0)) > 0 and detail.get("supplyShifts") is Array:
			var descriptions: PackedStringArray = []
			for shift in detail.supplyShifts:
				if shift is Dictionary and str(shift.get("resource", "")) in ["water", "food"] and _amount(shift.get("produced")) >= 0 and _amount(shift.get("powerSpent")) >= 0:
					descriptions.append("%s +%d (power −%d)" % [str(shift.resource).capitalize(), int(shift.produced), int(shift.powerSpent)])
			_receipt_bunker_id = incoming_id
			_receipt_epoch = incoming_epoch
			_last_day_text = "LAST DAY · confirmed: " + (", ".join(descriptions) if not descriptions.is_empty() else "no supply production reported")
			if detail.has("powerDispatch"):
				var actual: Variant = detail.powerDispatch
				if actual == null:
					_last_day_text += "\nGenerator did not run during the last advance."
				elif actual is Dictionary and actual.get("ready") == true and _amount(actual.get("potentialPower")) >= 0 and _amount(actual.get("fuelCost")) >= 0 and _amount(actual.get("wear")) >= 0:
					_last_day_text += "\nGenerator ran: +%d power, %d fuel used, %d condition used." % [int(actual.potentialPower), int(actual.fuelCost), int(actual.wear)]
				else:
					_last_day_text += "\nGenerator result unavailable."
			if last_day:
				last_day.text = _last_day_text


func _source_unavailable(_message: String) -> void:
	_open_button.disabled = true
	if visible:
		_connection_lost(_message)


func _open() -> void:
	if _open_button.disabled or not _open_button.visible:
		return
	_work_dialog.hide()
	if _pending:
		status.text = "Waiting for bunker confirmation…"
		_popup_fitted.call_deferred()
		return
	_view_bound = false
	_view_bunker_id = ""
	_view_session_epoch = ""
	_identity_changed = false
	_unconfirmed = false
	_supplies = {}
	_stocks = {}
	_refreshing = true
	status.text = "Checking supply stations…"
	_update_display()
	_popup_fitted.call_deferred()
	_client.refresh_snapshot()


func _popup_fitted() -> void:
	popup_centered()
	_fit_window.call_deferred()


func _fit_window() -> void:
	if not visible:
		return
	var bounds := get_parent().get_viewport().get_visible_rect().size
	# canvas_items scales logical controls with the window. Keep the prices and
	# their actions readable at small desktop resolutions as well.
	var physical_height := float(get_parent().get_viewport().get_window().size.y)
	var scale := maxf(physical_height / bounds.y, 0.01)
	var font_size := maxi(16, ceili(13.0 / scale))
	var button_height := maxf(48.0, ceilf(48.0 / scale))
	for control in [overview, stations_label, last_day, water_upgrade, food_upgrade, toggle, status, get_ok_button()]:
		control.add_theme_font_size_override("font_size", font_size)
	for button in [water_upgrade, food_upgrade, toggle, get_ok_button()]:
		button.custom_minimum_size.y = button_height
	size = Vector2i(int(minf(760, bounds.x - 40)), int(minf(560, bounds.y - 60)))
	position = Vector2i((bounds - Vector2(size)) * 0.5)


func _on_snapshot(snapshot: Dictionary) -> void:
	if _identity_changed:
		return
	# Ignore a late command response while waiting for the fresh reopen snapshot.
	if _refreshing and snapshot.get("command") is Dictionary:
		return
	var incoming_id := _snapshot_id(snapshot)
	var incoming_epoch := _snapshot_epoch(snapshot)
	if _view_bound and (incoming_id != _view_bunker_id or incoming_epoch != _view_session_epoch):
		_lock_changed_session()
		return
	if not _view_bound:
		_view_bunker_id = incoming_id
		_view_session_epoch = incoming_epoch
		_view_bound = true
	_apply_saved_day(snapshot)
	var command: Variant = snapshot.get("command")
	if _pending:
		_pending = false
		var detail: Variant = command.get("detail") if command is Dictionary else null
		var confirmed := false
		if command is Dictionary and command.get("ok") == true and detail is Dictionary and _valid_view(snapshot.get("supplies")):
			if _pending_kind == "configure":
				confirmed = command.get("type") == "configure-supply-shifts" and detail.get("enabled") == _desired and snapshot.supplies.enabled == _desired
			elif _pending_kind == "upgrade":
				var station := _find_station(snapshot.supplies, _pending_room)
				confirmed = command.get("type") == "upgrade-supply" and detail.get("roomId") == _pending_room and _amount(detail.get("level")) == _pending_next_level and detail.get("appliedToKernel") == true and _costs_match(detail.get("cost"), _pending_cost) and _amount(station.get("level")) == _pending_next_level and _amount(station.get("slots")) == _pending_next_slots
		if not confirmed:
			_supplies = {}
			_stocks = {}
			_materials = {}
			status.text = "Change unconfirmed. Reopen to check the bunker."
			_update_display()
			return
		status.text = ("Station upgraded to level %d." % _pending_next_level) if _pending_kind == "upgrade" else ("Daily supplies enabled." if _desired else "Daily supplies paused.")
		_pending_kind = ""
		action_confirmed.emit()
	elif _refreshing:
		status.text = "Choose whether daily supply shifts should run."
	_refreshing = false
	if _valid_view(snapshot.get("supplies")):
		_supplies = snapshot.supplies.duplicate(true)
		var materials: Variant = snapshot.get("materials")
		_materials = (materials as Dictionary).duplicate(true) if materials is Dictionary else {}
		var hud: Variant = snapshot.get("hud")
		var resources: Variant = hud.get("resources") if hud is Dictionary else null
		_stocks = {}
		for key in ["food", "water", "power"]:
			var material := _amount(materials.get(key)) if materials is Dictionary else -1
			var hud_value := _amount(resources.get(key)) if resources is Dictionary else -1
			# Conflicting or absent data is unknown, never silently zero.
			_stocks[key] = -1 if material >= 0 and hud_value >= 0 and material != hud_value else (material if material >= 0 else hud_value)
	else:
		_supplies = {}
		_stocks = {}
		status.text = "Supply status unavailable. Reopen to check again."
	_update_display()
	if visible:
		_fit_window.call_deferred()


func _snapshot_id(snapshot: Dictionary) -> String:
	var raw: Variant = snapshot.get("bunkerId")
	return raw if raw is String else ""


func _snapshot_epoch(snapshot: Dictionary) -> String:
	var raw: Variant = snapshot.get("sessionEpoch")
	return raw if raw is String else ""


func _lock_changed_session() -> void:
	if _identity_changed:
		return
	var was_pending := _pending or _unconfirmed
	_identity_changed = true
	_pending = false
	_refreshing = false
	_supplies = {}
	_stocks = {}
	_materials = {}
	status.text = "Bunker changed or session changed. Change unconfirmed; close and reopen." if was_pending else "Bunker changed or session changed. Close and reopen."
	_update_display()


func _stock_text(key: String) -> String:
	var value := int(_stocks.get(key, -1))
	return str(value) if value >= 0 else "unknown"


func _update_display() -> void:
	var ready := not _supplies.is_empty() and _client != null and _client.connected and not _pending and not _refreshing and not _identity_changed
	toggle.disabled = not ready
	water_upgrade.hide()
	food_upgrade.hide()
	last_day.text = _last_day_text
	if _supplies.is_empty():
		water_upgrade.disabled = true
		food_upgrade.disabled = true
		overview.text = "Supply status unavailable."
		stations_label.text = ""
		return
	var enabled: bool = _supplies.enabled
	var upkeep := int(_supplies.upkeep)
	overview.text = "STOCKS · Food %s · Water %s · Power %s\nDaily shifts: %s · Crew needs %d food and %d water per day." % [_stock_text("food"), _stock_text("water"), _stock_text("power"), "ON" if enabled else "OFF", upkeep, upkeep]
	toggle.text = "Pause daily shifts" if enabled else "Enable daily shifts"
	var power := int(_stocks.get("power", -1))
	var generator_note := ""
	if _supplies.has("powerDispatch"):
		var dispatch: Variant = _supplies.powerDispatch
		if not dispatch is Dictionary or not dispatch.get("ready") is bool or _amount(dispatch.get("powerDemand")) < 0 or _amount(dispatch.get("powerReserve")) < 0 or _amount(dispatch.get("potentialPower")) < 0 or _amount(dispatch.get("fuelCost")) < 0 or _amount(dispatch.get("wear")) < 0:
			generator_note = "Generator forecast: unavailable."
			power = -1
		elif dispatch.ready and enabled and dispatch.get("reason") == null and int(dispatch.powerDemand) > int(dispatch.powerReserve) and power == int(dispatch.powerReserve):
			generator_note = "Generator forecast: if conditions hold, automatic +%d power for %d fuel and %d condition at day change." % [int(dispatch.potentialPower), int(dispatch.fuelCost), int(dispatch.wear)]
			power += int(dispatch.potentialPower)
		elif dispatch.ready:
			generator_note = "Generator forecast: unavailable; bunker power data does not agree."
			power = -1
		else:
			var reasons := {"no-demand": "no active demand", "reserve-sufficient": "reserve covers demand; fuel stays unused", "generator-missing": "generator unavailable", "generator-down": "generator needs repair", "operator-unavailable": "no living generator operator", "operator-not-seated": "operator not at the generator", "post-holder-dead": "generator post needs attention", "utility-dark": "generator utilities unavailable", "insufficient-fuel": "not enough fuel"}
			generator_note = "Generator forecast: no run (%s)." % str(reasons.get(str(dispatch.get("reason", "")), "reason unavailable"))
	var lines: PackedStringArray = []
	var forecast: PackedStringArray = []
	# Host resolves water first, then food; do not promise future output.
	for resource in ["water", "food"]:
		var station: Dictionary = {}
		for candidate in _supplies.stations:
			if candidate is Dictionary and candidate.get("resource") == resource:
				station = candidate
				break
		var label := "Water treatment" if resource == "water" else "Hydroponics"
		if station.is_empty() or not station.get("built") is bool or not station.get("staffed") is bool or _amount(station.get("output")) < 0 or _amount(station.get("power")) < 0:
			lines.append("%s: status unavailable." % label)
			forecast.append("%s unknown" % resource.capitalize())
			# An unknown water shift could consume power before the food shift.
			if resource == "water":
				power = -1
			continue
		var output := int(station.output)
		var cost := int(station.power)
		var workers := _amount(station.get("workers"))
		var slots := _amount(station.get("slots"))
		var level := _amount(station.get("level"))
		var upgraded_view := level >= 1 and slots >= 1 and workers >= 0 and workers <= slots
		if not upgraded_view:
			workers = 1 if station.staffed else 0
		else:
			_configure_upgrade_button(water_upgrade if resource == "water" else food_upgrade, station, ready)
		var reason := ""
		var powered_workers := -1
		if not station.built:
			reason = "room not built"
			powered_workers = 0
		elif not station.staffed:
			reason = "no living worker assigned"
			powered_workers = 0
		elif power < 0:
			reason = "current power unknown"
		elif cost <= 0:
			reason = "power requirement unavailable"
		elif power < cost:
			reason = "not enough current power"
			powered_workers = 0
		else:
			powered_workers = mini(workers, int(floor(float(power) / float(cost))))
			power -= powered_workers * cost
			reason = ("forecast supplied" if enabled and _supplies.has("powerDispatch") else ("currently supplied" if enabled else "ready if shifts are enabled")) + " · %d/%d workers have power" % [powered_workers, workers]
		if not enabled:
			forecast.append("%s paused" % resource.capitalize())
		elif powered_workers < 0:
			forecast.append("%s unknown" % resource.capitalize())
		else:
			forecast.append("%s +%d / −%d power" % [resource.capitalize(), powered_workers * output, powered_workers * cost])
		var capacity_output := output * workers
		var coverage := " · staffed output below daily need by %d" % (upkeep - capacity_output) if upkeep > capacity_output else ""
		if powered_workers >= 0 and powered_workers < workers and upkeep > powered_workers * output:
			coverage += (" · at forecast power, short by %d" if enabled and _supplies.has("powerDispatch") else " · at current power (if enabled), short by %d") % (upkeep - powered_workers * output)
		var staffing := "built" if station.built else "not built"
		staffing += ", staffed" if station.staffed else ", no living worker assigned"
		if upgraded_view:
			staffing += " · level %d · workers %d/%d" % [level, workers, slots]
		lines.append("%s: %s · %s · %d per worker, %d power per worker%s." % [label, staffing, reason, output, cost, coverage])
	overview.text += "\nNEXT DAY · estimate: " + " · ".join(forecast)
	if not generator_note.is_empty():
		lines.append(generator_note)
	_append_salvage(lines, enabled, power)
	lines.append("Water has power priority, then hydroponics. Shifts run at the day change.")
	stations_label.text = "\n".join(lines)


func _append_salvage(lines: PackedStringArray, enabled: bool, power: int) -> void:
	var shift: Variant = _supplies.get("salvage")
	if not shift is Dictionary or shift.get("built") != true:
		return
	var slots := _amount(shift.get("slots"))
	var workers := _amount(shift.get("workers"))
	var cost := _amount(shift.get("power"))
	var metal := _amount(shift.get("metal"))
	var materials := _amount(shift.get("constructionMaterial"))
	if slots < 1 or workers < 0 or workers > slots or cost < 1 or metal < 1 or materials < 1:
		lines.append("Storage salvage: status unavailable.")
		return
	var staffing := "workers %d/%d" % [workers, slots]
	var forecast := "shifts paused"
	if enabled:
		forecast = "power unknown" if power < 0 else "%d/%d may have power after supplies" % [mini(workers, int(float(power) / cost)), workers]
	lines.append("Storage salvage: %s · %s. Each worker brings %d metal and %d construction material for %d power." % [staffing, forecast, metal, materials, cost])
	var receipt: Variant = shift.get("lastShift")
	if receipt is Dictionary and _amount(receipt.get("day")) >= 0 and _amount(receipt.get("metal")) > 0 and _amount(receipt.get("constructionMaterial")) > 0 and _amount(receipt.get("powerSpent")) > 0:
		lines.append("Last salvage · Day %d: +%d metal, +%d construction material, −%d power." % [int(receipt.day), int(receipt.metal), int(receipt.constructionMaterial), int(receipt.powerSpent)])


func _submit() -> void:
	if toggle.disabled or _pending or _refreshing or not _client.connected:
		return
	_desired = not bool(_supplies.enabled)
	_pending = true
	_pending_kind = "configure"
	status.text = "Waiting for bunker confirmation…"
	_update_display()
	var payload := {"enabled": _desired}
	if _view_session_epoch != "":
		payload["expectedSessionEpoch"] = _view_session_epoch
	_client.post_command("configure-supply-shifts", payload)


func _find_station(view: Dictionary, room_id: String) -> Dictionary:
	var rows: Variant = view.get("stations")
	if rows is Array:
		for row in rows:
			if row is Dictionary and row.get("roomId") == room_id:
				return row
	return {}


func _costs_match(raw: Variant, expected: Dictionary) -> bool:
	if not raw is Dictionary or (raw as Dictionary).size() != expected.size():
		return false
	for key in expected:
		if not raw.has(key) or _amount(raw[key]) != _amount(expected[key]) or _amount(raw[key]) < 0:
			return false
	return true


func _configure_upgrade_button(button: Button, station: Dictionary, ready: bool) -> void:
	if not station.has("nextUpgrade"):
		return # older host: do not advertise upgrades
	var upgrade: Variant = station.nextUpgrade
	button.visible = true
	var name := "Water treatment" if station.get("resource") == "water" else "Hydroponics"
	if upgrade == null:
		button.text = "%s · maximum level" % name
		button.disabled = true
		return
	if not upgrade is Dictionary or _amount(upgrade.get("level")) != _amount(station.get("level")) + 1 or _amount(upgrade.get("slots")) <= _amount(station.get("slots")) or not upgrade.get("cost") is Dictionary or not upgrade.get("affordable") is bool:
		button.text = "%s · upgrade details unavailable" % name
		button.disabled = true
		return
	var costs: PackedStringArray = []
	for key in upgrade.cost:
		var amount := _amount(upgrade.cost[key])
		if amount < 0:
			button.text = "%s · upgrade details unavailable" % name
			button.disabled = true
			return
		var display := "building material" if str(key) == "construction-material" else str(key).replace("-", " ")
		var have := _amount(_materials.get(key))
		costs.append("%d %s (have %s)" % [amount, display, str(have) if have >= 0 else "?"])
	if costs.is_empty():
		button.text = "%s · upgrade details unavailable" % name
		button.disabled = true
		return
	button.text = "%s → level %d (%d slots): %s" % [name, int(upgrade.level), int(upgrade.slots), ", ".join(costs)]
	button.disabled = not ready or not bool(station.get("built", false)) or not bool(upgrade.affordable)
	button.tooltip_text = "Build the room first." if not bool(station.get("built", false)) else ("Not enough materials." if not upgrade.affordable else "Spend the listed materials to add work slots.")


func _submit_upgrade(resource: String) -> void:
	var button := water_upgrade if resource == "water" else food_upgrade
	if button.disabled or _pending or _refreshing or not _client.connected:
		return
	var station: Dictionary = {}
	for row in _supplies.get("stations", []):
		if row is Dictionary and row.get("resource") == resource:
			station = row
			break
	if station.is_empty() or not station.get("nextUpgrade") is Dictionary:
		return
	_pending_kind = "upgrade"
	_pending_room = str(station.get("roomId", ""))
	_pending_level = int(station.level)
	_pending_next_level = int(station.nextUpgrade.level)
	_pending_next_slots = int(station.nextUpgrade.slots)
	_pending_cost = (station.nextUpgrade.cost as Dictionary).duplicate(true)
	_pending = true
	status.text = "Waiting for bunker confirmation…"
	_update_display()
	var payload := {"roomId": _pending_room, "expectedLevel": _pending_level}
	if _view_session_epoch != "":
		payload["expectedSessionEpoch"] = _view_session_epoch
	_client.post_command("upgrade-supply", payload)


func _command_failed(_message: String) -> void:
	if not _pending:
		return
	if _message.contains("[session-epoch-mismatch]"):
		_lock_changed_session()
		return
	_pending = false
	_unconfirmed = true
	_supplies = {}
	_stocks = {}
	status.text = "Change unconfirmed. Reopen to check the bunker."
	_update_display()


func _connection_lost(_message: String) -> void:
	if _identity_changed:
		return
	_unconfirmed = _unconfirmed or _pending
	_pending = false
	_refreshing = false
	_supplies = {}
	_stocks = {}
	status.text = "Connection lost. Reopen to check the bunker."
	_update_display()
