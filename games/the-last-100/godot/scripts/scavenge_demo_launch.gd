extends CanvasLayer
## godot-presentation mini-game entry from the bunker cutaway.
## Opens offline demo scenes. Does not call the kernel; goals remain appliedToKernel false.
## Desktop inventory syncs kernel stocks when a sidecar snapshot is available.

signal dormitory_requested
signal ventilation_requested
signal water_treatment_requested
signal hydroponics_requested
signal generator_requested
signal radio_requested

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const SCENE_PIPE := "res://scenes/pipe_patch.tscn"
const SCENE_POWER := "res://scenes/power_balance.tscn"
const SCENE_RUIN := "res://scenes/ruin_crawl.tscn"
const SCENE_CACHE := "res://scenes/cache_crack.tscn"
const SCENE_CONVOY := "res://scenes/convoy_run.tscn"
const SCENE_EVENT := "res://scenes/event_decision.tscn"
const INCIDENT_VIEW_PATH := "res://scripts/event_decision.gd"
const SCENE_LOOT := "res://scenes/loot_inventory.tscn"
const SCENE_EXPAND := "res://scenes/expand_bay.tscn"
const SCENE_COUNCIL := "res://scenes/council_panel.tscn"
const BUTTON_LABEL := "Scavenge"
const PIPE_LABEL := "Pipe Patch"
const POWER_LABEL := "Power Balance"
const RUIN_LABEL := "Ruin Crawl"
const CACHE_LABEL := "Cache Crack"
const CONVOY_LABEL := "Convoy Run"
const INCIDENT_LABEL := "Incident"
const LOOT_LABEL := "Inventory"
const EXPAND_LABEL := "Expand"
const COUNCIL_LABEL := "Council"
## Left column sits under compact HUD (~120px) and above network toggles.
const COLUMN_TOP := 148.0
const BUTTON_HEIGHT := 48.0
const BUTTON_GAP := 8.0
## Clear compact HUD chips + alert strip so Goals / Expand / Inventory stay readable.
const PHONE_TOP := 158.0
const PHONE_COL_WIDTH := 172.0
const PHONE_COL_GAP := 8.0
const PHONE_BTN_MIN_H := 40.0
const PHONE_BTN_MAX_H := 48.0
const FLOW_CHROME_RESERVE := 76.0
const ACTION_SCROLL_NAME := "ActionScroll"
const ACTION_GRID_NAME := "ActionGrid"
const MOBILE_RAIL_THEME := preload("res://themes/bunker_action_rail.tres")

@onready var scavenge_button: Button = $ScavengeButton
@onready var pipe_button: Button = $PipePatchButton
@onready var power_button: Button = $PowerBalanceButton
@onready var ruin_button: Button = $RuinCrawlButton
@onready var cache_button: Button = $CacheCrackButton
var convoy_button: Button
@onready var incident_button: Button = $IncidentButton
@onready var loot_button: Button = $LootButton
@onready var expand_button: Button = $ExpandButton
@onready var council_button: Button = get_node_or_null("CouncilButton") as Button
@onready var goal_label: Label = get_node_or_null("GoalLabel")

var _action_scroll: ScrollContainer
var _action_grid: GridContainer
var _extra_scroll: ScrollContainer
var _extra_list: GridContainer
var _mobile_action_rail: ColorRect
var _goal_backdrop: ColorRect
var _extra_finger := -1
var _extra_touch_start := Vector2.ZERO
var _extra_touch_last := Vector2.ZERO
var _extra_dragging := false
var _device_status_label: Label
var _info_strip: ColorRect
var _incident_pulse: Tween
var _more_button: Button
var _systems_button: Button
var _sleep_button: Button
var _ventilation_button: Button
var _water_treatment_button: Button
var _hydroponics_button: Button
var _generator_button: Button
var _radio_button: Button
var _systems_open := false
var _more_actions_open := false
var _offline_workshop: bool = OS.has_feature("android")
var _desktop_device_snapshot: Dictionary = {}


func _ready() -> void:
	_ensure_info_strip()
	_ensure_goal_label()
	_ensure_device_status_label()
	_wire_button(scavenge_button, BUTTON_LABEL, _on_scavenge_pressed)
	_wire_button(pipe_button, PIPE_LABEL, _on_pipe_pressed)
	_wire_button(power_button, POWER_LABEL, _on_power_pressed)
	_wire_button(ruin_button, RUIN_LABEL, _on_ruin_pressed)
	_wire_button(cache_button, CACHE_LABEL, _on_cache_pressed)
	_ensure_convoy_button()
	_wire_button(convoy_button, CONVOY_LABEL, _on_convoy_pressed)
	if convoy_button:
		convoy_button.tooltip_text = "Launch an electric convoy expedition across 6 wasteland segments."
	_wire_button(incident_button, INCIDENT_LABEL, _on_incident_pressed)
	_wire_button(loot_button, LOOT_LABEL + " / Workshop" if _offline_workshop else LOOT_LABEL, _on_loot_pressed)
	_wire_button(expand_button, EXPAND_LABEL, _on_expand_pressed)
	_wire_button(council_button, COUNCIL_LABEL, _on_council_pressed)
	if incident_button:
		incident_button.tooltip_text = "Respond to fire or worn equipment."
	if loot_button:
		loot_button.tooltip_text = "Open supplies and Workshop crafting." if _offline_workshop else "Open the supply inventory."
	if expand_button:
		expand_button.tooltip_text = "Spend materials to build rooms, including the Workshop. Desktop posts expand-spend to the live sidecar."
	if council_button:
		council_button.tooltip_text = "Trade, refugee gate, defense, and save/load. Desktop sidecar commands write the live kernel; Android stays offline."
	_refresh_goal_label()
	var host := get_parent().get_node_or_null("HostReportStub")
	if host and host.has_method("uses_live_desktop_state") and host.uses_live_desktop_state():
		apply_desktop_device_snapshot({"pendingEvent": null})
	else:
		refresh_device_status(false)
	_layout_column()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_column):
		viewport.size_changed.connect(_layout_column)
	call_deferred("_pulse_goal_toast_if_needed")


func _ensure_convoy_button() -> void:
	convoy_button = get_node_or_null("ConvoyRunButton") as Button
	if convoy_button != null:
		return
	convoy_button = Button.new()
	convoy_button.name = "ConvoyRunButton"
	convoy_button.text = CONVOY_LABEL
	convoy_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	if cache_button != null:
		convoy_button.theme = cache_button.theme
		convoy_button.offset_left = cache_button.offset_left
		convoy_button.offset_right = cache_button.offset_right
		convoy_button.offset_top = cache_button.offset_bottom + BUTTON_GAP
		convoy_button.offset_bottom = convoy_button.offset_top + BUTTON_HEIGHT
	add_child(convoy_button)


func _ensure_info_strip() -> void:
	if _info_strip != null and is_instance_valid(_info_strip):
		return
	_info_strip = ColorRect.new()
	_info_strip.name = "InfoStrip"
	_info_strip.color = Color(0.07, 0.08, 0.09, 0.55)
	_info_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_info_strip)
	move_child(_info_strip, 0)


func _ensure_goal_label() -> void:
	if goal_label != null:
		return
	_goal_backdrop = ColorRect.new()
	_goal_backdrop.name = "GoalBackdrop"
	_goal_backdrop.color = Color(0.035, 0.045, 0.045, 0.91)
	_goal_backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_goal_backdrop.z_index = 7
	add_child(_goal_backdrop)
	goal_label = Label.new()
	goal_label.name = "GoalLabel"
	goal_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	goal_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	goal_label.z_index = 8
	goal_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	goal_label.add_theme_color_override("font_outline_color", Color(0.03, 0.02, 0.01, 1.0))
	goal_label.add_theme_constant_override("outline_size", 4)
	goal_label.add_theme_font_size_override("font_size", 15)
	goal_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	add_child(goal_label)


func _ensure_device_status_label() -> void:
	if _device_status_label != null and is_instance_valid(_device_status_label):
		return
	_device_status_label = get_node_or_null("DeviceStatusLabel") as Label
	if _device_status_label != null:
		return
	_device_status_label = Label.new()
	_device_status_label.name = "DeviceStatusLabel"
	_device_status_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_device_status_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.INK)
	_device_status_label.add_theme_font_size_override("font_size", 14)
	_device_status_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_device_status_label.tooltip_text = "Room gear wear / fire (presentation). Advance ages maintenance; Incident extinguishes."
	add_child(_device_status_label)


## Called after Advance and bunker refresh so wear/fire stays readable on phone + desktop.
func refresh_device_status(just_ignited: bool = false) -> void:
	_ensure_device_status_label()
	if not _desktop_device_snapshot.is_empty():
		_render_desktop_devices()
		return
	Last100RunState.ensure_loaded()
	var line := Last100RunState.device_status_line()
	if _device_status_label:
		_device_status_label.text = line if line != "" else "Gear: Gen 100% · Pumps 100% · Vent 100%"
		if _offline_workshop:
			var radio := Last100RunState.offline_radio_state()
			if int(radio.deliveredDay) == Last100RunState.day:
				_device_status_label.text += " · Radio delivery +4 food"
			elif radio.blocker == "" and radio.phase in ["call", "deal"]:
				_device_status_label.text += " · Radio contact under More actions"
		if Last100RunState.has_room_fire():
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.ALERT_CRITICAL)
		elif Last100RunState.has_failing_devices():
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.ALERT_CAUTION)
		else:
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.INK)
	_paint_incident_button(just_ignited)
	_refresh_goal_label()


func apply_desktop_device_snapshot(snapshot: Dictionary) -> void:
	_desktop_device_snapshot = {}
	if not snapshot.is_empty():
		_desktop_device_snapshot = {
			"generator": snapshot.get("generator"),
			"pendingEvent": snapshot.get("pendingEvent"),
		}
	refresh_device_status()


func _render_desktop_devices() -> void:
	if _incident_pulse and _incident_pulse.is_valid():
		_incident_pulse.kill()
	if incident_button:
		incident_button.scale = Vector2.ONE
		incident_button.modulate = Color.WHITE
		incident_button.text = INCIDENT_LABEL
		incident_button.tooltip_text = "Check current bunker incidents."
		var pending: Variant = _desktop_device_snapshot.get("pendingEvent")
		if pending is Dictionary and pending.get("severity") in ["critical", "severe"]:
			incident_button.modulate = Color(1.15, 0.63, 0.5)
	var generator: Variant = _desktop_device_snapshot.get("generator")
	_device_status_label.text = ""
	if generator is Dictionary and generator.get("installed") == true:
		_device_status_label.text = "Generator %d/%d" % [int(generator.get("condition", 0)), int(generator.get("conditionMax", 0))]
		if generator.get("status") == "down":
			_device_status_label.text += " · needs repair"
	_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.INK)
	if goal_label:
		goal_label.text = ""


func _paint_incident_button(just_ignited: bool = false) -> void:
	if incident_button == null:
		return
	var on_fire := Last100RunState.has_room_fire()
	var failing := Last100RunState.has_failing_devices()
	if on_fire:
		incident_button.text = "Incident: FIRE!"
		incident_button.modulate = Color(1.15, 0.55, 0.45, 1.0)
		incident_button.tooltip_text = "Room on fire — extinguish here."
	elif failing:
		incident_button.text = "Incident: Repair"
		incident_button.modulate = Color(1.1, 0.95, 0.55, 1.0)
		incident_button.tooltip_text = "Equipment wearing out — service or run hot."
	else:
		incident_button.text = INCIDENT_LABEL
		incident_button.modulate = Color(1, 1, 1, 1)
		incident_button.tooltip_text = "Respond to fire or worn equipment."
	if just_ignited or on_fire:
		_pulse_incident_button()


func _pulse_incident_button() -> void:
	if incident_button == null:
		return
	if _incident_pulse and is_instance_valid(_incident_pulse):
		_incident_pulse.kill()
	incident_button.pivot_offset = incident_button.size * 0.5
	_incident_pulse = create_tween()
	_incident_pulse.set_loops(4)
	_incident_pulse.tween_property(incident_button, "scale", Vector2(1.06, 1.06), 0.18).set_trans(Tween.TRANS_SINE)
	_incident_pulse.tween_property(incident_button, "scale", Vector2.ONE, 0.18).set_trans(Tween.TRANS_SINE)


func _viewport_size() -> Vector2:
	var viewport := get_viewport()
	if viewport == null:
		return Vector2(1280.0, 720.0)
	var size: Vector2 = viewport.get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		return Vector2(1280.0, 720.0)
	return size


func _uses_phone_action_layout(size: Vector2) -> bool:
	# Nothing Phone landscape often reports tablet profile (~1595×720) under stretch/expand.
	# Still pack two columns whenever the device is handheld or the single stack would clip.
	if OS.has_feature("mobile") or OS.has_feature("android"):
		return true
	var profile := Last100ThemeTokens.layout_profile(size)
	if profile == "phone_landscape" or profile == "portrait_unsupported":
		return true
	var single_bottom: float = COLUMN_TOP + float(8) * (BUTTON_HEIGHT + BUTTON_GAP) - BUTTON_GAP
	return single_bottom > size.y - FLOW_CHROME_RESERVE


func _buttons() -> Array[Button]:
	if not _offline_workshop:
		var list: Array[Button] = [
			scavenge_button, pipe_button, power_button, ruin_button,
			cache_button, convoy_button, incident_button, loot_button, expand_button,
		]
		if council_button:
			list.append(council_button)
		return list
	return [
		incident_button, ruin_button, expand_button, loot_button,
		scavenge_button, pipe_button, power_button, cache_button, convoy_button,
	]


func _layout_column() -> void:
	# Keep mini-game buttons clear of top HUD chips, FlowChrome, and overlay toggles.
	# Phone / short landscape: two columns so Expand / Inventory / Incident stay on-screen.
	var size: Vector2 = _viewport_size()
	var phone: bool = _offline_workshop or _uses_phone_action_layout(size)
	var top: float = PHONE_TOP if phone else COLUMN_TOP
	var safe_bottom: float = maxf(top + 120.0, size.y - FLOW_CHROME_RESERVE)
	if phone and _offline_workshop:
		_layout_offline_footer(size)
	elif goal_label:
		# Keep the goal below the alert strip and the right-hand Advance row.
		if phone:
			var grid_right: float = 16.0 + PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP
			# Park Goals/Gear to the right of the toggles, below the alert strip.
			var info_left: float = grid_right + 208.0 if size.y < 610.0 else grid_right + 12.0
			goal_label.offset_left = info_left
			goal_label.offset_top = 160.0
			goal_label.offset_right = maxf(info_left + 1.0, minf(size.x - 16.0, info_left + 360.0))
			goal_label.offset_bottom = 220.0
			if _info_strip:
				_info_strip.offset_left = info_left - 8.0
				_info_strip.offset_top = 152.0
				_info_strip.offset_right = size.x - 8.0
				_info_strip.offset_bottom = 276.0
		else:
			# Keep goals/gear below the HUD alert strip and right of the action rail.
			goal_label.add_theme_font_size_override("font_size", 15)
			goal_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
			goal_label.offset_left = 240.0
			goal_label.offset_top = 136.0
			goal_label.offset_right = minf(size.x - 200.0, 760.0)
			goal_label.offset_bottom = 172.0
			if _info_strip:
				_info_strip.offset_left = 232.0
				_info_strip.offset_top = 128.0
				_info_strip.offset_right = minf(size.x - 8.0, 768.0)
				_info_strip.offset_bottom = 220.0
	if _goal_backdrop and not _offline_workshop:
		_goal_backdrop.hide()
	if _info_strip:
		_info_strip.visible = not _offline_workshop
	if _device_status_label and not _offline_workshop:
		if phone:
			var grid_right2: float = 16.0 + PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP
			var info_left2: float = grid_right2 + 208.0 if size.y < 610.0 else grid_right2 + 12.0
			_device_status_label.offset_left = info_left2
			_device_status_label.offset_top = 228.0
			_device_status_label.offset_right = maxf(info_left2 + 1.0, minf(size.x - 16.0, info_left2 + 360.0))
			_device_status_label.offset_bottom = 268.0
		else:
			_device_status_label.offset_left = 240.0
			_device_status_label.offset_top = 176.0
			_device_status_label.offset_right = minf(size.x - 200.0, 760.0)
			_device_status_label.offset_bottom = 212.0
	var buttons: Array[Button] = _buttons()
	if not _offline_workshop and _mobile_action_rail:
		_mobile_action_rail.hide()
	if phone and _offline_workshop:
		_layout_mobile_actions(top, safe_bottom)
	elif phone:
		if _extra_scroll:
			_extra_scroll.hide()
		_layout_phone_columns(buttons, top, safe_bottom)
	else:
		if _extra_scroll:
			_extra_scroll.hide()
		_layout_desktop_column(buttons, top)
	_ensure_action_buttons_live(buttons)
	if phone and _offline_workshop:
		for button in [scavenge_button, pipe_button, power_button, cache_button, convoy_button]:
			if button:
				button.visible = _more_actions_open
		if council_button:
			council_button.visible = false
	elif _more_button:
		_more_button.visible = false
		if _systems_button:
			_systems_button.visible = false
		if _sleep_button:
			_sleep_button.visible = false
		if _ventilation_button:
			_ventilation_button.visible = false
		if _water_treatment_button:
			_water_treatment_button.visible = false
		if _hydroponics_button:
			_hydroponics_button.visible = false
		if _generator_button:
			_generator_button.visible = false
		if _radio_button:
			_radio_button.visible = false


func _layout_mobile_actions(top: float, safe_bottom: float) -> void:
	if _more_button == null:
		_more_button = Button.new()
		_more_button.name = "MoreActionsButton"
		_more_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		_more_button.pressed.connect(_on_more_actions_pressed)
		add_child(_more_button)
	_more_button.text = "Fewer actions" if _more_actions_open else "More actions"
	if _systems_button == null:
		_systems_button = Button.new()
		_systems_button.name = "SystemsButton"
		_systems_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		_systems_button.focus_mode = Control.FOCUS_ALL
		_systems_button.tooltip_text = "Show or hide power, water and air network lines."
		_systems_button.pressed.connect(_on_systems_pressed)
		add_child(_systems_button)
	if _sleep_button == null:
		_sleep_button = Button.new()
		_sleep_button.name = "SleepBayButton"
		_sleep_button.text = "Sleep bay"
		_sleep_button.tooltip_text = "Open the crew's sleep bay."
		_sleep_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		_sleep_button.focus_mode = Control.FOCUS_ALL
		_sleep_button.pressed.connect(_on_sleep_bay_pressed)
		add_child(_sleep_button)
	_sleep_button.visible = _more_actions_open
	_sleep_button.z_index = 8
	if _ventilation_button == null:
		_ventilation_button = Button.new()
		_ventilation_button.name = "VentilationButton"
		_ventilation_button.text = "Ventilation"
		_ventilation_button.tooltip_text = "Assign a crew member to run the air supply."
		_ventilation_button.pressed.connect(func() -> void: ventilation_requested.emit())
		add_child(_ventilation_button)
	_ventilation_button.visible = _more_actions_open
	_ventilation_button.z_index = 8
	if _water_treatment_button == null:
		_water_treatment_button = Button.new()
		_water_treatment_button.name = "WaterTreatmentButton"
		_water_treatment_button.text = "Water treatment"
		_water_treatment_button.tooltip_text = "Assign a crew member to run the water pumps."
		_water_treatment_button.pressed.connect(func() -> void: water_treatment_requested.emit())
		add_child(_water_treatment_button)
	_water_treatment_button.visible = _more_actions_open
	_water_treatment_button.z_index = 8
	if _hydroponics_button == null:
		_hydroponics_button = Button.new()
		_hydroponics_button.name = "HydroponicsButton"
		_hydroponics_button.text = "Hydroponics"
		_hydroponics_button.tooltip_text = "Check food production and assign a grower."
		_hydroponics_button.pressed.connect(func() -> void: hydroponics_requested.emit())
		add_child(_hydroponics_button)
	_hydroponics_button.visible = _more_actions_open
	_hydroponics_button.z_index = 8
	if _generator_button == null:
		_generator_button = Button.new()
		_generator_button.name = "GeneratorRoomButton"
		_generator_button.text = "Generator"
		_generator_button.tooltip_text = "Burn fuel to replenish the power reserve."
		_generator_button.pressed.connect(func() -> void: generator_requested.emit())
		add_child(_generator_button)
	_generator_button.visible = _more_actions_open
	_generator_button.z_index = 8
	if _radio_button == null:
		_radio_button = Button.new()
		_radio_button.name = "RadioButton"
		_radio_button.text = "Radio"
		_radio_button.tooltip_text = "Listen for nearby Compact bunkers."
		_radio_button.pressed.connect(func() -> void: radio_requested.emit())
		add_child(_radio_button)
	_radio_button.visible = _more_actions_open
	_radio_button.z_index = 8
	_systems_button.text = "Close networks" if _systems_open else "Network lines"
	var network := _network_overlay()
	_systems_button.visible = network != null and network.has_method("set_systems_panel_visible")
	_systems_button.z_index = 8
	_more_button.visible = true
	_more_button.z_index = 8
	var buttons := _buttons()
	_restore_buttons_to_layer(buttons)
	if _more_button.get_parent() != self:
		_more_button.reparent(self)
	if _systems_button.get_parent() != self:
		_systems_button.reparent(self)
	if _sleep_button.get_parent() != self:
		_sleep_button.reparent(self)
	if _ventilation_button.get_parent() != self:
		_ventilation_button.reparent(self)
	if _water_treatment_button.get_parent() != self:
		_water_treatment_button.reparent(self)
	if _radio_button.get_parent() != self:
		_radio_button.reparent(self)
	if _hydroponics_button.get_parent() != self:
		_hydroponics_button.reparent(self)
	if _generator_button.get_parent() != self:
		_generator_button.reparent(self)
	var extras: Array[Button] = [buttons[4], buttons[5], buttons[6], buttons[7], convoy_button, _sleep_button, _generator_button, _ventilation_button, _water_treatment_button, _hydroponics_button, _radio_button]
	var available := maxf(120.0, safe_bottom - top)
	var row_gap := 5.5
	var extent := get_viewport().get_visible_rect().size
	var physical := Vector2(get_window().size)
	var scale := maxf(0.01, minf(physical.x / maxf(extent.x, 1.0), physical.y / maxf(extent.y, 1.0)))
	var h := maxf(48.0, ceilf(49.0 / scale))
	# Reserve the edge for controls and preserve the central cutaway for room taps.
	var grid_width := PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP
	var action_left := maxf(0.0, extent.x - grid_width - 24.0)
	var core: Array[Button] = [buttons[0], buttons[1], buttons[2], buttons[3], _more_button, _systems_button]
	for button in core + extras:
		button.theme = MOBILE_RAIL_THEME
		button.clip_text = true
	var core_bottom := top + 3.0 * h + 2.0 * row_gap
	var extra_top := top + 3.0 * (h + row_gap)
	var extra_bottom := minf(safe_bottom, extra_top + 4.0 * h + 3.0 * row_gap)
	var rail_bottom := extra_bottom if _more_actions_open else minf(safe_bottom, core_bottom)
	_layout_mobile_action_rail(Rect2(action_left - 8.0, top - 4.0, grid_width + 16.0, rail_bottom - top + 12.0))
	if _extra_scroll:
		_extra_scroll.hide()
	if h * 3.0 + row_gap * 2.0 > available:
		# Extreme short viewport: retain the existing focusable scroll fallback.
		_ensure_action_scroll(top, safe_bottom, PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP, action_left)
		var ordered := core
		if _more_actions_open:
			ordered.append_array(extras)
		for button in ordered:
			if button.get_parent() != _action_grid:
				button.reparent(_action_grid)
			_action_grid.move_child(button, _action_grid.get_child_count() - 1)
			button.custom_minimum_size = Vector2(PHONE_COL_WIDTH, h)
			button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		return
	# The four primary actions, More and Systems stay pinned in three rows.
	for i in range(4):
		var button := buttons[i]
		button.custom_minimum_size = Vector2(PHONE_COL_WIDTH, h)
		button.position = Vector2(action_left + (i % 2) * (PHONE_COL_WIDTH + PHONE_COL_GAP), top + (i / 2) * (h + row_gap))
		button.size = Vector2(PHONE_COL_WIDTH, h)
	for entry in [[_more_button, 0], [_systems_button, 1]]:
		var button: Button = entry[0]
		button.custom_minimum_size = Vector2(PHONE_COL_WIDTH, h)
		button.position = Vector2(action_left + int(entry[1]) * (PHONE_COL_WIDTH + PHONE_COL_GAP), top + 2.0 * (h + row_gap))
		button.size = Vector2(PHONE_COL_WIDTH, h)
	if _more_actions_open:
		_ensure_extra_scroll(extra_top, extra_bottom, grid_width, action_left)
		var extra_btn_w := floorf((grid_width - PHONE_COL_GAP - 16.0) * 0.5)
		for button in extras:
			if button.get_parent() != _extra_list:
				button.reparent(_extra_list)
			_extra_list.move_child(button, _extra_list.get_child_count() - 1)
			button.custom_minimum_size = Vector2(extra_btn_w, h)
			button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			button.visible = true
		_extra_list.queue_sort()
		_extra_scroll.queue_sort()
		_refresh_extra_scroll_range.call_deferred()


func _layout_mobile_action_rail(bounds: Rect2) -> void:
	if _mobile_action_rail == null:
		_mobile_action_rail = ColorRect.new()
		_mobile_action_rail.name = "MobileActionRail"
		_mobile_action_rail.color = Color(0.082, 0.102, 0.106, 0.96)
		_mobile_action_rail.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_mobile_action_rail.z_index = 7
		add_child(_mobile_action_rail)
	_mobile_action_rail.position = bounds.position
	_mobile_action_rail.size = bounds.size
	_mobile_action_rail.show()


func _refresh_extra_scroll_range() -> void:
	if _extra_scroll and _extra_scroll.visible and _extra_list:
		var bar := _extra_scroll.get_v_scroll_bar()
		bar.max_value = _extra_list.get_combined_minimum_size().y
		bar.page = _extra_scroll.size.y
		bar.visible = bar.max_value > bar.page


func _ensure_extra_scroll(top: float, bottom: float, width: float, left: float) -> void:
	if _extra_scroll == null:
		_extra_scroll = ScrollContainer.new()
		_extra_scroll.name = "ExtraActionsScroll"
		_extra_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		_extra_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
		_extra_scroll.follow_focus = true
		_extra_scroll.z_index = 8
		add_child(_extra_scroll)
		_extra_list = GridContainer.new()
		_extra_list.name = "ExtraActionsList"
		_extra_list.columns = 2
		_extra_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_extra_list.add_theme_constant_override("h_separation", int(PHONE_COL_GAP))
		_extra_list.add_theme_constant_override("v_separation", 6)
		_extra_scroll.add_child(_extra_list)
	_extra_scroll.offset_left = left
	_extra_scroll.offset_top = top
	_extra_scroll.offset_right = left + width + 8.0
	_extra_scroll.offset_bottom = maxf(top + 1.0, bottom)
	_extra_scroll.show()


func _input(event: InputEvent) -> void:
	if not _offline_workshop or _extra_scroll == null or not _extra_scroll.is_visible_in_tree():
		return
	var crew := get_parent().get_node_or_null("InhabitantStrip/InhabitantDetail") as Control
	if crew and crew.is_visible_in_tree():
		if _extra_dragging:
			_extra_list.propagate_notification(Control.NOTIFICATION_SCROLL_END)
		_extra_finger = -1
		_extra_dragging = false
		return
	if event is InputEventScreenTouch:
		var touch := event as InputEventScreenTouch
		if touch.pressed and _extra_finger < 0 and _extra_scroll.get_global_rect().has_point(touch.position):
			_extra_finger = touch.index
			_extra_touch_start = touch.position
			_extra_touch_last = touch.position
			_extra_dragging = false
		elif not touch.pressed and touch.index == _extra_finger:
			if _extra_dragging:
				_extra_list.propagate_notification(Control.NOTIFICATION_SCROLL_END)
				get_viewport().set_input_as_handled()
			_extra_finger = -1
	elif event is InputEventScreenDrag:
		var drag := event as InputEventScreenDrag
		if drag.index != _extra_finger:
			return
		var delta := drag.position - _extra_touch_start
		if not _extra_dragging and delta.length() >= 12.0 and absf(delta.y) > absf(delta.x):
			_extra_dragging = true
			_extra_list.propagate_notification(Control.NOTIFICATION_SCROLL_BEGIN)
		if _extra_dragging:
			_extra_scroll.scroll_vertical -= int(round(drag.position.y - _extra_touch_last.y))
			get_viewport().set_input_as_handled()
		_extra_touch_last = drag.position


func _on_sleep_bay_pressed() -> void:
	dormitory_requested.emit()


func restore_radio_focus() -> void:
	if _radio_button and _radio_button.is_visible_in_tree():
		_radio_button.grab_focus()


func _network_overlay() -> Node:
	return get_parent().get_node_or_null("NetworkOverlay") if get_parent() else null


func _on_systems_pressed() -> void:
	var overlay := _network_overlay()
	if overlay == null or not overlay.has_method("set_systems_panel_visible"):
		return
	var panel := overlay.get_node_or_null("OverlayToggles/Toggles") as Control
	if _systems_open and panel:
		var focused := get_viewport().gui_get_focus_owner()
		if focused and panel.is_ancestor_of(focused):
			_systems_button.grab_focus()
	_systems_open = not _systems_open
	overlay.call("set_systems_panel_visible", _systems_open)
	_systems_button.text = "Close networks" if _systems_open else "Network lines"


func _on_more_actions_pressed() -> void:
	if _more_actions_open:
		var focused := get_viewport().gui_get_focus_owner()
		if focused in [scavenge_button, pipe_button, power_button, cache_button, convoy_button, _sleep_button, _generator_button, _ventilation_button, _water_treatment_button, _hydroponics_button, _radio_button]:
			_more_button.grab_focus()
	_more_actions_open = not _more_actions_open
	_layout_column()
	_refresh_goal_label()


func _layout_desktop_column(buttons: Array[Button], top: float) -> void:
	_restore_buttons_to_layer(buttons)
	# Keep the now-9-button rail above the Power/Water/Air toggles at y=600.
	var count: int = buttons.size()
	var gap: float = 6.0
	var rail_bottom: float = 596.0
	var available: float = maxf(120.0, rail_bottom - top)
	var height: float = clampf(
		(available - gap * float(maxi(0, count - 1))) / float(maxi(1, count)),
		36.0,
		BUTTON_HEIGHT,
	)
	for i in range(count):
		var button: Button = buttons[i]
		if button == null:
			continue
		button.custom_minimum_size = Vector2.ZERO
		button.size_flags_horizontal = Control.SIZE_FILL
		button.size_flags_vertical = Control.SIZE_FILL
		var y: float = top + float(i) * (height + gap)
		button.offset_left = 16.0
		button.offset_top = y
		button.offset_right = 220.0
		button.offset_bottom = y + height


func _layout_phone_columns(buttons: Array[Button], top: float, safe_bottom: float) -> void:
	# Keep a true two-column grid; 9 buttons need 5 rows, not 3 columns.
	var rows: int = maxi(1, int(ceil(float(buttons.size()) / 2.0)))
	var available: float = maxf(96.0, safe_bottom - top)
	var gap: float = 6.0
	var h: float = clampf((available - gap * float(rows - 1)) / float(rows), PHONE_BTN_MIN_H, PHONE_BTN_MAX_H)
	var content_h: float = float(rows) * h + float(rows - 1) * gap
	var need_scroll: bool = content_h > available + 0.5
	var col_w: float = PHONE_COL_WIDTH
	var grid_w: float = col_w * 2.0 + PHONE_COL_GAP

	if need_scroll:
		_ensure_action_scroll(top, safe_bottom, grid_w)
		_host_buttons_in_grid(buttons, col_w, h, gap)
		return

	_restore_buttons_to_layer(buttons)
	for i in range(buttons.size()):
		var button: Button = buttons[i]
		if button == null:
			continue
		button.custom_minimum_size = Vector2(col_w, h)
		button.size_flags_horizontal = Control.SIZE_FILL
		button.size_flags_vertical = Control.SIZE_FILL
		var col: int = i / rows
		var row: int = i % rows
		var x: float = 16.0 + float(col) * (col_w + PHONE_COL_GAP)
		var y: float = top + float(row) * (h + gap)
		button.offset_left = x
		button.offset_top = y
		button.offset_right = x + col_w
		button.offset_bottom = y + h


func _ensure_action_scroll(top: float, safe_bottom: float, grid_w: float, left: float = 16.0) -> void:
	if _action_scroll == null or not is_instance_valid(_action_scroll):
		_action_scroll = get_node_or_null(ACTION_SCROLL_NAME) as ScrollContainer
	if _action_scroll == null:
		_action_scroll = ScrollContainer.new()
		_action_scroll.name = ACTION_SCROLL_NAME
		_action_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		_action_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
		_action_scroll.follow_focus = true
		add_child(_action_scroll)
	_action_scroll.visible = true
	_action_scroll.offset_left = left
	_action_scroll.offset_top = top
	_action_scroll.offset_right = left + grid_w + 8.0
	_action_scroll.offset_bottom = safe_bottom
	if _action_grid == null or not is_instance_valid(_action_grid):
		_action_grid = _action_scroll.get_node_or_null(ACTION_GRID_NAME) as GridContainer
	if _action_grid == null:
		_action_grid = GridContainer.new()
		_action_grid.name = ACTION_GRID_NAME
		_action_scroll.add_child(_action_grid)
	_action_grid.columns = 2
	_action_grid.add_theme_constant_override("h_separation", int(PHONE_COL_GAP))
	_action_grid.add_theme_constant_override("v_separation", 6)


func _host_buttons_in_grid(buttons: Array[Button], col_w: float, h: float, gap: float) -> void:
	if _action_grid == null:
		return
	_action_grid.add_theme_constant_override("v_separation", int(gap))
	# Grid fills column-major visual order: left column then right.
	# GridContainer is row-major; feed left/right pairs so both 8-action and
	# 9-action (Council) layouts stay in two columns with column-major priority.
	var rows: int = maxi(1, int(ceil(float(buttons.size()) / 2.0)))
	var order: Array[int] = []
	for row in range(rows):
		order.append(row)
		if row + rows < buttons.size():
			order.append(row + rows)
	var child_i: int = 0
	for index in order:
		if index >= buttons.size():
			continue
		var button: Button = buttons[index]
		if button == null:
			continue
		if button.get_parent() != _action_grid:
			if button.get_parent():
				button.get_parent().remove_child(button)
			_action_grid.add_child(button)
		elif button.get_index() != child_i:
			_action_grid.move_child(button, child_i)
		button.custom_minimum_size = Vector2(col_w, h)
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.size_flags_vertical = 0
		child_i += 1


func _restore_buttons_to_layer(buttons: Array[Button]) -> void:
	for button in buttons:
		if button == null:
			continue
		if button.get_parent() != self:
			if button.get_parent():
				button.get_parent().remove_child(button)
			add_child(button)
	if _action_scroll and is_instance_valid(_action_scroll):
		_action_scroll.visible = false


func _ensure_action_buttons_live(buttons: Array[Button]) -> void:
	## Inventory / Expand / Incident must stay visible + tappable on phone landscape.
	for button in buttons:
		if button == null:
			continue
		button.visible = true
		button.disabled = false
		button.mouse_filter = Control.MOUSE_FILTER_STOP
		button.z_index = maxi(button.z_index, 8)


func _wire_button(button: Button, label: String, handler: Callable) -> void:
	if button == null:
		return
	# Avoid Godot auto-translate turning captions into "_Scavenge" / "_Pipe Patch".
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.text = label
	if not button.pressed.is_connected(handler):
		button.pressed.connect(handler)
	Last100PresentationJuice.attach_press_scale(button)


func _refresh_goal_label() -> void:
	if goal_label == null:
		return
	if not _desktop_device_snapshot.is_empty():
		goal_label.text = ""
		return
	var goals := Last100PresentationGoals.active_summary()
	if not _offline_workshop:
		goal_label.text = goals
		return
	var guidance := _guidance_text(
		Last100RunState.has_room_fire(), Last100RunState.has_failing_devices(),
		Last100RunState.has_built_room(Last100RunState.WORKSHOP_ROOM_ID),
		Last100RunState.has_extinguisher_item(), Last100RunState.can_afford(Last100RunState.EXTINGUISHER_COST)
	)
	goal_label.text = guidance
	goal_label.tooltip_text = goals


func _layout_offline_footer(viewport_size: Vector2) -> void:
	# Leave the crew card strip on the left and the day badge on the right.
	var physical := Vector2(get_window().size)
	var scale := maxf(0.01, minf(physical.x / viewport_size.x, physical.y / viewport_size.y))
	var font_size := clampi(ceili(14.0 / scale), 17, 28)
	var line_height := ceilf(goal_label.get_theme_font("font").get_height(font_size)) + 2.0
	var footer_height := line_height * 2.0 + 4.0
	var footer := Rect2(472.0, viewport_size.y - footer_height - 6.0, maxf(1.0, viewport_size.x - 628.0), footer_height)
	_goal_backdrop.position = footer.position
	_goal_backdrop.size = footer.size
	_goal_backdrop.show()
	var line := Rect2(footer.position + Vector2(10.0, 2.0), Vector2(maxf(1.0, footer.size.x - 20.0), line_height))
	for label in [goal_label, _device_status_label]:
		if label == null:
			continue
		label.autowrap_mode = TextServer.AUTOWRAP_OFF
		label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		label.z_index = _goal_backdrop.z_index + 1
		label.add_theme_font_size_override("font_size", font_size)
		label.position = line.position
		label.size = line.size
		line.position.y += line.size.y


func _confirmed_shortage_guidance() -> String:
	var receipt: Dictionary = Last100RunState.ventilation_state().lastDay
	var shortages: Variant = receipt.get("shortages", {})
	if int(receipt.get("day", 0)) != Last100RunState.day or not shortages is Dictionary:
		return ""
	var stock := Last100RunState.get_survival_chips()
	var mouths := Last100RunState.presentation_mouths()
	var food_short := int(shortages.get("food", 0)) > 0 and int(stock.get("food", 0)) < mouths
	if food_short:
		for item in Last100RunState.item_instances:
			if item is Dictionary and str(item.get("category", "")) == "food":
				return "Food shortage · Inventory → use food"
	if int(shortages.get("air", 0)) > 0 and int(stock.get("air", 0)) < mouths:
		return "Air shortage · More actions → scroll to Ventilation" if not _more_actions_open else "Air shortage · Scroll to Ventilation"
	if int(shortages.get("water", 0)) > 0 and int(stock.get("water", 0)) < mouths:
		return "Water shortage · More actions → scroll to Water treatment" if not _more_actions_open else "Water shortage · Scroll to Water treatment"
	if food_short:
		return "Food shortage · More actions → Scavenge" if not _more_actions_open else "Food shortage · Open Scavenge"
	return ""


func _guidance_text(fire: bool, failing: bool, workshop: bool, extinguisher: bool, supplies: bool) -> String:
	if fire:
		var count := Last100RoomDevices.list_burning(Last100RunState.room_devices).size()
		var urgency := "%d fires · " % count if count > 1 else ""
		if extinguisher:
			return urgency + "Open Incident · Use your extinguisher"
		if Last100RunState.material_amount("spare-parts") == 0:
			return urgency + ("Scavenge for parts · then Incident" if _more_actions_open else "More actions → Scavenge · then Incident")
		return urgency + "Open Incident · Use spare-parts foam"
	var shortage_guidance := _confirmed_shortage_guidance()
	if not shortage_guidance.is_empty():
		return shortage_guidance
	var power := int(Last100RunState.get_survival_chips().get("power", 0))
	if power < Last100RunState.ADVANCE_POWER_DRAIN:
		return _power_recovery_guidance()
	if failing:
		if Last100RunState.material_amount("spare-parts") == 0:
			return "Scavenge for parts · then Incident" if _more_actions_open else "More actions → Scavenge for parts"
		return "Open Incident to service worn equipment"
	if power < Last100RunState.ANDROID_GENERATOR_POWER:
		return _power_recovery_guidance()
	if not workshop:
		return "Ruin Crawl for materials · Expand to build a Workshop"
	if not extinguisher:
		if Last100RunState.kernel_materials_synced:
			return "Ruin Crawl for supplies · Incident for hazards"
		if not supplies:
			return "Ruin Crawl for metal and construction material"
		return "Open Inventory / Workshop to craft an extinguisher"
	return "Extinguisher ready · Keep in reserve for fires"

func _power_recovery_guidance() -> String:
	var state := Last100RunState.android_generator_state()
	match str(state.get("blocker", "unavailable")):
		"":
			return "Power low · Run the generator"
		"fuel":
			return "Power low · Earn fuel in Power Balance"
		"condition":
			return "Generator offline · Open Incident to repair" if Last100RunState.material_amount("spare-parts") > 0 else "Generator offline · Scavenge parts for Incident"
		"fire":
			return "Generator on fire · Open Incident"
		_:
			return "Generator unavailable · Check generator"


func _pulse_goal_toast_if_needed() -> void:
	_refresh_goal_label()
	if not Last100PresentationGoals.consume_pending_pulse():
		return
	var hud := get_parent().get_node_or_null("HUD") if get_parent() else null
	if hud:
		Last100PresentationJuice.pulse_alert_strip(hud)
	if goal_label:
		var tween := create_tween()
		goal_label.modulate = Last100ThemeTokens.GOLD
		tween.tween_property(goal_label, "modulate", Color(1, 1, 1, 1), 0.55).set_trans(Tween.TRANS_SINE)


func _on_scavenge_pressed() -> void:
	_open(SCENE_SCAVENGE)


func _on_pipe_pressed() -> void:
	_open(SCENE_PIPE)


func _on_power_pressed() -> void:
	_open(SCENE_POWER)


func _on_ruin_pressed() -> void:
	_open(SCENE_RUIN)


func _on_cache_pressed() -> void:
	_open(SCENE_CACHE)


func _on_convoy_pressed() -> void:
	_open(SCENE_CONVOY)


func _on_incident_pressed() -> void:
	var incident_script: Variant = load(INCIDENT_VIEW_PATH)
	if incident_script != null:
		incident_script.set("require_host_on_open", not _desktop_device_snapshot.is_empty())
	_open(SCENE_EVENT)


func _on_loot_pressed() -> void:
	_open(SCENE_LOOT)


func _on_expand_pressed() -> void:
	_open(SCENE_EXPAND)


func _on_council_pressed() -> void:
	_open(SCENE_COUNCIL)


func _open(scene_path: String) -> void:
	## Soft fade + press-scale already on the button — feels like the bunker reacted.
	Last100PresentationJuice.change_scene(scene_path)
