extends CanvasLayer
## godot-presentation Slice A shell.
## Prefers the desktop localhost sidecar when available, else the file bridge
## plus a local presentation clock (Pause / 1x reload file or embedded JSON).
## Advance / Accept crew hit Node on 127.0.0.1 when the sidecar is up.
## Android cannot run the sidecar.

const FILE_FALLBACK := "File bridge only. Desktop sidecar not connected. Android cannot run the sidecar."
const NODE_STUB := "JS bridge missing. Node was not called. Showing the checked-in report only."
const PRESENTATION_CLOCK := "Presentation clock. Pause/1x reload file or embedded snapshot. Not the kernel."
const TRAINING_DIALOG_PATH := "res://scenes/desktop_training.tscn"
const GENERATOR_DIALOG_PATH := "res://scenes/desktop_generator.tscn"
const SUPPLIES_DIALOG_PATH := "res://scenes/desktop_supplies.tscn"
const BENCHMARK_DIALOG_PATH := "res://scenes/desktop_benchmark.tscn"
const RECRUITMENT_DIALOG_PATH := "res://scenes/desktop_recruitment.tscn"
const TRADE_DIALOG_PATH := "res://scenes/desktop_trade.tscn"
const DESKTOP_DIALOG_CONFIG := {
	"training": {"path": TRAINING_DIALOG_PATH, "button": "TeachElectrical", "text": "Build the classroom to teach Electrical", "min_size": Vector2(0, 40), "signal": ""},
	"generator": {"path": GENERATOR_DIALOG_PATH, "button": "GeneratorButton", "text": "Generator", "min_size": Vector2(0, 48), "signal": "action_confirmed"},
	"supplies": {"path": SUPPLIES_DIALOG_PATH, "button": "DailySuppliesButton", "text": "Daily supplies", "min_size": Vector2(48, 48), "signal": "action_confirmed"},
	"benchmark": {"path": BENCHMARK_DIALOG_PATH, "button": "SurvivalBenchmark", "text": "Survival benchmark", "min_size": Vector2(0, 40), "signal": ""},
	"recruitment": {"path": RECRUITMENT_DIALOG_PATH, "button": "InviteTravelers", "text": "Invite travelers", "min_size": Vector2(0, 40), "signal": ""},
	"trade": {"path": TRADE_DIALOG_PATH, "button": "TradeButton", "text": "Rival trade", "min_size": Vector2(0, 48), "signal": "trade_confirmed"},
}
const DESKTOP_DIALOG_ORDER: Array[String] = ["training", "generator", "supplies", "benchmark", "recruitment", "trade"]

@onready var bridge_label: Label = $BridgeLabel
@onready var advance_button: Button = $DesktopDemoRow/AdvanceButton
@onready var accept_button: Button = $DesktopDemoRow/AcceptCrewButton
@onready var checkpoint_row: HBoxContainer = $CheckpointRow
@onready var checkpoint_name: LineEdit = $CheckpointRow/CheckpointName
@onready var save_checkpoint_button: Button = $CheckpointRow/SaveCheckpoint
@onready var restore_checkpoint_button: Button = $CheckpointRow/RestoreCheckpoint
@onready var confirm_restore: ConfirmationDialog = $ConfirmRestore
@onready var work_button: Button = $WorkButton
@onready var work_dialog: ConfirmationDialog = $WorkDialog
@onready var work_resident: OptionButton = $WorkDialog/Fields/Resident
@onready var work_job: OptionButton = $WorkDialog/Fields/Job
@onready var work_status: Label = $WorkDialog/Fields/Status

var _sidecar: Last100HostSidecarClient
var _hud: Node
var _presentation_paused: bool = true
var _presentation_tick: int = 0
var _android_day_locked := false
var _using_sidecar: bool = false
var _status_strip: ColorRect
var _awaiting_initial_sidecar := false
var _initial_timeout_retried := false
var _checkpoint_to_restore: String = ""
var _checkpoint_pending := ""
var _checkpoint_hint: Label
var _checkpoint_name_pattern := RegEx.new()
var _checkpoint_slots_button: Button
var _checkpoint_slots_dialog: AcceptDialog
var _checkpoint_slots_list: ItemList
var _checkpoint_slots_status: Label
var _checkpoint_slots_restore: Button
var _work_pending: bool = false
var _work_pending_resident := ""
var _work_pending_job := ""
var _work_needs_reconcile := false
var _work_unconfirmed := false
var _work_connection_lost := false
var _work_view_bunker_id := ""
var _work_view_session_epoch := ""
var _work_identity_changed := false
var _clock_stage := ""
var _clock_view_epoch := ""
var _clock_view_bunker := ""
var _clock_view_tick := -1
var _clock_view_paused := true
var _clock_view_ready := false
var _clock_pending_epoch := ""
var _clock_pending_bunker := ""
var _clock_pending_tick := -1
var _clock_blocked := false
var _clock_message := ""
var _desktop_dialogs: Dictionary = {}
var _desktop_dialog_buttons: Dictionary = {}
var _hidden_dialog_buttons: Control
var _last_desktop_snapshot: Dictionary = {}
var _last_advance_supply_snapshot: Dictionary = {}
var _last_advance_supply_bunker := ""
var _last_advance_supply_epoch := ""


func _ready() -> void:
	_hud = get_parent().get_node_or_null("HUD") if get_parent() else null
	_ensure_status_strip()
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "HostSidecarClient"
	add_child(_sidecar)
	_awaiting_initial_sidecar = _sidecar.is_desktop()
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	if advance_button and not advance_button.pressed.is_connected(_on_advance_pressed):
		advance_button.pressed.connect(_on_advance_pressed)
	if accept_button and not accept_button.pressed.is_connected(_on_accept_pressed):
		accept_button.pressed.connect(_on_accept_pressed)
	checkpoint_name.text_changed.connect(_on_checkpoint_name_changed)
	checkpoint_name.focus_entered.connect(func() -> void: _on_checkpoint_name_changed(checkpoint_name.text))
	checkpoint_name.focus_exited.connect(func() -> void: _on_checkpoint_name_changed(checkpoint_name.text))
	_checkpoint_name_pattern.compile("^[a-z0-9][a-z0-9_-]{0,31}$")
	checkpoint_name.max_length = 0 # Host counts after trimming surrounding whitespace.
	_checkpoint_hint = Label.new()
	_checkpoint_hint.name = "CheckpointHint"
	_checkpoint_hint.position = Vector2(-180, 40)
	_checkpoint_hint.size = Vector2(280, 72)
	_checkpoint_hint.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_checkpoint_hint.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	checkpoint_name.add_child(_checkpoint_hint)
	_create_checkpoint_slots_dialog()
	get_viewport().size_changed.connect(_layout_checkpoint_hint)
	_layout_checkpoint_hint()
	_on_checkpoint_name_changed(checkpoint_name.text)
	save_checkpoint_button.pressed.connect(_on_save_checkpoint_pressed)
	restore_checkpoint_button.pressed.connect(_on_restore_checkpoint_pressed)
	confirm_restore.confirmed.connect(_on_restore_checkpoint_confirmed)
	work_button.pressed.connect(_open_work_dialog)
	work_dialog.confirmed.connect(_submit_work_assignment)
	_style_work_dialog()
	if not checkpoint_row.sort_children.is_connected(_layout_checkpoint_slots_button):
		checkpoint_row.sort_children.connect(_layout_checkpoint_slots_button)
	if _sidecar.is_desktop():
		_setup_desktop_dialog_launchers()
	if _hud:
		if _hud.has_signal("pause_pressed") and not _hud.pause_pressed.is_connected(_on_pause_pressed):
			_hud.pause_pressed.connect(_on_pause_pressed)
		if _hud.has_signal("advance_pressed") and not _hud.advance_pressed.is_connected(_on_advance_pressed):
			_hud.advance_pressed.connect(_on_advance_pressed)
	_layout_bridge_chrome()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_bridge_chrome):
		viewport.size_changed.connect(_layout_bridge_chrome)
	_set_demo_buttons(false)
	if _awaiting_initial_sidecar:
		bridge_label.text = "Connecting to bunker…"
	else:
		_apply_file_bridge(false)
		# Phone: HUD shell may remount after first paint — re-apply once next frame.
		call_deferred("_apply_file_bridge", false)


func _is_phone_landscape() -> bool:
	var viewport := get_viewport()
	if viewport == null:
		return OS.has_feature("mobile") or OS.has_feature("android")
	var size: Vector2 = viewport.get_visible_rect().size
	return Last100ThemeTokens.layout_profile(size) == "phone_landscape" or OS.has_feature("mobile") or OS.has_feature("android")


func _ensure_status_strip() -> void:
	if _status_strip != null and is_instance_valid(_status_strip):
		return
	_status_strip = ColorRect.new()
	_status_strip.name = "StatusStrip"
	_status_strip.color = Color(0.07, 0.08, 0.09, 0.62)
	_status_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_status_strip.anchor_left = 1.0
	_status_strip.anchor_right = 1.0
	_status_strip.anchor_top = 0.0
	_status_strip.anchor_bottom = 0.0
	_status_strip.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	add_child(_status_strip)
	move_child(_status_strip, 0)


func _layout_status_strip() -> void:
	if _status_strip == null or not is_instance_valid(_status_strip):
		return
	if OS.has_feature("android"):
		_status_strip.hide()
		return
	_status_strip.show()
	if _is_phone_landscape():
		_status_strip.offset_left = -300.0
		_status_strip.offset_top = 48.0
		_status_strip.offset_right = -8.0
		_status_strip.offset_bottom = 152.0
	else:
		_status_strip.offset_left = -380.0
		_status_strip.offset_top = 144.0
		_status_strip.offset_right = -8.0
		_status_strip.offset_bottom = 228.0


func _layout_bridge_chrome() -> void:
	_layout_status_strip()
	if OS.has_feature("android"):
		bridge_label.hide()
		$DesktopDemoRow.hide()
		return
	var phone := _is_phone_landscape()
	checkpoint_row.offset_top = 152.0 if phone else 234.0
	checkpoint_row.offset_bottom = checkpoint_row.offset_top + 40.0
	work_button.offset_top = checkpoint_row.offset_bottom + 8.0
	work_button.offset_bottom = work_button.offset_top + 40.0
	# Keep the bridge actions top-right and clear of the HUD AlertStrip.
	if bridge_label:
		bridge_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		bridge_label.autowrap_mode = TextServer.AUTOWRAP_OFF
		bridge_label.clip_text = true
		bridge_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		if phone:
			bridge_label.offset_left = -280.0
			bridge_label.offset_top = 56.0
			bridge_label.offset_right = -16.0
			bridge_label.offset_bottom = 88.0
			bridge_label.add_theme_font_size_override("font_size", 10)
		else:
			bridge_label.offset_left = -360.0
			bridge_label.offset_top = 148.0
			bridge_label.offset_right = -16.0
			bridge_label.offset_bottom = 178.0
			bridge_label.add_theme_font_size_override("font_size", 11)
	if advance_button and accept_button:
		var row: Control = advance_button.get_parent() as Control
		if row:
			row.offset_left = -360.0
			row.offset_top = 96.0 if phone else 180.0
			row.offset_right = -16.0
			row.offset_bottom = 144.0 if phone else 224.0
	_layout_checkpoint_slots_button()
	_layout_checkpoint_slots_button.call_deferred()
	_sync_fallback_advance.call_deferred()


func _set_bridge_text(text: String) -> void:
	if bridge_label == null:
		return
	bridge_label.text = _decorate_label(text)
	bridge_label.tooltip_text = bridge_label.text


func _short_clock_status(extra: String = "") -> String:
	var pause_bit: String = "· paused" if _presentation_paused else ""
	var base: String = "File · tick %s %s" % [str(_presentation_tick), pause_bit]
	if extra != "":
		return ("%s · %s" % [base.strip_edges(), extra]).strip_edges()
	return base.strip_edges()


func call_node_stub() -> void:
	# Desktop: refresh sidecar or reload file. Does not spawn Node itself.
	if _sidecar and _sidecar.is_desktop():
		_sidecar.refresh_snapshot()
	else:
		_apply_file_bridge(true)


func _sync_fallback_advance() -> void:
	if not advance_button:
		return
	var shell: Node = _hud._mounted_shell() if _hud else null
	var step := Last100HudBinder.find_time_button(shell, "SpeedButton")
	advance_button.visible = step == null or step.disabled or not step.is_visible_in_tree()


func _set_demo_buttons(sidecar_live: bool) -> void:
	# The bridge tick is a fallback. Accepting a crew needs a sidecar.
	if advance_button:
		advance_button.disabled = false
		if sidecar_live:
			advance_button.tooltip_text = "Desktop sidecar: advance one kernel tick. Android cannot run the sidecar."
		else:
			advance_button.tooltip_text = "Presentation clock: advance one display tick and reload the file/embedded snapshot."
	if accept_button:
		accept_button.disabled = not sidecar_live
		if sidecar_live:
			accept_button.tooltip_text = "Desktop sidecar: accept sealed crewRoster when present, else mixed template. Android cannot run the sidecar."
		else:
			accept_button.tooltip_text = "Accept crew needs the desktop sidecar. Presentation clock cannot accept crew."
	_sync_fallback_advance()


func _scavenge_state() -> Variant:
	# Soft-load so a scavenge script miss cannot blank the bunker HUD on Android.
	var path: String = "res://scripts/scavenge_demo_state.gd"
	if not ResourceLoader.exists(path):
		return null
	return load(path)


func _with_presentation_bonus(hud: Dictionary) -> Dictionary:
	if uses_live_desktop_state():
		return hud.duplicate(true)
	var next: Dictionary = hud
	var script: Variant = _scavenge_state()
	if script != null and script.has_method("apply_presentation_bonus"):
		var boosted: Variant = script.call("apply_presentation_bonus", hud)
		if boosted is Dictionary:
			next = boosted as Dictionary
	# Continuous run summary on the alert strip (Day N · mats · attract).
	# Sidecar owns live kernel chips; Android / sidecar-down rewrite presentation survival chips.
	Last100RunState.ensure_loaded()
	if OS.has_feature("android") and not _using_sidecar:
		next = _with_android_supply_alerts(next)
	next = Last100RunState.merge_into_hud(next)
	return next


func uses_live_desktop_state() -> bool:
	return _using_sidecar or _awaiting_initial_sidecar


func _with_host_alerts(hud: Dictionary, snapshot: Dictionary) -> Dictionary:
	var next := hud.duplicate(true)
	var raw: Variant = next.get("alerts", [])
	var alerts: Array = raw if raw is Array else []
	var generator: Variant = snapshot.get("generator")
	if generator is Dictionary and generator.get("status") == "down":
		alerts.push_front({"text": "Generator is down. Open Assign work → Generator to repair it.", "severity": "caution"})
	var pending: Variant = snapshot.get("pendingEvent")
	if pending is Dictionary and not str(pending.get("title", "")).is_empty():
		var severity := "critical" if pending.get("severity") in ["critical", "severe"] else "caution"
		alerts.push_front({"text": "%s · Open Incident" % pending.title, "severity": severity})
	next["alerts"] = alerts
	return next


func _with_android_supply_alerts(hud: Dictionary) -> Dictionary:
	var next := hud.duplicate(true)
	var original: Variant = next.get("alerts", [])
	var alerts: Array = []
	if original is Array:
		for alert in original:
			var text := str(alert.get("text", "")) if alert is Dictionary else str(alert)
			# The baked report cannot tell whether the current offline crew is running a room.
			if text.ends_with(" power dark"):
				var node_id := text.trim_suffix(" power dark")
				if node_id in ["room.ventilation", "room.water-treatment", "room.hydroponics"] or (node_id.begins_with("e") and node_id.substr(1).is_valid_int()):
					continue
			alerts.append(alert)
	var chips := Last100RunState.get_survival_chips()
	if int(chips.get("water", 0)) == 0:
		var water := Last100RunState.water_treatment_state()
		var text := ""
		match str(water.blocker):
			"vacant": text = "Water empty. Assign a crew member under More actions → Water treatment."
			"power": text = "Water empty. Open Water treatment to check how much power the pumps need."
			"device-unavailable": text = "Water empty. Service the pumps before the next shift."
			"operator-conflict": text = "Water empty. Assign a crew member who is free to run the pumps."
			"": text = "Water empty. Next day will run your water shift."
		if not text.is_empty():
			alerts.push_front({"text": text, "severity": "caution"})
	if int(chips.get("air", 0)) == 0:
		var vent := Last100RunState.ventilation_state()
		var text := ""
		match str(vent.blocker):
			"vacant": text = "Air empty. Assign a crew member under More actions → Ventilation."
			"power": text = "Air empty. The ventilation shift needs 5 power with daily upkeep."
			"device-unavailable": text = "Air empty. Service the vent before the next shift."
			"": text = "Air empty. Next day will run your ventilation shift."
		if not text.is_empty():
			alerts.push_front({"text": text, "severity": "caution"})
	var hydroponics := Last100RunState.hydroponics_state()
	var food_stock := int(chips.get("food", 0))
	if food_stock < int(hydroponics.projected.foodNeeded) and not hydroponics.active:
		var text: String
		match str(hydroponics.blocker):
			"not-built": text = "Food low. Scavenge for food or build Hydroponics in Expand."
			"vacant", "operator-conflict": text = "Food low. Assign a free grower under More actions → Hydroponics."
			_: text = "Food low. Check the water and power requirements in Hydroponics."
		alerts.push_front({"text": text, "severity": "caution"})
	next["alerts"] = alerts
	return next


## Re-merge Day/mats/attraction after Expand / Inventory / Raid / Incident return (or bunker _ready).
func reapply_run_state_hud() -> void:
	if uses_live_desktop_state():
		if _using_sidecar and _sidecar:
			_sidecar.refresh_snapshot()
		return
	_apply_file_bridge(false)


func _scavenge_summary() -> String:
	var script: Variant = _scavenge_state()
	if script == null:
		return ""
	if bool(script.get("has_result")) and script.has_method("reward_summary"):
		return str(script.call("reward_summary"))
	return ""


func _apply_hud_dictionary(hud: Dictionary, host_built_rooms: Variant = null) -> void:
	var root: Node = get_parent()
	if root == null or not root.has_method("apply_snapshot"):
		return
	var boosted: Dictionary = _with_presentation_bonus(hud)
	if host_built_rooms is Array:
		boosted["builtRoomIds"] = host_built_rooms
	root.apply_snapshot(boosted)
	_write_hud_probe(boosted)
	var hud_node := root.get_node_or_null("HUD")
	## Floating ± deltas after Advance / finish / expand / incident (presentation path).
	## Sidecar owns live kernel chips — discard local survival deltas so they don't fight the host HUD.
	var chip_deltas: Dictionary = Last100RunState.consume_last_chip_deltas()
	if not _using_sidecar and not chip_deltas.is_empty() and hud_node:
		Last100PresentationJuice.spawn_chip_delta_floats(hud_node, chip_deltas)
	if Last100PresentationGoals.consume_pending_pulse():
		if hud_node:
			Last100PresentationJuice.pulse_alert_strip(hud_node)


func _decorate_label(base: String) -> String:
	var extra: String = _scavenge_summary()
	if extra == "":
		return base
	if _is_phone_landscape():
		# Keep phone bridge to one short status line; scavenge reward stays on HUD alerts.
		return base
	return "%s | %s" % [base, extra]


func _write_hud_probe(hud: Dictionary) -> void:
	# Pulled via adb from app files for device verification.
	var chips_raw: Variant = hud.get("chips", {})
	var chips: Dictionary = chips_raw if chips_raw is Dictionary else {}
	var deltas_raw: Variant = hud.get("chipDeltas", {})
	var probe: Dictionary = {
		"food": chips.get("hud.chip.food", null),
		"water": chips.get("hud.chip.water", null),
		"power": chips.get("hud.chip.power", null),
		"air": chips.get("hud.chip.air", null),
		"gold": chips.get("hud.chip.gold", null),
		"chipDeltas": deltas_raw if deltas_raw is Dictionary else {},
		"day": Last100RunState.day,
		"source": "host_report_stub",
	}
	var path: String = "user://hud_probe.json"
	var file: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if file:
		file.store_string(JSON.stringify(probe))
		file.close()


func _seed_presentation_tick(data: Dictionary) -> void:
	var raw: Variant = data.get("tick", _presentation_tick)
	if raw is int:
		_presentation_tick = raw
	elif raw is float:
		_presentation_tick = int(raw)
	elif typeof(raw) == TYPE_STRING and str(raw).is_valid_int():
		_presentation_tick = int(str(raw))


func _enable_presentation_controls() -> void:
	_using_sidecar = false
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, _presentation_paused, _presentation_tick, "presentation")
	_set_demo_buttons(false)


func _apply_file_bridge(from_stub_button: bool) -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		_seed_presentation_tick(data)
		var hud_raw: Variant = data.get("hud", null)
		if hud_raw is Dictionary:
			_apply_hud_dictionary(hud_raw as Dictionary)
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	_enable_presentation_controls()
	if bridge_label:
		if _is_phone_landscape():
			var phone_extra: String = ""
			if from_stub_button and not bool(loaded.get("live", false)):
				phone_extra = "stub"
			elif not bool(loaded.get("live", false)):
				phone_extra = "embedded"
			_set_bridge_text(_short_clock_status(phone_extra))
		else:
			var label: String = ""
			if from_stub_button and not bool(loaded.get("live", false)):
				label = NODE_STUB
			elif _sidecar and _sidecar.is_desktop() and not _sidecar.connected:
				label = "%s %s" % [str(loaded.get("label", "")), FILE_FALLBACK]
			else:
				label = str(loaded.get("label", ""))
			_set_bridge_text(
				"%s | %s tick %s%s" % [
					label,
					PRESENTATION_CLOCK,
					str(_presentation_tick),
					" (paused)" if _presentation_paused else "",
				]
			)


func _reload_presentation_snapshot() -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		var hud_raw: Variant = data.get("hud", null)
		if hud_raw is Dictionary:
			var hud: Dictionary = (hud_raw as Dictionary).duplicate(true)
			# Stamp the presentation clock onto the alert strip so the tick is visible.
			var alerts: Array = []
			var existing: Variant = hud.get("alerts", [])
			if existing is Array:
				alerts = (existing as Array).duplicate()
			alerts.append({
				"text": "presentation clock tick %s (not kernel)" % str(_presentation_tick),
				"severity": "info",
			})
			hud["alerts"] = alerts
			_apply_hud_dictionary(hud)
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	_enable_presentation_controls()
	if bridge_label:
		if _is_phone_landscape():
			_set_bridge_text(_short_clock_status("reloaded"))
		else:
			_set_bridge_text(
				"%s | tick %s%s | reloaded file/embedded" % [
					PRESENTATION_CLOCK,
					str(_presentation_tick),
					" (paused)" if _presentation_paused else "",
				]
			)


func _format_chip_deltas(deltas_raw: Variant) -> String:
	# Defensive: host may omit deltas; never crash the bunker shell.
	if not (deltas_raw is Dictionary):
		return ""
	var deltas: Dictionary = deltas_raw as Dictionary
	var order: Array[String] = ["food", "water", "air", "power", "gold"]
	var parts: PackedStringArray = PackedStringArray()
	for key in order:
		if not deltas.has(key):
			continue
		var value: Variant = deltas[key]
		var n: float = 0.0
		if value is int or value is float:
			n = float(value)
		elif typeof(value) == TYPE_STRING and str(value).is_valid_float():
			n = float(str(value))
		else:
			continue
		if n == 0.0:
			continue
		var signed: String = ("+%s" % str(int(n))) if n > 0.0 else str(int(n))
		parts.append("%s %s" % [key, signed])
	return ", ".join(parts)


func _format_advance_detail(detail_raw: Variant) -> String:
	# Day-cycle consume/age feedback. Tolerates partial or missing detail.
	if not (detail_raw is Dictionary):
		return ""
	var detail: Dictionary = detail_raw as Dictionary
	var parts: PackedStringArray = PackedStringArray()
	var days_raw: Variant = detail.get("daysApplied", 0)
	var days: int = int(days_raw) if days_raw is int or days_raw is float else 0
	if days > 0:
		parts.append("%s day%s" % [str(days), "" if days == 1 else "s"])
		var food_raw: Variant = detail.get("foodConsumed", 0)
		var water_raw: Variant = detail.get("waterConsumed", 0)
		var food: int = int(food_raw) if food_raw is int or food_raw is float else 0
		var water: int = int(water_raw) if water_raw is int or water_raw is float else 0
		if food > 0:
			parts.append("food -%s" % str(food))
		if water > 0:
			parts.append("water -%s" % str(water))
		var aged_raw: Variant = detail.get("aged", 0)
		var aged: int = int(aged_raw) if aged_raw is int or aged_raw is float else 0
		if aged > 0:
			parts.append("aged %s" % str(aged))
		var struck_raw: Variant = detail.get("struck", 0)
		var struck: int = int(struck_raw) if struck_raw is int or struck_raw is float else 0
		if struck > 0:
			parts.append("struck %s" % str(struck))
		var short_raw: Variant = detail.get("shortages", 0)
		var shortages: int = int(short_raw) if short_raw is int or short_raw is float else 0
		if shortages > 0:
			parts.append("shortage x%s" % str(shortages))
	return ", ".join(parts)


func _sidecar_bridge_detail(snapshot: Dictionary) -> String:
	# Prefer host-provided feedback string; otherwise build from command + chipDeltas.
	var feedback_raw: Variant = snapshot.get("feedback", "")
	if typeof(feedback_raw) == TYPE_STRING and str(feedback_raw).strip_edges() != "":
		return str(feedback_raw).strip_edges()
	var tick: Variant = snapshot.get("tick", null)
	var parts: PackedStringArray = PackedStringArray()
	parts.append("tick %s" % str(tick))
	var cmd_raw: Variant = snapshot.get("command", {})
	if not (cmd_raw is Dictionary):
		return " · ".join(parts)
	var cmd: Dictionary = cmd_raw as Dictionary
	var cmd_type: String = str(cmd.get("type", ""))
	var detail_raw: Variant = cmd.get("detail", {})
	if cmd_type == "advance" or cmd_type == "advance-tick":
		var advance_line: String = _format_advance_detail(detail_raw)
		if advance_line != "":
			parts.append(advance_line)
		var deltas_raw: Variant = snapshot.get("chipDeltas", null)
		if deltas_raw == null and detail_raw is Dictionary:
			deltas_raw = (detail_raw as Dictionary).get("chipDeltas", null)
		var delta_line: String = _format_chip_deltas(deltas_raw)
		if delta_line != "":
			parts.append("chips %s" % delta_line)
	elif cmd_type == "accept-crew" or cmd_type == "accept_crew":
		parts.append("accept-crew")
		if detail_raw is Dictionary:
			var size_raw: Variant = (detail_raw as Dictionary).get("crewSize", null)
			if size_raw != null:
				parts.append("crew %s" % str(size_raw))
		parts.append("HUD refreshed")
	elif cmd_type != "":
		parts.append(cmd_type)
	return " · ".join(parts)


func _apply_supply_upgrade_visuals(snapshot: Dictionary) -> void:
	var root := get_parent()
	if root != null and Last100RunState.sync_room_upgrades_from_host(snapshot, false):
		var built_raw: Variant = snapshot.get("builtRoomIds", null)
		if built_raw is Array:
			Last100RunState.set_built_room_ids(built_raw as Array)
		_refresh_desktop_room_upgrade_overlays(root)
	var filter := root.get_node_or_null("BunkerShell/Rooms/room.water-treatment/Props/ForegroundFilter") as Sprite3D if root else null
	if filter == null:
		return
	var supplies: Variant = snapshot.get("supplies")
	if not supplies is Dictionary or not supplies.get("stations") is Array:
		filter.visible = false
		return
	filter.visible = false
	for station: Variant in supplies.stations:
		if station is Dictionary and station.get("roomId") == "room.water-treatment":
			var level: Variant = station.get("level")
			filter.visible = station.get("built") == true and (level is int or level is float) and level >= 2 and level <= 4 and level == floor(level)
			return


func _refresh_desktop_room_upgrade_overlays(root: Node) -> void:
	if not is_instance_valid(root) or not root.has_node("BunkerShell/Rooms"):
		return
	await Last100BunkerProps.preload_support_upgrade_art(root)
	if is_instance_valid(root) and root.is_inside_tree():
		Last100BunkerProps.apply_support_upgrades(root)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_apply_supply_upgrade_visuals(snapshot)
	_update_checkpoint_slots(snapshot)
	if _checkpoint_pending != "":
		_checkpoint_pending = ""
		checkpoint_name.editable = true
		_on_checkpoint_name_changed(checkpoint_name.text)
	_awaiting_initial_sidecar = false
	_using_sidecar = true
	_last_desktop_snapshot = snapshot
	if _sidecar.is_desktop():
		_sync_desktop_dialog_buttons(snapshot)
	checkpoint_row.visible = _sidecar.is_desktop() and bool(snapshot.get("manualCheckpoints", false))
	work_button.visible = _sidecar.is_desktop() and (snapshot.get("work") is Dictionary or snapshot.get("generator") is Dictionary or snapshot.get("benchmark") is Dictionary or snapshot.get("supplies") is Dictionary)
	var command: Dictionary = snapshot.get("command", {})
	_clock_on_snapshot(snapshot, command)
	_update_work_snapshot(snapshot, command)
	var root: Node = get_parent()
	var hud_raw: Variant = snapshot.get("hud", null)
	if hud_raw is Dictionary:
		_apply_hud_dictionary(_with_host_alerts(hud_raw, snapshot), snapshot.get("builtRoomIds"))
	var overlay_raw: Variant = snapshot.get("overlay", null)
	if root != null and root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
		root.apply_network_overlay(overlay_raw as Dictionary)
	var demo := root.get_node_or_null("ScavengeDemo") if root else null
	if demo and demo.has_method("apply_desktop_device_snapshot"):
		demo.apply_desktop_device_snapshot(snapshot)
	if root != null and root.has_node("BunkerShell") and _sidecar.is_desktop():
		Last100BunkerInhabitants.apply_host_work(root, snapshot)
	_refresh_fire_presentation(false)
	var paused: bool = bool(snapshot.get("paused", true))
	var tick: Variant = snapshot.get("tick", null)
	if _hud and _hud.has_method("set_sidecar_controls"):
		_hud.set_sidecar_controls(true, paused, tick, "sidecar")
		_set_desktop_clock_labels()
	_set_demo_buttons(true)
	if bridge_label:
		var detail: String = _sidecar_bridge_detail(snapshot)
		var arrivals: Variant = snapshot.get("quarantineArrivals", [])
		if arrivals is Array and not arrivals.is_empty() and arrivals.back() is Dictionary:
			var outcome: Dictionary = arrivals.back()
			if outcome.get("reason") == "quarantine-complete":
				detail = "Quarantine cleared: %d joined (%d residents) · " % [
					(outcome.get("residentIds", []) as Array).size(), int(outcome.get("livingAfter", 0)),
				] + detail
			elif outcome.get("reason") == "capacity-unavailable":
				detail = "Quarantine ended: not enough room for arrivals · " + detail
		var clock_state := "Paused" if paused else "Ready"
		bridge_label.text = "%s · tick %s · manual\n%s" % [clock_state, str(int(tick)) if tick is int or tick is float else "?", detail]
		if _clock_message != "":
			bridge_label.text += "\n" + _clock_message


func _set_desktop_clock_labels() -> void:
	if OS.has_feature("android") or not _hud:
		return
	var shell: Node = _hud._mounted_shell()
	if not shell:
		return
	var step := Last100HudBinder.find_time_button(shell, "SpeedButton")
	var pause := Last100HudBinder.find_time_button(shell, "PauseButton")
	if step:
		step.text = "+1 tick"
		step.tooltip_text = "Advance one tick. If paused, this first resumes the bunker. Time does not advance automatically."
	if pause:
		pause.tooltip_text = "Pause or allow manual ticks. Time does not advance automatically."
	if advance_button:
		advance_button.text = "+1 tick"
		advance_button.tooltip_text = "Advance one tick. If paused, this first resumes the bunker."


func _on_sidecar_unavailable(message: String) -> void:
	if _awaiting_initial_sidecar and not _initial_timeout_retried and message.contains("(result 13,") and _sidecar != null and _sidecar.is_desktop():
		_initial_timeout_retried = true
		if not _sidecar._busy and _sidecar._queue.is_empty():
			_sidecar.refresh_snapshot()
		return
	if _clock_stage != "":
		_clock_abort("Clock action unconfirmed. Refresh bunker status.")
	if _checkpoint_slots_dialog and _checkpoint_slots_dialog.visible:
		_checkpoint_slots_status.text = "Checkpoint list unavailable. Reconnect and try again."
		_checkpoint_slots_list.clear()
		_checkpoint_slots_restore.disabled = true
	_checkpoint_pending = ""
	checkpoint_name.editable = true
	_on_checkpoint_name_changed(checkpoint_name.text)
	_awaiting_initial_sidecar = false
	_disable_desktop_dialog_buttons()
	checkpoint_row.hide()
	work_button.hide()
	if _work_pending:
		_work_unconfirmed = true
	if _work_pending or work_dialog.visible:
		_work_needs_reconcile = true
		_work_connection_lost = true
	_work_pending = false
	if work_dialog.visible:
		work_dialog.get_ok_button().disabled = true
		work_status.text = "Connection lost. The bunker could not confirm the assignment."
	if _using_sidecar:
		accept_button.disabled = true
		bridge_label.text = "Connection lost. Use the tick control to reconnect."
		return
	var demo := get_parent().get_node_or_null("ScavengeDemo") if get_parent() else null
	if demo and demo.has_method("apply_desktop_device_snapshot"):
		demo.apply_desktop_device_snapshot({})
	_apply_file_bridge(false)
	if bridge_label and message != "" and not _is_phone_landscape():
		bridge_label.text = "%s | %s" % [bridge_label.text, message]


func _on_command_failed(message: String) -> void:
	var clock_failed := _clock_stage != ""
	if clock_failed:
		_clock_abort("Clock action unconfirmed. Refresh bunker status.")
	if _checkpoint_pending != "":
		_checkpoint_pending = ""
		checkpoint_name.editable = true
		_on_checkpoint_name_changed(checkpoint_name.text)
	if _work_pending:
		_work_pending = false
		if message.contains("[assign-bunker-mismatch]") or message.contains("[session-epoch-mismatch]"):
			_work_identity_changed = true
			_work_unconfirmed = true
			work_resident.clear()
			work_job.clear()
			if work_dialog.visible:
				work_status.text = "Bunker changed or session changed. Assignment unconfirmed; close and reopen."
				work_dialog.get_ok_button().disabled = true
			_sidecar.refresh_snapshot()
		elif not _sidecar.connected:
			_work_unconfirmed = true
			_work_needs_reconcile = true
			_work_connection_lost = true
		if work_dialog.visible and not _work_identity_changed:
			work_status.text = "Connection lost. Assignment unconfirmed." if _work_unconfirmed else message
			work_dialog.get_ok_button().disabled = not _sidecar.connected or _work_needs_reconcile
	if bridge_label == null:
		return
	# Keep [code] message readable; phone truncates to the strip width.
	var full: String = "Sidecar command failed: %s" % message
	if clock_failed:
		full = _clock_message + " " + message
	if _using_sidecar and not _sidecar.connected:
		full = "Connection lost. The last action is unconfirmed."
	if _is_phone_landscape():
		var short: String = "Connection lost. Action unconfirmed." if _using_sidecar and not _sidecar.connected else message.strip_edges()
		if short.length() > 42:
			short = short.substr(0, 39) + "..."
		_set_bridge_text(short if short != "" else "Sidecar error")
	else:
		_set_bridge_text(full)


func _update_work_snapshot(snapshot: Dictionary, command: Dictionary) -> void:
	var raw_id: Variant = snapshot.get("bunkerId")
	var incoming_id: String = raw_id if raw_id is String else ""
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var incoming_epoch: String = raw_epoch if raw_epoch is String else ""
	if (work_dialog.visible or _work_pending or _work_needs_reconcile) and not _work_identity_changed and (incoming_id != _work_view_bunker_id or incoming_epoch != _work_view_session_epoch):
		var was_pending := _work_pending or _work_unconfirmed
		_work_pending = false
		_work_needs_reconcile = false
		_work_unconfirmed = was_pending
		_work_identity_changed = true
		work_resident.clear()
		work_job.clear()
		work_dialog.get_ok_button().disabled = true
		work_status.text = "Bunker changed or session changed. Assignment unconfirmed; close and reopen." if was_pending else "Bunker changed or session changed. Close and reopen."
	if _work_identity_changed:
		return
	if _work_pending and command.get("type") == "assign-job":
		_work_pending = false
		var detail: Variant = command.get("detail")
		var work_view: Variant = snapshot.get("work")
		var confirmed: bool = command.get("ok") == true and detail is Dictionary and detail.get("residentId") == _work_pending_resident and detail.get("jobId") == _work_pending_job and detail.get("appliedToKernel") is bool and _work_snapshot_matches(work_view, _work_pending_resident, _work_pending_job)
		if confirmed:
			_work_needs_reconcile = false
			_work_unconfirmed = false
			work_status.text = str(snapshot.get("feedback", "Assignment confirmed."))
		else:
			_work_needs_reconcile = true
			_work_unconfirmed = true
			work_status.text = "Assignment unconfirmed. Refresh current jobs."
	elif _work_needs_reconcile and not _work_pending and _sidecar.connected and _valid_work_snapshot(snapshot.get("work")):
		_work_needs_reconcile = false
		var reconnection := "Connection restored. " if _work_connection_lost else ""
		work_status.text = reconnection + ("Current jobs loaded; previous assignment unconfirmed." if _work_unconfirmed else "Current jobs loaded.")
		_work_connection_lost = false
		_work_unconfirmed = false
	if work_dialog.visible:
		_fill_work_options(snapshot.get("work", {}))


func _show_work_dialog() -> void:
	work_dialog.popup_centered()
	_fit_work_dialog_after_layout.call_deferred()


func _fit_work_dialog_after_layout() -> void:
	# Status autowrap can report a transient tall minimum before layout.
	await get_tree().process_frame
	if not is_inside_tree() or not work_dialog.visible:
		return
	var minimum := work_dialog.get_contents_minimum_size()
	work_dialog.size = Vector2i(ceili(minimum.x), ceili(minimum.y))
	var visible := get_viewport().get_visible_rect().size
	work_dialog.position = Vector2i(maxi(0, floori((visible.x - work_dialog.size.x) / 2.0)), maxi(0, floori((visible.y - work_dialog.size.y) / 2.0)))


func _open_work_dialog() -> void:
	if _work_pending:
		work_status.text = "Waiting for bunker confirmation…"
		work_dialog.get_ok_button().disabled = true
		_show_work_dialog()
		return
	var raw_id: Variant = _sidecar.last_snapshot.get("bunkerId")
	var raw_epoch: Variant = _sidecar.last_snapshot.get("sessionEpoch")
	_work_view_bunker_id = raw_id if raw_id is String else ""
	_work_view_session_epoch = raw_epoch if raw_epoch is String else ""
	_work_identity_changed = false
	if _sidecar.is_desktop():
		_sync_desktop_dialog_buttons(_sidecar.last_snapshot)
	work_status.text = "Waiting for bunker confirmation…" if _work_pending else ("Previous assignment unconfirmed. Refresh current jobs." if _work_needs_reconcile else ("Previous assignment unconfirmed. Current bunker loaded." if _work_unconfirmed else "Choose a resident and an available job."))
	_fill_work_options(_sidecar.last_snapshot.get("work", {}))
	_show_work_dialog()


func _fill_work_options(work: Dictionary) -> void:
	var previous_resident := _selected_work_id(work_resident)
	var previous_job := _selected_work_id(work_job)
	work_resident.clear()
	work_job.clear()
	var job_names: Dictionary = {}
	for job: Dictionary in work.get("jobs", []):
		job_names[job["id"]] = job["name"]
		_add_work_option(work_job, job["name"], job["id"], previous_job)
	for resident: Dictionary in work.get("residents", []):
		var job_id: Variant = resident.get("jobId")
		var current_job := str(job_names.get(job_id, job_id if job_id != null else "Unassigned"))
		var lock_note := " (locked)" if resident.get("locked") else ""
		var label := "%s · %s · %s%s" % [resident["id"], str(resident.get("archetype", "Resident")).capitalize(), current_job, lock_note]
		_add_work_option(work_resident, label, resident["id"], previous_resident)
	work_dialog.get_ok_button().disabled = _work_pending or _work_needs_reconcile or _work_identity_changed or not _sidecar.connected \
		or work_resident.item_count == 0 or work_job.item_count == 0


func _add_work_option(options: OptionButton, text: String, id: String, previous_id: String) -> void:
	options.add_item(text)
	var index := options.item_count - 1
	options.set_item_metadata(index, id)
	if id == previous_id:
		options.select(index)


func _selected_work_id(options: OptionButton) -> String:
	return str(options.get_item_metadata(options.selected)) if options.selected >= 0 else ""


func _valid_work_snapshot(work: Variant) -> bool:
	return work is Dictionary and work.get("jobs") is Array and work.get("residents") is Array


func _work_snapshot_matches(work: Variant, resident_id: String, job_id: String) -> bool:
	if not _valid_work_snapshot(work):
		return false
	for person: Variant in work.residents:
		if person is Dictionary and person.get("id") == resident_id:
			return person.get("jobId") == job_id
	return false


func _submit_work_assignment() -> void:
	var resident_id := _selected_work_id(work_resident)
	var job_id := _selected_work_id(work_job)
	if _work_pending or _work_needs_reconcile or _work_identity_changed or not _sidecar.connected or resident_id.is_empty() or job_id.is_empty():
		return
	# The shared client emits untagged failures. Do not start behind another request.
	if _sidecar._busy or not _sidecar._queue.is_empty():
		work_status.text = "Wait for the current bunker action to finish."
		return
	_work_pending_resident = resident_id
	_work_pending_job = job_id
	_work_pending = true
	work_status.text = "Waiting for bunker confirmation…"
	work_dialog.get_ok_button().disabled = true
	var payload := {"residentId": resident_id, "jobId": job_id}
	if _work_view_bunker_id != "":
		payload["expectedBunkerId"] = _work_view_bunker_id
	if _work_view_session_epoch != "":
		payload["expectedSessionEpoch"] = _work_view_session_epoch
	_sidecar.post_command("assign-job", payload)


func _on_checkpoint_name_changed(text: String) -> void:
	var normalized := text.strip_edges().to_lower()
	var valid := _checkpoint_name_pattern.search(normalized) != null
	var unavailable := not valid or _checkpoint_pending != ""
	save_checkpoint_button.disabled = unavailable
	restore_checkpoint_button.disabled = unavailable
	if _checkpoint_slots_button:
		_checkpoint_slots_button.disabled = _checkpoint_pending != ""
	if _checkpoint_hint:
		_checkpoint_hint.visible = checkpoint_name.has_focus() and not valid
		_checkpoint_hint.text = ("Invalid: " if not normalized.is_empty() and not valid else "") + "A–Z, 0–9, - or _ (1–32).\nStart with A–Z or 0–9."
		_checkpoint_hint.modulate = Color(1.0, 0.65, 0.55) if not normalized.is_empty() and not valid else Color.WHITE
		checkpoint_name.tooltip_text = "Use 1–32 letters or digits, hyphens or underscores; start with a letter or digit. Surrounding spaces are ignored, and names ignore case."


func _layout_checkpoint_hint() -> void:
	if not _checkpoint_hint:
		return
	var logical_height := get_viewport().get_visible_rect().size.y
	var scale := maxf(float(get_viewport().get_window().size.y) / logical_height, 0.01)
	_checkpoint_hint.add_theme_font_size_override("font_size", maxi(16, ceili(13.0 / scale)))


func _style_work_dialog() -> void:
	if work_dialog == null:
		return
	var panel := StyleBoxFlat.new()
	panel.bg_color = Color("18252e")
	panel.border_color = Color("52717b")
	panel.set_border_width_all(1)
	panel.set_corner_radius_all(8)
	panel.set_content_margin_all(16)
	work_dialog.add_theme_stylebox_override("panel", panel)


func _layout_checkpoint_slots_button() -> void:
	if _checkpoint_slots_button == null or checkpoint_name == null or checkpoint_row == null or work_button == null:
		return
	var slots_width := maxf(192.0, _checkpoint_slots_button.get_combined_minimum_size().x)
	_checkpoint_slots_button.size = Vector2(slots_width, 40.0)
	var x_in_name := checkpoint_row.size.x - checkpoint_name.position.x - slots_width
	var y_in_name := (work_button.offset_bottom + 8.0) - (checkpoint_row.offset_top + checkpoint_name.position.y)
	_checkpoint_slots_button.position = Vector2(x_in_name, y_in_name)


func _create_checkpoint_slots_dialog() -> void:
	_checkpoint_slots_button = Button.new()
	_checkpoint_slots_button.name = "CheckpointSlotsButton"
	_checkpoint_slots_button.text = "Saved checkpoints…"
	_checkpoint_slots_button.custom_minimum_size = Vector2(180, 40)
	_checkpoint_slots_button.size = Vector2(192, 40)
	checkpoint_name.add_child(_checkpoint_slots_button)
	_layout_checkpoint_slots_button()
	_checkpoint_slots_button.pressed.connect(_open_checkpoint_slots)
	_checkpoint_slots_dialog = AcceptDialog.new()
	_checkpoint_slots_dialog.name = "CheckpointSlotsDialog"
	_checkpoint_slots_dialog.title = "Saved checkpoints"
	_checkpoint_slots_dialog.ok_button_text = "Close"
	var fields := VBoxContainer.new()
	fields.name = "Fields"
	fields.custom_minimum_size = Vector2(400, 250)
	_checkpoint_slots_dialog.add_child(fields)
	_checkpoint_slots_status = Label.new()
	_checkpoint_slots_status.name = "Status"
	fields.add_child(_checkpoint_slots_status)
	_checkpoint_slots_list = ItemList.new()
	_checkpoint_slots_list.name = "Slots"
	_checkpoint_slots_list.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_checkpoint_slots_list.custom_minimum_size.y = 140
	fields.add_child(_checkpoint_slots_list)
	_checkpoint_slots_restore = Button.new()
	_checkpoint_slots_restore.name = "RestoreSelected"
	_checkpoint_slots_restore.text = "Restore selected…"
	_checkpoint_slots_restore.custom_minimum_size.y = 48
	_checkpoint_slots_restore.disabled = true
	fields.add_child(_checkpoint_slots_restore)
	add_child(_checkpoint_slots_dialog)
	_checkpoint_slots_list.item_selected.connect(_checkpoint_slot_selected)
	_checkpoint_slots_restore.pressed.connect(_restore_selected_checkpoint)


func _open_checkpoint_slots() -> void:
	if _checkpoint_pending != "" or not _sidecar.connected:
		return
	_checkpoint_slots_list.clear()
	_checkpoint_slots_restore.disabled = true
	_checkpoint_slots_status.text = "Checking saved checkpoints…"
	_checkpoint_slots_dialog.popup_centered()
	_fit_checkpoint_slots.call_deferred()
	_sidecar.refresh_snapshot()


func _fit_checkpoint_slots() -> void:
	if not _checkpoint_slots_dialog.visible:
		return
	var bounds := get_viewport().get_visible_rect().size
	_checkpoint_slots_dialog.size = Vector2i(int(minf(520, bounds.x - 40)), int(minf(500, bounds.y - 60)))
	_checkpoint_slots_dialog.position = Vector2i((bounds - Vector2(_checkpoint_slots_dialog.size)) * 0.5)


func _update_checkpoint_slots(snapshot: Dictionary) -> void:
	if not _checkpoint_slots_dialog or not _checkpoint_slots_dialog.visible:
		return
	_checkpoint_slots_list.clear()
	_checkpoint_slots_restore.disabled = true
	var slots: Variant = snapshot.get("checkpointSlots")
	if not slots is Array:
		_checkpoint_slots_status.text = "List unavailable. Enter a known name to restore."
		return
	for slot in slots:
		if not slot is String or _checkpoint_name_pattern.search(slot) == null:
			_checkpoint_slots_list.clear()
			_checkpoint_slots_status.text = "List unavailable. Enter a known name to restore."
			return
		_checkpoint_slots_list.add_item(slot)
	_checkpoint_slots_status.text = "No saved checkpoints yet." if slots.is_empty() else "Choose a checkpoint to restore."


func _checkpoint_slot_selected(_index: int) -> void:
	_checkpoint_slots_restore.disabled = _checkpoint_slots_list.get_selected_items().is_empty()


func _restore_selected_checkpoint() -> void:
	var selected := _checkpoint_slots_list.get_selected_items()
	if selected.is_empty() or _checkpoint_pending != "":
		return
	checkpoint_name.text = _checkpoint_slots_list.get_item_text(selected[0])
	_on_checkpoint_name_changed(checkpoint_name.text)
	_checkpoint_slots_dialog.hide()
	_on_restore_checkpoint_pressed()


func _on_save_checkpoint_pressed() -> void:
	if checkpoint_row.visible and _begin_checkpoint_request("save-checkpoint"):
		_sidecar.post_command("save-checkpoint", {"name": checkpoint_name.text})


func _on_restore_checkpoint_pressed() -> void:
	if not checkpoint_row.visible or _checkpoint_pending != "" or _checkpoint_name_pattern.search(checkpoint_name.text.strip_edges().to_lower()) == null:
		return
	_checkpoint_to_restore = checkpoint_name.text.strip_edges()
	confirm_restore.dialog_text = 'Restore "%s"? This replaces the current host state and autosave.' % _checkpoint_to_restore
	confirm_restore.popup_centered()


func _on_restore_checkpoint_confirmed() -> void:
	if checkpoint_row.visible and _begin_checkpoint_request("restore-checkpoint"):
		_sidecar.post_command("restore-checkpoint", {"name": _checkpoint_to_restore})


func _begin_checkpoint_request(kind: String) -> bool:
	if _checkpoint_pending != "" or _checkpoint_name_pattern.search(checkpoint_name.text.strip_edges().to_lower()) == null or not _sidecar.connected:
		return false
	# The client emits untagged failures. Start only when its queue is idle so
	# the next response or failure belongs to this checkpoint request.
	if _sidecar._busy or not _sidecar._queue.is_empty():
		_set_bridge_text("Wait for the current bunker action to finish.")
		return false
	_checkpoint_pending = kind
	checkpoint_name.editable = false
	_on_checkpoint_name_changed(checkpoint_name.text)
	_set_bridge_text("Waiting for checkpoint confirmation…")
	return true


func _clock_prepare() -> bool:
	if _sidecar == null or _clock_stage != "":
		return false
	if _sidecar._busy or not _sidecar._queue.is_empty():
		_set_bridge_text("Wait for the current bunker action to finish.")
		return false
	if not _sidecar.connected or _clock_blocked or not _clock_view_ready:
		_clock_message = "Checking bunker status. Press again after it loads."
		_set_bridge_text(_clock_message)
		_sidecar.refresh_snapshot()
		return false
	_clock_pending_epoch = _clock_view_epoch
	_clock_pending_bunker = _clock_view_bunker
	_clock_pending_tick = _clock_view_tick
	_clock_message = "Waiting for bunker clock confirmation…"
	return true


func _clock_post(type: String) -> void:
	var payload := {"ticks": 1} if type == "advance" else {}
	if _clock_pending_epoch != "":
		payload["expectedSessionEpoch"] = _clock_pending_epoch
	_sidecar.post_command(type, payload)


func _clock_abort(message: String) -> void:
	_clock_stage = ""
	_clock_blocked = true
	_clock_message = message


func _clock_on_snapshot(snapshot: Dictionary, command: Dictionary) -> void:
	var raw_tick: Variant = snapshot.get("tick")
	var paused: Variant = snapshot.get("paused")
	if not (raw_tick is int or raw_tick is float) or raw_tick < 0 or raw_tick != floor(raw_tick) or not paused is bool:
		if _clock_stage != "":
			_clock_abort("Clock action unconfirmed. Refresh bunker status.")
		return
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var epoch: String = raw_epoch if raw_epoch is String else ""
	var raw_bunker: Variant = snapshot.get("bunkerId")
	var bunker: String = raw_bunker if raw_bunker is String else ""
	if _clock_stage != "":
		var expected_type := "resume" if _clock_stage == "resume-for-step" else ("advance" if _clock_stage == "step" else _clock_stage)
		var expected_tick := _clock_pending_tick + (1 if _clock_stage == "step" else 0)
		var expected_paused := _clock_stage == "pause"
		if epoch != _clock_pending_epoch or bunker != _clock_pending_bunker or command.get("type") != expected_type or command.get("ok") != true or int(raw_tick) != expected_tick or paused != expected_paused:
			_clock_abort("Clock action unconfirmed. Refresh bunker status.")
			return
		if _clock_stage == "resume-for-step":
			_clock_stage = "step"
			_clock_post("advance")
		else:
			_clock_stage = ""
			_clock_message = ""
	elif _clock_blocked:
		# Only an explicit fresh GET can clear an ambiguous prior action.
		if not command.is_empty():
			return
		_clock_blocked = false
		_clock_message = "Bunker clock refreshed. Choose the next action."
	else:
		_clock_message = ""
	_clock_view_epoch = epoch
	_clock_view_bunker = bunker
	_clock_view_tick = int(raw_tick)
	_clock_view_paused = paused
	_clock_view_ready = true


func _on_pause_pressed() -> void:
	if uses_live_desktop_state():
		if _clock_prepare():
			_clock_stage = "resume" if _clock_view_paused else "pause"
			_clock_post(_clock_stage)
		return
	_presentation_paused = not _presentation_paused
	_enable_presentation_controls()
	if bridge_label:
		if _is_phone_landscape():
			_set_bridge_text(_short_clock_status())
		else:
			_set_bridge_text(
				"%s | tick %s%s" % [
					PRESENTATION_CLOCK,
					str(_presentation_tick),
					" (paused)" if _presentation_paused else " (running)",
				]
			)


func _on_advance_pressed() -> void:
	if uses_live_desktop_state():
		if _clock_prepare():
			_clock_stage = "resume-for-step" if _clock_view_paused else "step"
			_clock_post("resume" if _clock_view_paused else "advance")
		return
	if OS.has_feature("android"):
		_advance_android_presentation_day()
		return
	var ignited: Array = Last100RunState.advance_day(1)
	_update_local_day_presentation(ignited)


func _advance_android_presentation_day() -> void:
	if _android_day_locked:
		return
	_android_day_locked = true
	_unlock_android_day_input.call_deferred()
	Last100RunState.ensure_loaded()
	var report := Last100RunState.advance_android_day(Last100RunState.day)
	if not report.get("ok", false):
		var status := get_parent().get_node_or_null("ScavengeDemo/DeviceStatusLabel") as Label
		if status:
			status.text = _android_day_failure_message(str(report.get("reason", "")))
		return
	_update_local_day_presentation(report.ignited)


func _android_day_failure_message(reason: String) -> String:
	match reason:
		"save-failed": return "Day could not be saved. Try Next day again."
		"unavailable":
			if Last100RunState.kernel_materials_synced:
				return "Day unavailable in this session."
			return "Another action is finishing. Try Next day again."
		"stale-day": return "Day changed. Check bunker status."
		_: return "Day could not advance. Try again."


func _unlock_android_day_input() -> void:
	_android_day_locked = false


func _update_local_day_presentation(ignited: Array) -> void:
	if _presentation_paused:
		_presentation_paused = false
	_presentation_tick += 1
	_reload_presentation_snapshot()
	_refresh_fire_presentation(not ignited.is_empty())
	reapply_run_state_hud()


## Smoke/flame + alarm + gear strip after Advance (and sidecar snapshot).
func _refresh_fire_presentation(just_ignited: bool = false) -> void:
	var root := get_parent()
	if root and root.has_method("_apply_room_fire_fx"):
		root.call("_apply_room_fire_fx")
	var demo := root.get_node_or_null("ScavengeDemo") if root else null
	if demo and demo.has_method("refresh_device_status"):
		demo.call("refresh_device_status", just_ignited)
	if uses_live_desktop_state():
		return
	if just_ignited or Last100RunState.has_room_fire():
		var hud_node := root.get_node_or_null("HUD") if root else null
		if hud_node:
			Last100PresentationJuice.pulse_alert_strip(hud_node)
		var audio := get_node_or_null("/root/Last100Audio")
		if just_ignited and audio and audio.has_method("play"):
			audio.call("play", "incident.alert")


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.connected:
		return
	## Prefer sealed Last100RunState.crewRoster when present; else mixed template.
	Last100RunState.ensure_loaded()
	var payload: Dictionary = Last100RunState.founding_accept_payload("crew.shape.mixed")
	var template := str(payload.get("templateId", "crew.shape.mixed"))
	_sidecar.accept_crew(template, payload)


func _setup_desktop_dialog_launchers() -> void:
	if _hidden_dialog_buttons == null or not is_instance_valid(_hidden_dialog_buttons):
		_hidden_dialog_buttons = Control.new()
		_hidden_dialog_buttons.name = "HiddenDialogButtons"
		_hidden_dialog_buttons.visible = false
		_hidden_dialog_buttons.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(_hidden_dialog_buttons)
	var fields := work_dialog.get_node_or_null("Fields")
	if fields == null:
		return
	for key in DESKTOP_DIALOG_ORDER:
		var cfg: Dictionary = DESKTOP_DIALOG_CONFIG[key]
		var button := Button.new()
		button.name = str(cfg["button"])
		button.text = str(cfg["text"])
		button.custom_minimum_size = cfg["min_size"]
		button.hide()
		fields.add_child(button)
		button.pressed.connect(_on_desktop_dialog_button_pressed.bind(key))
		_desktop_dialog_buttons[key] = button
	_sync_desktop_dialog_buttons(_sidecar.last_snapshot)


func _on_desktop_dialog_button_pressed(key: String) -> void:
	var dialog := _ensure_desktop_dialog(key)
	if dialog != null and dialog.has_method("_open"):
		dialog.call("_open")


func _ensure_desktop_dialog(key: String) -> Node:
	if _desktop_dialogs.has(key) and is_instance_valid(_desktop_dialogs[key]):
		return _desktop_dialogs[key]
	if not is_inside_tree() or _sidecar == null or not _sidecar.is_desktop():
		return null
	var cfg: Variant = DESKTOP_DIALOG_CONFIG.get(key)
	if not (cfg is Dictionary):
		return null
	var packed := load(str((cfg as Dictionary)["path"])) as PackedScene
	if packed == null:
		return null
	var dialog := packed.instantiate()
	if dialog == null:
		return null
	add_child(dialog)
	dialog.bind_client(_sidecar, work_dialog)
	var refresh_signal := str((cfg as Dictionary).get("signal", ""))
	if not refresh_signal.is_empty() and dialog.has_signal(refresh_signal):
		dialog.connect(refresh_signal, _sidecar.refresh_snapshot)
	var internal_button: Variant = dialog.get("_open_button")
	if internal_button is Button and is_instance_valid(internal_button):
		var btn := internal_button as Button
		if _hidden_dialog_buttons != null and is_instance_valid(_hidden_dialog_buttons) and btn.get_parent() != _hidden_dialog_buttons:
			if btn.get_parent() != null:
				btn.get_parent().remove_child(btn)
			_hidden_dialog_buttons.add_child(btn)
	if key == "supplies" and not _last_advance_supply_snapshot.is_empty():
		var current_supplies: Variant = _sidecar.last_snapshot.get("supplies")
		if not (current_supplies is Dictionary and (current_supplies as Dictionary).has("lastDay")):
			dialog.call("_source_snapshot", _last_advance_supply_snapshot)
	elif _sidecar.last_snapshot.is_empty() and not _last_desktop_snapshot.is_empty():
		for sync_method in ["_source_snapshot", "_sync", "_launcher_sync"]:
			if dialog.has_method(sync_method):
				dialog.call(sync_method, _last_desktop_snapshot)
				break
	_desktop_dialogs[key] = dialog
	return dialog


func _is_nonneg_int(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value) >= 0.0 and floor(float(value)) == float(value)


func _sync_desktop_dialog_buttons(snapshot: Dictionary) -> void:
	if _sidecar == null or _desktop_dialog_buttons.is_empty():
		return
	var is_desktop := _sidecar.is_desktop()
	var connected := _sidecar.connected
	var incoming_id := str(snapshot.get("bunkerId")) if snapshot.get("bunkerId") is String else ""
	var incoming_epoch := str(snapshot.get("sessionEpoch")) if snapshot.get("sessionEpoch") is String else ""
	if _last_advance_supply_bunker != "" and (incoming_id != _last_advance_supply_bunker or incoming_epoch != _last_advance_supply_epoch):
		_last_advance_supply_snapshot = {}
		_last_advance_supply_bunker = ""
		_last_advance_supply_epoch = ""
	var training_btn := _desktop_dialog_buttons.get("training") as Button
	if training_btn:
		var training_raw: Variant = snapshot.get("training", {})
		var training: Dictionary = training_raw if training_raw is Dictionary else {}
		var classroom_built: bool = training.get("classroomBuilt", false) == true
		var residents_raw: Variant = training.get("residents", [])
		var residents: Array = residents_raw if residents_raw is Array else []
		var has_teacher := residents.any(func(row: Variant) -> bool: return row is Dictionary and row.get("canTeach", false) == true)
		var has_learner := residents.any(func(row: Variant) -> bool: return row is Dictionary and row.get("canTeach", false) != true)
		var ticks_valid := _is_nonneg_int(training.get("ticks"))
		training_btn.visible = is_desktop and not training.is_empty()
		training_btn.disabled = not (classroom_built and has_teacher and has_learner and connected) or not ticks_valid
		training_btn.text = "Teach Electrical" if classroom_built else "Build the classroom to teach Electrical"
		training_btn.tooltip_text = "Lesson cost unavailable. Refresh bunker status." if not ticks_valid else ("An electrical expert and a learner are needed." if not (has_teacher and has_learner) else "")
		if classroom_built and not _desktop_dialogs.has("training"):
			call_deferred("_ensure_desktop_dialog", "training")
	var generator_btn := _desktop_dialog_buttons.get("generator") as Button
	if generator_btn:
		var generator: Variant = snapshot.get("generator")
		generator_btn.visible = is_desktop and generator is Dictionary and generator.get("installed") == true
		generator_btn.disabled = not connected
	var supplies_btn := _desktop_dialog_buttons.get("supplies") as Button
	if supplies_btn:
		var supplies: Variant = snapshot.get("supplies")
		var valid_supplies := supplies is Dictionary and supplies.get("enabled") is bool and _is_nonneg_int(supplies.get("upkeep")) and supplies.get("stations") is Array
		supplies_btn.visible = is_desktop and valid_supplies
		supplies_btn.disabled = not connected
		if not _desktop_dialogs.has("supplies") and not (supplies is Dictionary and (supplies as Dictionary).has("lastDay")):
			var command: Variant = snapshot.get("command")
			if command is Dictionary and command.get("type") == "advance" and command.get("ok") == true:
				var detail: Variant = command.get("detail")
				if detail is Dictionary and int(detail.get("daysApplied", 0)) > 0 and detail.get("supplyShifts") is Array:
					_last_advance_supply_snapshot = snapshot.duplicate(true)
					_last_advance_supply_bunker = incoming_id
					_last_advance_supply_epoch = incoming_epoch
	var benchmark_btn := _desktop_dialog_buttons.get("benchmark") as Button
	if benchmark_btn:
		benchmark_btn.visible = is_desktop
		benchmark_btn.disabled = not connected or not (snapshot.get("benchmark") is Dictionary)
		benchmark_btn.tooltip_text = "Requires a compatible connected desktop bunker." if benchmark_btn.disabled else ""
	var recruitment_btn := _desktop_dialog_buttons.get("recruitment") as Button
	if recruitment_btn:
		recruitment_btn.visible = is_desktop
		recruitment_btn.disabled = not connected or not (snapshot.get("recruitment") is Dictionary)
		recruitment_btn.tooltip_text = "Requires a connected desktop bunker." if recruitment_btn.disabled else ""
	var trade_btn := _desktop_dialog_buttons.get("trade") as Button
	if trade_btn:
		trade_btn.visible = is_desktop and snapshot.get("trade") is Dictionary
		trade_btn.disabled = not connected


func _disable_desktop_dialog_buttons() -> void:
	for key in _desktop_dialog_buttons:
		var button := _desktop_dialog_buttons[key] as Button
		if button != null and is_instance_valid(button):
			button.disabled = true
