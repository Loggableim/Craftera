extends CanvasLayer
## godot-presentation mini-game entry from the bunker cutaway.
## Opens offline demo scenes. Does not call the kernel.

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const SCENE_PIPE := "res://scenes/pipe_patch.tscn"
const SCENE_POWER := "res://scenes/power_balance.tscn"
const SCENE_RUIN := "res://scenes/ruin_crawl.tscn"
const SCENE_CACHE := "res://scenes/cache_crack.tscn"
const SCENE_EVENT := "res://scenes/event_decision.tscn"
const SCENE_LOOT := "res://scenes/loot_inventory.tscn"
const SCENE_EXPAND := "res://scenes/expand_bay.tscn"
const SCENE_COUNCIL := "res://scenes/council_panel.tscn"
const BUTTON_LABEL := "Scavenge"
const PIPE_LABEL := "Pipe Patch"
const POWER_LABEL := "Power Balance"
const RUIN_LABEL := "Ruin Crawl"
const CACHE_LABEL := "Cache Crack"
const INCIDENT_LABEL := "Incident"
const LOOT_LABEL := "Inventory"
const EXPAND_LABEL := "Expand"
const COUNCIL_LABEL := "Council"
## Left column sits under compact HUD (~120px) and above network toggles.
const COLUMN_TOP := 148.0
const BUTTON_HEIGHT := 48.0
const BUTTON_GAP := 8.0
## Clear compact HUD chips + alert strip so Goals / Expand / Inventory stay readable.
const PHONE_TOP := 152.0
const PHONE_COL_WIDTH := 172.0
const PHONE_COL_GAP := 8.0
const PHONE_BTN_MIN_H := 40.0
const PHONE_BTN_MAX_H := 48.0
const FLOW_CHROME_RESERVE := 76.0
const ACTION_SCROLL_NAME := "ActionScroll"
const ACTION_GRID_NAME := "ActionGrid"

@onready var scavenge_button: Button = $ScavengeButton
@onready var pipe_button: Button = $PipePatchButton
@onready var power_button: Button = $PowerBalanceButton
@onready var ruin_button: Button = $RuinCrawlButton
@onready var cache_button: Button = $CacheCrackButton
@onready var incident_button: Button = $IncidentButton
@onready var loot_button: Button = $LootButton
@onready var expand_button: Button = $ExpandButton
@onready var council_button: Button = get_node_or_null("CouncilButton") as Button
@onready var goal_label: Label = get_node_or_null("GoalLabel")

var _action_scroll: ScrollContainer
var _action_grid: GridContainer
var _device_status_label: Label
var _info_strip: ColorRect
var _incident_pulse: Tween


func _ready() -> void:
	_ensure_info_strip()
	_ensure_goal_label()
	_ensure_device_status_label()
	_wire_button(scavenge_button, BUTTON_LABEL, _on_scavenge_pressed)
	_wire_button(pipe_button, PIPE_LABEL, _on_pipe_pressed)
	_wire_button(power_button, POWER_LABEL, _on_power_pressed)
	_wire_button(ruin_button, RUIN_LABEL, _on_ruin_pressed)
	_wire_button(cache_button, CACHE_LABEL, _on_cache_pressed)
	_wire_button(incident_button, INCIDENT_LABEL, _on_incident_pressed)
	_wire_button(loot_button, LOOT_LABEL, _on_loot_pressed)
	_wire_button(expand_button, EXPAND_LABEL, _on_expand_pressed)
	_wire_button(council_button, COUNCIL_LABEL, _on_council_pressed)
	if incident_button:
		incident_button.tooltip_text = "Opens fire/wear Incident when gear fails. Desktop posts event-choose (appliedToKernel true when sidecar is up)."
	if loot_button:
		loot_button.tooltip_text = "Opens the loot inventory panel. Desktop syncs kernel stocks from sidecar (appliedToKernel true); conditioned cards stay presentation. Android / sidecar-down stay local."
	if expand_button:
		expand_button.tooltip_text = "Spend looted materials to expand dim bays. Desktop posts expand-spend (appliedToKernel true when sidecar is up)."
	if council_button:
		council_button.tooltip_text = "Trade, refugee gate, defense, and save/load. Desktop sidecar commands write the live kernel; Android stays offline."
	_refresh_goal_label()
	refresh_device_status(false)
	_layout_column()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_column):
		viewport.size_changed.connect(_layout_column)
	call_deferred("_pulse_goal_toast_if_needed")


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
	goal_label = Label.new()
	goal_label.name = "GoalLabel"
	goal_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	goal_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	goal_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	goal_label.add_theme_font_size_override("font_size", 13)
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
	Last100RunState.ensure_loaded()
	var line := Last100RunState.device_status_line()
	if _device_status_label:
		_device_status_label.text = line if line != "" else "Gear: Gen 100% · Pumps 100% · Vent 100%"
		if Last100RunState.has_room_fire():
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.ALERT_CRITICAL)
		elif Last100RunState.has_failing_devices():
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.ALERT_CAUTION)
		else:
			_device_status_label.add_theme_color_override("font_color", Last100ThemeTokens.INK)
	_paint_incident_button(just_ignited)


func _paint_incident_button(just_ignited: bool = false) -> void:
	if incident_button == null:
		return
	var on_fire := Last100RunState.has_room_fire()
	var failing := Last100RunState.has_failing_devices()
	if on_fire:
		incident_button.text = "Incident · FIRE"
		incident_button.modulate = Color(1.15, 0.55, 0.45, 1.0)
		incident_button.tooltip_text = "Room on fire — extinguish here."
	elif failing:
		incident_button.text = "Incident · Wear"
		incident_button.modulate = Color(1.1, 0.95, 0.55, 1.0)
		incident_button.tooltip_text = "Equipment wearing out — service or run hot."
	else:
		incident_button.text = INCIDENT_LABEL
		incident_button.modulate = Color(1, 1, 1, 1)
		incident_button.tooltip_text = "Opens fire/wear Incident when gear fails. Desktop posts event-choose when sidecar is up."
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
	return [
		scavenge_button, pipe_button, power_button, ruin_button, cache_button,
		incident_button, loot_button, expand_button, council_button,
	]


func _layout_column() -> void:
	# Keep mini-game buttons clear of top HUD chips, FlowChrome, and overlay toggles.
	# Phone / short landscape: two columns so Expand / Inventory / Incident stay on-screen.
	var size: Vector2 = _viewport_size()
	var phone: bool = _uses_phone_action_layout(size)
	var top: float = PHONE_TOP if phone else COLUMN_TOP
	var safe_bottom: float = maxf(top + 120.0, size.y - FLOW_CHROME_RESERVE)
	if goal_label:
		# Sit to the right of the action rail on phone so the alert strip does not cover Goals.
		if phone:
			var grid_right: float = 16.0 + PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP
			# Park Goals/Gear to the right of the toggles, below the alert strip.
			var info_left: float = grid_right + 208.0
			goal_label.offset_left = info_left
			goal_label.offset_top = 160.0
			goal_label.offset_right = minf(size.x - 16.0, info_left + 360.0)
			goal_label.offset_bottom = 220.0
			if _info_strip:
				_info_strip.offset_left = info_left - 8.0
				_info_strip.offset_top = 152.0
				_info_strip.offset_right = size.x - 8.0
				_info_strip.offset_bottom = 276.0
		else:
			# Keep goals/gear below the HUD alert strip and right of the action rail.
			goal_label.offset_left = 240.0
			goal_label.offset_top = 136.0
			goal_label.offset_right = minf(size.x - 200.0, 760.0)
			goal_label.offset_bottom = 172.0
			if _info_strip:
				_info_strip.offset_left = 232.0
				_info_strip.offset_top = 128.0
				_info_strip.offset_right = minf(size.x - 8.0, 768.0)
				_info_strip.offset_bottom = 220.0
	if _device_status_label:
		if phone:
			var grid_right2: float = 16.0 + PHONE_COL_WIDTH * 2.0 + PHONE_COL_GAP
			var info_left2: float = grid_right2 + 208.0
			_device_status_label.offset_left = info_left2
			_device_status_label.offset_top = 228.0
			_device_status_label.offset_right = minf(size.x - 16.0, info_left2 + 360.0)
			_device_status_label.offset_bottom = 268.0
		else:
			_device_status_label.offset_left = 240.0
			_device_status_label.offset_top = 176.0
			_device_status_label.offset_right = minf(size.x - 200.0, 760.0)
			_device_status_label.offset_bottom = 212.0
	var buttons: Array[Button] = _buttons()
	if phone:
		_layout_phone_columns(buttons, top, safe_bottom)
	else:
		_layout_desktop_column(buttons, top)
	_ensure_action_buttons_live(buttons)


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


func _ensure_action_scroll(top: float, safe_bottom: float, grid_w: float) -> void:
	if _action_scroll == null or not is_instance_valid(_action_scroll):
		_action_scroll = get_node_or_null(ACTION_SCROLL_NAME) as ScrollContainer
	if _action_scroll == null:
		_action_scroll = ScrollContainer.new()
		_action_scroll.name = ACTION_SCROLL_NAME
		_action_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		_action_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_AUTO
		add_child(_action_scroll)
	_action_scroll.visible = true
	_action_scroll.offset_left = 16.0
	_action_scroll.offset_top = top
	_action_scroll.offset_right = 16.0 + grid_w + 8.0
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
	# GridContainer is row-major; feed left/right pairs so the 9th action
	# (Council) stays in column two and no third column is created.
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
	goal_label.text = Last100PresentationGoals.active_summary()
	goal_label.tooltip_text = "Rotating presentation goals — appliedToKernel false."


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


func _on_incident_pressed() -> void:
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
