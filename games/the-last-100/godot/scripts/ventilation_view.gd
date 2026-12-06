extends CanvasLayer
## Offline room presentation. The owner applies current projections and commits requests.

signal operator_requested(id: String)
signal generation_requested(revision: int)
signal fuel_requested
signal upgrade_requested

const ART_PATH := "res://assets/bunker/rooms/ventilation-base.png"
const WATER_ART_PATH := "res://assets/bunker/rooms/water-treatment-base.png"
const HYDROPONICS_ART_PATH := "res://assets/bunker/rooms/hydroponics-base.png"
const GENERATOR_ART_PATH := "res://assets/bunker/rooms/generator-base.png"
const READY_INK := Color("#d6edb6")
const READY_LED := Color("#91be54")
const BLOCKED_LED := Color("#e66b4b")
const DEFAULT_RATED_OUTPUT := 8
const DEFAULT_AIR_POWER := 3
const DEFAULT_WATER_POWER := 2
const BLOCKED_INK := Color("#ffcd98")

@onready var _screen: ColorRect = $Screen
@onready var _art: TextureRect = $Screen/RoomArt
@onready var _fallback_art: Control = $Screen/RoomFallback
@onready var _frame: PanelContainer = $Screen/Console/Fields/OperatorRow/PortraitFrame
@onready var _operator_art: TextureRect = $Screen/Console/Fields/OperatorRow/PortraitFrame/Portrait
@onready var _back: Button = $Screen/Back
@onready var _operator: OptionButton = $Screen/Console/Fields/OperatorRow/Operator
@onready var _title: Label = $Screen/Console/Fields/Title
@onready var _stock: Label = $Screen/Console/Fields/Stock
@onready var _need: Label = $Screen/Console/Fields/Need
@onready var _cost: Label = $Screen/Console/Fields/Cost
@onready var _indicator: ColorRect = $Screen/Console/Fields/ShiftStatus/Indicator
@onready var _readiness: Label = $Screen/Console/Fields/ShiftStatus/Readiness
@onready var _history: ScrollContainer = $Screen/Console/Fields/History
@onready var _result: Label = $Screen/Console/Fields/History/Result
@onready var _run_button: Button = $Screen/Console/Fields/GeneratorActions/Run
@onready var _fuel_button: Button = $Screen/Console/Fields/GeneratorActions/Fuel

var _upgrade := Button.new()
var _upgrade_art: Array[TextureRect] = []
var _snapshot: Dictionary = {}
var _confirmed_selection := 0
var _resource := "air"
var _history_finger := -1
var _history_scroll_offset := 0.0


func _ready() -> void:
	_screen.add_child(_upgrade)
	for index in 3:
		var overlay := TextureRect.new()
		overlay.name = "UpgradeOverlay%d" % (index + 1)
		overlay.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		overlay.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
		overlay.anchor_left = 0.05 + float(index) * 0.19
		overlay.anchor_right = 0.25 + float(index) * 0.19
		overlay.anchor_top = 0.35
		overlay.anchor_bottom = 0.86
		_art.add_child(overlay)
		_upgrade_art.append(overlay)
	_upgrade.anchor_top = 1.0
	_upgrade.anchor_bottom = 1.0
	_upgrade.offset_left = 18.0
	_upgrade.offset_right = 540.0
	_upgrade.offset_top = -76.0
	_upgrade.offset_bottom = -18.0
	_upgrade.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_upgrade.clip_text = true
	_upgrade.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	var disabled_box := StyleBoxFlat.new()
	disabled_box.bg_color = Color(0.08, 0.11, 0.13, 0.92)
	disabled_box.border_color = Color(0.24, 0.30, 0.32, 0.85)
	disabled_box.set_border_width_all(1)
	disabled_box.set_corner_radius_all(5)
	disabled_box.content_margin_left = 14.0
	disabled_box.content_margin_right = 14.0
	disabled_box.content_margin_top = 10.0
	disabled_box.content_margin_bottom = 10.0
	_upgrade.add_theme_stylebox_override("disabled", disabled_box)
	_upgrade.add_theme_color_override("font_disabled_color", Color(0.76, 0.78, 0.78, 0.90))
	_upgrade.pressed.connect(_request_upgrade)
	_refresh_station()
	_back.pressed.connect(close)
	_operator.item_selected.connect(_request_operator)
	_run_button.pressed.connect(_request_generation)
	_fuel_button.pressed.connect(func() -> void: fuel_requested.emit())
	get_viewport().size_changed.connect(_layout_touch_targets)
	_layout_touch_targets()


# Configure each instance once before open(). A live switch clears the old projection.
func configure_station(resource: String) -> bool:
	if resource not in ["air", "water", "food", "power"]:
		return false
	if resource != _resource:
		_resource = resource
		_snapshot = {}
		if is_node_ready():
			_refresh_station()
			apply_snapshot({})
	return true


func _refresh_station() -> void:
	var generator := _resource == "power"
	$Screen/Console/Fields/OperatorRow.visible = not generator
	$Screen/Console/Fields/OperatorLabel.visible = not generator
	$Screen/Console/Fields/GeneratorActions.visible = generator
	var art_path := ART_PATH
	match _resource:
		"power":
			_title.text = "Generator"
			art_path = GENERATOR_ART_PATH
		"food":
			_title.text = "Hydroponics"
			art_path = HYDROPONICS_ART_PATH
		"water":
			_title.text = "Water treatment"
			art_path = WATER_ART_PATH
		_:
			_title.text = "Ventilation"
	_set_room_art(_room_texture(art_path))


func _set_room_art(texture: Texture2D) -> void:
	_art.texture = texture
	_fallback_art.set("station", _resource)
	_fallback_art.visible = texture == null


func open(snapshot: Dictionary = {}) -> void:
	apply_snapshot(snapshot if not snapshot.is_empty() else _snapshot)
	_history.scroll_vertical = 0
	_screen.show()


func close() -> void:
	_history_finger = -1
	_operator.get_popup().hide()
	_screen.hide()


func _input(event: InputEvent) -> void:
	if not _history.is_visible_in_tree():
		return
	var scrollbar := _history.get_v_scroll_bar()
	if event is InputEventScreenTouch:
		if event.pressed and _history_finger < 0 and scrollbar.visible and _history.get_global_rect().has_point(event.position):
			_history_finger = event.index
			_history_scroll_offset = _history.scroll_vertical
		elif not event.pressed and event.index == _history_finger:
			_history_finger = -1
		else:
			return
	elif event is InputEventScreenDrag and event.index == _history_finger:
		_history_scroll_offset = clampf(_history_scroll_offset - event.relative.y, 0.0, scrollbar.max_value - scrollbar.page)
		_history.scroll_vertical = roundi(_history_scroll_offset)
	elif not (event is InputEventMouseMotion and event.device == InputEvent.DEVICE_ID_EMULATION and _history_finger >= 0):
		return
	get_viewport().set_input_as_handled()


func apply_snapshot(snapshot: Dictionary) -> void:
	_snapshot = snapshot.duplicate(true)
	var rooms := {"air": "room.ventilation", "water": "room.water-treatment", "food": "room.hydroponics", "power": "room.generator"}
	var stage := int(snapshot.get("upgradeLevel", 0))
	for index in _upgrade_art.size():
		var texture := Last100BunkerProps.support_upgrade_texture(rooms[_resource], index + 1) if index < stage else null
		_upgrade_art[index].texture = texture
		_upgrade_art[index].visible = texture != null
	_upgrade.visible = snapshot.get("built", true) == true and snapshot.has("upgradeLevel") and int(snapshot.upgradeLevel) < 3
	if _upgrade.visible:
		var level := int(snapshot.upgradeLevel)
		var cost: Dictionary = Last100RunState.SUPPLY_UPGRADE_COSTS[level]
		var parts: Array[String] = []
		for material in cost:
			parts.append("%d %s" % [cost[material], str(material).replace("construction-material", "supplies")])
		_upgrade.text = "Upgrade %d → %d · %s" % [level, level + 1, " + ".join(parts)]
		_upgrade.disabled = not Last100RunState.can_afford(cost)
		_upgrade.tooltip_text = "Not enough materials to upgrade." if _upgrade.disabled else "Upgrade this station to increase output."
	if _resource == "power":
		_render_generator()
		return
	_render_operator(_snapshot.get("crew", []), str(_snapshot.get("operatorId", "")))
	var label := _resource.capitalize()
	var stock: Variant = _snapshot.get("resourceStock", _snapshot.get(_resource + "Stock"))
	var demand: Variant = _snapshot.get("resourceDemand", _snapshot.get(_resource + "Demand"))
	_stock.text = "%s %s   ·   Power %s" % [label, _amount(stock), _amount(_snapshot.get("powerStock"))]
	if _snapshot.has("waterStock"):
		_stock.text += "   ·   Water %s" % _amount(_snapshot.waterStock)
	_need.text = "Daily %s demand %s" % [_resource, _amount(demand)]
	var rated_output: Variant = _snapshot.get("ratedOutput", _snapshot.get("rated" + label + "Output", DEFAULT_RATED_OUTPUT))
	var default_power := DEFAULT_WATER_POWER if _resource == "water" else DEFAULT_AIR_POWER
	_cost.text = "Shift  +%s %s / −%s power" % [rated_output, _resource, _snapshot.get("ratedPowerCost", default_power)]
	if _snapshot.has("ratedWaterCost"):
		_cost.text += " / −%s water" % _amount(_snapshot.ratedWaterCost)
	var condition: Variant = _snapshot.get("condition")
	if condition is int or condition is float:
		_need.text += "  ·  Condition %d%%" % int(roundf(condition))
	if _snapshot.has("ratedWear"):
		_cost.text += "  ·  Wear %d" % int(_snapshot.ratedWear)
	var ready: bool = _snapshot.get("active", false) == true
	var blocker := str(_snapshot.get("blockerText", "")).strip_edges()
	var assignment_error := str(_snapshot.get("assignmentError", ""))
	_readiness.text = assignment_error if not assignment_error.is_empty() else ("Ready for the next shift." if ready else ("Shift unavailable." if blocker.is_empty() else blocker))
	if ready and assignment_error.is_empty() and (condition is int or condition is float) and condition < Last100RoomDevices.FAILING_MAINTENANCE:
		_readiness.text = "Ready. Low condition — service in Incident."
	var show_ready := ready and assignment_error.is_empty()
	_readiness.modulate = READY_INK if show_ready else BLOCKED_INK
	_indicator.color = READY_LED if show_ready else BLOCKED_LED
	_render_result(_snapshot.get("lastShift"))


func _request_upgrade() -> void:
	if _upgrade.disabled:
		return
	_upgrade.disabled = true
	upgrade_requested.emit()


func _request_generation() -> void:
	if _run_button.disabled:
		return
	_run_button.disabled = true
	generation_requested.emit(int(_snapshot.get("revision", 0)))


func _render_generator() -> void:
	var reserve := Last100RunState.ANDROID_GENERATOR_RESERVE
	_stock.text = "Power %s/%d   ·   Fuel %s" % [_amount(_snapshot.get("power")), reserve, _amount(_snapshot.get("fuel"))]
	_need.text = "Condition %s%%" % _amount(_snapshot.get("condition"))
	_cost.text = "+%d power / −1 fuel  ·  Wear %d" % [int(_snapshot.get("output", Last100RunState.ANDROID_GENERATOR_POWER)), Last100RunState.ANDROID_GENERATOR_WEAR]
	var ready: bool = _snapshot.has("revision") and _snapshot.get("blocker", "") == ""
	_run_button.disabled = not ready
	_readiness.text = str(_snapshot.get("message", ""))
	_readiness.modulate = READY_INK if ready else BLOCKED_INK
	_indicator.color = READY_LED if ready else BLOCKED_LED
	var receipt: Dictionary = _snapshot.get("lastRun", {})
	_set_result_visible(not receipt.is_empty())
	_result.text = "Last run · +%s power / −%s fuel" % [_amount(receipt.get("powerProduced")), _amount(receipt.get("fuelSpent"))] if _result.visible else ""
	if receipt.get("ignited", false) == true:
		_result.text += " · Generator caught fire"
	_result.modulate = READY_INK


func _amount(value: Variant) -> String:
	if value is float and value == floorf(value):
		return str(int(value))
	return str(value) if value is int or value is float else "—"


func _render_operator(crew: Array, assigned_id: String) -> void:
	_operator.clear()
	_operator.add_item("Unstaffed")
	_operator.set_item_metadata(0, "")
	_confirmed_selection = 0
	var operator: Dictionary = {}
	var seen := {}
	for person: Variant in crew:
		if not person is Dictionary:
			continue
		var id := str(person.get("id", ""))
		if id.is_empty() or seen.has(id):
			continue
		seen[id] = true
		var name := str(person.get("displayName", "Crew member"))
		_operator.add_item(_fit_operator_name(name, _operator.item_count))
		var index := _operator.item_count - 1
		_operator.set_item_metadata(index, id)
		if id == assigned_id:
			_confirmed_selection = index
			operator = person
	_operator.select(_confirmed_selection)
	_operator.disabled = _operator.item_count <= 1 or _snapshot.get("assignmentEnabled", true) != true
	_frame.visible = not operator.is_empty()
	if _frame.visible:
		var texture := Last100BewohnerPortrait.texture_for(operator, "idle")
		var portrait := AtlasTexture.new()
		portrait.atlas = texture
		var dimensions := texture.get_size()
		portrait.region = Rect2(Vector2(0.12, 0.0) * dimensions, Vector2(0.76, 0.68) * dimensions)
		_operator_art.texture = portrait
		_operator_art.modulate = Last100BewohnerPortrait.modulate_for(operator)
	else:
		_operator_art.texture = null


func _fit_operator_name(label: String, choice: int) -> String:
	var popup := _operator.get_popup()
	var popup_font := popup.get_theme_font("font")
	var popup_size := popup.get_theme_font_size("font_size")
	var button_font := _operator.get_theme_font("font")
	var button_size := _operator.get_theme_font_size("font_size")
	# The picker shares a narrow console row; PopupMenu otherwise sizes both
	# itself and the OptionButton to the widest name.
	var width := minf(360.0, maxf(64.0, get_viewport().get_visible_rect().size.x - 128.0))
	if maxf(popup_font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, popup_size).x,
			button_font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, button_size).x) <= width:
		return label
	# A choice number distinguishes similarly shortened names; metadata stays
	# the exact resident ID and the full name remains in the crew detail.
	var prefix := "%d · " % choice
	var low := 0
	var high := label.length()
	while low < high:
		var count := (low + high + 1) / 2
		var left := (count + 1) / 2
		var right := count / 2
		var candidate := prefix + label.substr(0, left) + "…" + label.substr(label.length() - right, right)
		var length := maxf(popup_font.get_string_size(candidate, HORIZONTAL_ALIGNMENT_LEFT, -1, popup_size).x,
				button_font.get_string_size(candidate, HORIZONTAL_ALIGNMENT_LEFT, -1, button_size).x)
		if length <= width:
			low = count
		else:
			high = count - 1
	var left := (low + 1) / 2
	var right := low / 2
	return prefix + label.substr(0, left) + "…" + label.substr(label.length() - right, right)


func _request_operator(index: int) -> void:
	if index < 0 or index >= _operator.item_count:
		return
	var candidate := str(_operator.get_item_metadata(index))
	_operator.select(_confirmed_selection)
	if index != _confirmed_selection:
		operator_requested.emit(candidate)


func _historical_blocker(text: String) -> String:
	# The projection currently carries display text, not the saved reason code.
	# Recognize only known historical messages; never repeat an unknown command.
	match text.strip_edges():
		"Use Expand to build Hydroponics before assigning a grower.":
			return "Hydroponics was not built."
		"Assign a crew member to tend the grow beds.", "Assign a crew member to run the shift.":
			return "No crew member was assigned."
		"This crew member is already working another shift.":
			return "The crew member was assigned to another shift."
		"Too little water for the grow beds after the pump shift.":
			return "There was not enough water after the pump shift."
		"Not enough power.":
			return "Not enough power was available."
		"Not enough power after upkeep and other shifts.", "The shift needs 5 power including daily upkeep.", "Power ran short after reserving daily upkeep and ventilation.":
			return "There was not enough power for the shift."
		"Fire in the vent. Open Incident to put it out.":
			return "There was a fire in the vent."
		"Fire in the water pumps. Open Incident to put it out.":
			return "There was a fire in the water pumps."
		"Service the vent before starting the shift.":
			return "The vent was unavailable."
		"Service the water pumps before starting the shift.":
			return "The water pumps were unavailable."
	return "The recorded reason is unavailable."


func _render_result(report: Variant) -> void:
	_set_result_visible(report is Dictionary and report.get("ran") is bool)
	if not _result.visible:
		_result.text = ""
		return
	if report.get("ran") == true:
		var produced: Variant = report.get("resourceProduced", report.get(_resource + "Produced"))
		var spent: Variant = report.get("powerSpent")
		if not (produced is int or produced is float) or not (spent is int or spent is float):
			_set_result_visible(false)
			_result.text = ""
			return
		_result.text = "Last shift ran  +%s %s / −%s power" % [_amount(produced), _resource, _amount(spent)]
		if report.has("waterSpent"):
			_result.text += " / −%s water" % _amount(report.waterSpent)
		_result.modulate = READY_INK
	else:
		_result.text = "Last shift blocked\n" + _historical_blocker(str(report.get("blockerText", "")))
		_result.modulate = BLOCKED_INK
	var operator_name: Variant = report.get("operatorNameAtShift")
	var attribution := "Last operator unknown"
	if operator_name is String:
		var clean_name: String = operator_name.replace("\n", " ").replace("\r", " ").strip_edges()
		if not clean_name.is_empty():
			attribution = ("Operator: " if report.get("ran") == true else "Assigned: ") + clean_name
	var day: Variant = report.get("day")
	if day is int and day > 0:
		attribution = "Day %d · %s" % [day, attribution]
	_result.text += "\n" + attribution


func _set_result_visible(shown: bool) -> void:
	if not shown:
		_history_finger = -1
	_result.visible = shown
	_history.visible = shown


func _layout_touch_targets() -> void:
	var extent := get_viewport().get_visible_rect().size
	if extent.x <= 0.0 or extent.y <= 0.0:
		return
	var physical := Vector2(get_window().size)
	var scale_factor := maxf(0.01, minf(physical.x / extent.x, physical.y / extent.y))
	var touch_height := maxf(60.0, ceilf(49.0 / scale_factor))
	_back.offset_bottom = _back.offset_top + touch_height
	_upgrade.offset_top = _upgrade.offset_bottom - touch_height
	_upgrade.add_theme_font_size_override("font_size", maxi(20, ceili(16.0 / scale_factor)))
	_operator.custom_minimum_size.y = touch_height
	_run_button.custom_minimum_size.y = touch_height
	_fuel_button.custom_minimum_size.y = touch_height
	var popup := _operator.get_popup()
	popup.add_theme_font_size_override("font_size", 29)
	popup.add_theme_constant_override("v_separation", ceili(touch_height) - 29)


func _room_texture(path: String) -> Texture2D:
	if ResourceLoader.exists(path, "Texture2D"):
		return load(path) as Texture2D
	# Local source checkouts can preview this JPEG before the next approved editor import.
	if not FileAccess.file_exists(path):
		return null
	var source := Image.load_from_file(ProjectSettings.globalize_path(path))
	return ImageTexture.create_from_image(source) if source and not source.is_empty() else null
