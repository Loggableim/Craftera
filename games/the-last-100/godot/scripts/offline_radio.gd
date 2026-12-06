extends CanvasLayer
## View only. The caller owns validation, persistence and delivery.

signal choice_requested(choice_id: String)
signal closed

const RADIO_ART := "res://assets/loot/items/electronics/radio_handset.png"
const RADIO_REVIEW_ART := "res://assets/ui/generated/radio/field-radio.png"

var _screen: ColorRect
var _safe: MarginContainer
var _scroll: ScrollContainer
var _status: Label
var _message: Label
var _resources: Label
var _back: Button
var _actions: HBoxContainer
var _receipt: VBoxContainer
var _receipt_values: Dictionary = {}
var _buttons: Dictionary = {}
var _state: Dictionary = {}
var _pending := false
var _console: PanelContainer
var _console_status: Label
var _console_light: ColorRect


func _ready() -> void:
	layer = 30
	_build_view()
	get_viewport().size_changed.connect(_layout)
	_layout()
	_screen.hide()


func _build_view() -> void:
	_screen = ColorRect.new()
	_screen.name = "Screen"
	_screen.color = Color("#151a1b")
	_screen.mouse_filter = Control.MOUSE_FILTER_STOP
	_screen.mouse_force_pass_scroll_events = false
	add_child(_screen)
	_screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_safe = MarginContainer.new()
	_safe.name = "SafeArea"
	_screen.add_child(_safe)
	_safe.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 8)
	_safe.add_child(column)
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 12)
	column.add_child(header)
	_back = Button.new()
	_back.name = "BackButton"
	_back.text = "Back to bunker"
	_style_button(_back)
	_back.pressed.connect(close)
	header.add_child(_back)
	var title := Label.new()
	title.name = "RadioTitle"
	title.text = "RADIO"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	title.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	title.add_theme_color_override("font_color", Color("#e7e1d2"))
	header.add_child(title)
	_resources = Label.new()
	_resources.name = "Resources"
	_resources.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_resources.add_theme_color_override("font_color", Color("#d4d8c8"))
	header.add_child(_resources)
	var panel := PanelContainer.new()
	panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color("#22292a")
	for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
		frame.set_content_margin(side, 12.0)
	panel.add_theme_stylebox_override("panel", frame)
	column.add_child(panel)
	var inside := HBoxContainer.new()
	inside.add_theme_constant_override("separation", 14)
	panel.add_child(inside)
	_create_console(inside)
	_scroll = ScrollContainer.new()
	_scroll.name = "ContentScroll"
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	inside.add_child(_scroll)
	var transcript := VBoxContainer.new()
	transcript.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	transcript.add_theme_constant_override("separation", 8)
	_scroll.add_child(transcript)
	_status = Label.new()
	_status.name = "Status"
	_status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_status.add_theme_color_override("font_color", Color("#d9a854"))
	transcript.add_child(_status)
	_message = Label.new()
	_message.name = "Message"
	_message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_message.add_theme_color_override("font_color", Color("f4f3e7"))
	transcript.add_child(_message)
	_create_delivery_receipt(transcript)
	_actions = HBoxContainer.new()
	_actions.name = "Actions"
	_actions.add_theme_constant_override("separation", 8)
	column.add_child(_actions)
	for spec in [["ChoiceOpenCall", "open-call"], ["ChoiceQuietCall", "quiet-call"], ["ChoiceTrade", "trade"], ["ChoiceDecline", "decline"]]:
		var button := Button.new()
		button.name = spec[0]
		_style_button(button, spec[1] == "trade")
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.pressed.connect(_request.bind(str(spec[1])))
		_actions.add_child(button)
		_buttons[str(spec[1])] = button


func _create_delivery_receipt(parent: Control) -> void:
	_receipt = VBoxContainer.new()
	_receipt.name = "DeliveryReceipt"
	_receipt.add_theme_constant_override("separation", 9)
	parent.add_child(_receipt)
	for spec in [["Day", "Delivery day"], ["Received", "Received"], ["Payment", "Paid earlier"], ["Contact", "Contact"]]:
		var row := HBoxContainer.new()
		row.add_theme_constant_override("separation", 12)
		_receipt.add_child(row)
		var caption := Label.new()
		caption.text = spec[1]
		caption.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		caption.add_theme_color_override("font_color", Color("#c1c5ba"))
		row.add_child(caption)
		var value := Label.new()
		value.name = "Receipt" + str(spec[0]) + "Value"
		value.add_theme_color_override("font_color", Color("#b6cba8") if spec[0] == "Received" else Color("#e7e1d2"))
		row.add_child(value)
		_receipt_values[spec[0]] = value
	_receipt.hide()


func _show_delivery_receipt(phase: String, contact: String) -> void:
	_receipt.visible = phase == "delivered"
	if not _receipt.visible:
		return
	var day := int(_state.get("deliveredDay", 0))
	var rows := {
		"Day": str(day) if day > 0 else "",
		"Received": "+4 food",
		"Payment": "−4 water" if _state.get("dealChoice") == "trade" else "",
		"Contact": contact,
	}
	for key in rows:
		var value := _receipt_values[key] as Label
		value.text = rows[key]
		value.get_parent().visible = not value.text.is_empty()


func _create_console(parent: Control) -> void:
	_console = PanelContainer.new()
	_console.name = "RadioConsole"
	var housing := StyleBoxFlat.new()
	housing.bg_color = Color("#181e1e")
	for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
		housing.set_content_margin(side, 10.0)
	_console.add_theme_stylebox_override("panel", housing)
	parent.add_child(_console)
	var body := VBoxContainer.new()
	body.add_theme_constant_override("separation", 7)
	_console.add_child(body)
	_console_light = ColorRect.new()
	_console_light.name = "RadioIndicator"
	_console_light.color = Color("a9b798")
	_console_light.custom_minimum_size.y = 7
	body.add_child(_console_light)
	var illustrated := _review_console_art()
	var face: Container
	if illustrated:
		var ratio := AspectRatioContainer.new()
		ratio.ratio = float(illustrated.get_width()) / illustrated.get_height()
		face = ratio
	else:
		face = CenterContainer.new()
	face.name = "RadioFace"
	face.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_child(face)
	var handset := TextureRect.new()
	handset.name = "RadioHandset"
	handset.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	handset.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	if illustrated:
		handset.texture = illustrated
	else:
		handset.texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST
		handset.custom_minimum_size = Vector2(156, 120)
	if not illustrated and ResourceLoader.exists(RADIO_ART):
		handset.texture = load(RADIO_ART) as Texture2D
	face.add_child(handset)
	var grille := HBoxContainer.new()
	grille.visible = illustrated == null
	grille.alignment = BoxContainer.ALIGNMENT_CENTER
	grille.add_theme_constant_override("separation", 7)
	body.add_child(grille)
	for i in 5:
		var vent := ColorRect.new()
		vent.color = Color("101b19")
		vent.custom_minimum_size = Vector2(18, 8)
		grille.add_child(vent)
	var controls := HBoxContainer.new()
	controls.visible = illustrated == null
	controls.alignment = BoxContainer.ALIGNMENT_CENTER
	controls.add_theme_constant_override("separation", 20)
	body.add_child(controls)
	for i in 2:
		var dial := PanelContainer.new()
		dial.custom_minimum_size = Vector2(28, 28)
		var dial_style := StyleBoxFlat.new()
		dial_style.bg_color = Color("151e1c")
		dial_style.border_color = Color("b49a65")
		dial_style.set_border_width_all(2)
		dial_style.set_corner_radius_all(14)
		dial.add_theme_stylebox_override("panel", dial_style)
		controls.add_child(dial)
	_console_status = Label.new()
	_console_status.name = "RadioConsoleStatus"
	_console_status.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_console_status.add_theme_color_override("font_color", Color("e8d7a4"))
	body.add_child(_console_status)


func _review_console_art() -> Texture2D:
	if ResourceLoader.exists(RADIO_REVIEW_ART):
		return load(RADIO_REVIEW_ART) as Texture2D
	if OS.has_feature("editor") and FileAccess.file_exists(RADIO_REVIEW_ART):
		var image := Image.load_from_file(RADIO_REVIEW_ART)
		if image and not image.is_empty():
			return ImageTexture.create_from_image(image)
	return null


func _style_button(button: Button, primary: bool = false) -> void:
	var colors := {
		"normal": "#d9a854" if primary else "#293132",
		"hover": "#ebbc6a" if primary else "#353f40",
		"pressed": "#bf924c" if primary else "#3d4948",
		"disabled": "#232a2a",
	}
	for state in ["normal", "hover", "pressed", "disabled"]:
		var box := StyleBoxFlat.new()
		box.bg_color = Color(colors[state])
		box.set_corner_radius_all(4)
		box.content_margin_left = 10
		box.content_margin_right = 10
		button.add_theme_stylebox_override(state, box)
	var focus := StyleBoxFlat.new()
	focus.draw_center = false
	focus.border_color = Color("#b6cba8")
	focus.set_border_width_all(2)
	focus.set_corner_radius_all(4)
	button.add_theme_stylebox_override("focus", focus)
	for color_name in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(color_name, Color("#151a1b") if primary else Color("#e7e1d2"))
	button.add_theme_color_override("font_disabled_color", Color("#9ea7a1"))


func _layout() -> void:
	if _screen == null:
		return
	var logical := get_viewport().get_visible_rect().size
	var physical := Vector2(get_window().size)
	if logical.x <= 0.0 or logical.y <= 0.0:
		return
	if physical.x <= 0.0 or physical.y <= 0.0:
		physical = logical
	var sx := logical.x / physical.x
	var sy := logical.y / physical.y
	var safe := Rect2(DisplayServer.get_display_safe_area())
	var valid := safe.size.x > 0.0 and safe.size.y > 0.0 and safe.end.x <= physical.x + 1 and safe.end.y <= physical.y + 1
	_safe.offset_left = maxf(8.0, safe.position.x if valid else 0.0) * sx
	_safe.offset_right = -maxf(8.0, physical.x - safe.end.x if valid else 0.0) * sx
	_safe.offset_top = maxf(6.0, safe.position.y if valid else 0.0) * sy
	_safe.offset_bottom = -maxf(6.0, physical.y - safe.end.y if valid else 0.0) * sy
	var touch := maxf(48.0, ceilf(48.0 * sy))
	var font := maxi(18, ceili(13.0 * sy))
	_console.custom_minimum_size.x = clampf(logical.x * 0.30, 220.0, 380.0)
	for button in [_back] + _buttons.values():
		button.custom_minimum_size = Vector2(touch, touch)
		button.add_theme_font_size_override("font_size", font)
	for label in [_resources, _message, _console_status]:
		label.add_theme_font_size_override("font_size", font)
	for label in [_status, _screen.find_child("RadioTitle", true, false)]:
		label.add_theme_font_size_override("font_size", font + 8)
	for row in _receipt.get_children():
		for label in row.get_children():
			label.add_theme_font_size_override("font_size", font)


func open(projected: Dictionary) -> void:
	if _screen == null:
		return
	_layout()
	_screen.show()
	apply_state(projected)


func apply_state(projected: Dictionary, message: String = "") -> void:
	if _screen == null:
		return
	_state = projected.duplicate(true)
	_pending = false
	var phase := str(_state.get("phase", "closed"))
	var blocker := str(_state.get("blocker", ""))
	var power := maxi(0, int(_state.get("power", 0)))
	var water := maxi(0, int(_state.get("water", 0)))
	var food := maxi(0, int(_state.get("food", 0)))
	_resources.text = "Power %d   Water %d   Food %d" % [power, water, food]
	var blocker_text := {"too-early": "Radio contact begins on day 4.", "fire": "Resolve the fire before using the radio.", "host": "Radio is unavailable while connected to a host.", "busy": "The radio is busy. Try again shortly."}
	# Blockers gate new decisions; an existing delivery remains visible during fire.
	var blocked := blocker != "" and phase in ["call", "deal"]
	_console_status.text = "BLOCKED" if blocked else "NO POWER" if phase == "call" and power == 0 else str({"call": "READY", "deal": "CONTACT", "waiting": "WAITING", "delivered": "RECEIVED", "closed": "OFFLINE"}.get(phase, "OFFLINE"))
	_console_light.color = Color("d28155") if blocked or (phase == "call" and power == 0) else Color("93c99a") if phase in ["deal", "delivered"] else Color("d1ad6b")
	if blocked:
		_status.text = str(blocker_text.get(blocker, "Radio is unavailable."))
	else:
		_status.text = {"call": "OPEN A CHANNEL", "deal": "A COMPACT TRADER ANSWERS", "waiting": "DELIVERY PENDING", "delivered": "DELIVERY RECEIVED", "closed": "CHANNEL CLOSED"}.get(phase, "RADIO UNAVAILABLE")
		if phase == "call" and power < 2:
			_status.text += " · Open call needs 2 power" if power == 1 else " · Calls need power"
		elif phase == "deal" and water < 4:
			_status.text += " · Trade needs 4 water"
	var copy := ""
	match phase:
		"call":
			copy = "Compact relay: ‘State your business.’\nCrew: ‘We were hoping you had a shorter form.’\nOpen call: 2 power, +2 morale. Quiet call: 1 power, no morale change."
		"deal":
			copy = "Compact trader: ‘Four water now. Four food on your next confirmed day.’\nA pause follows. Someone checks the water gauge twice.\nTrade costs 4 water now; decline costs nothing."
		"waiting":
			var due := int(_state.get("dueDay", 0))
			copy = "The trade is booked. Four food is due %s.\nCrew: ‘The radio has a better appointment system than we do.’" % ("on confirmed day %d" % due if due > 0 else "on the next confirmed day")
		"delivered":
			pass
		"closed":
			copy = "Trade declined. No water was spent." if str(_state.get("dealChoice", "")) == "decline" else "The channel is closed."
		_:
			copy = "Return to the bunker and check the radio later."
	var contact := str({"open-call": "Open call", "quiet-call": "Quiet call"}.get(_state.get("callChoice", ""), ""))
	if phase == "closed" and not contact.is_empty():
		copy += " " + contact + "."
	_show_delivery_receipt(phase, contact)
	_status.add_theme_color_override("font_color", Color("#b6cba8") if phase == "delivered" else Color("#d9a854"))
	_message.text = message if phase == "delivered" else (copy if message.strip_edges().is_empty() else copy + "\n\n" + message)
	_message.visible = not _message.text.strip_edges().is_empty()
	_actions.visible = phase in ["call", "deal"]
	_buttons["open-call"].text = "Open · −2 power · +2 morale"
	_buttons["quiet-call"].text = "Quiet · −1 power"
	_buttons["trade"].text = "Trade · −4 water → +4 food"
	_buttons["decline"].text = "Decline · free"
	for id in _buttons:
		var button: Button = _buttons[id]
		button.visible = (phase == "call" and id in ["open-call", "quiet-call"]) or (phase == "deal" and id in ["trade", "decline"])
		var affordable: bool = (id != "open-call" or power >= 2) and (id != "quiet-call" or power >= 1) and (id != "trade" or water >= 4)
		button.disabled = blocked or not affordable
		if not affordable:
			button.tooltip_text = "Not enough %s." % ("water" if id == "trade" else "power")
		else:
			button.tooltip_text = ""
	_scroll.scroll_vertical = 0


func _request(choice_id: String) -> void:
	var button: Button = _buttons.get(choice_id)
	if _screen == null or not _screen.visible or _pending or button == null or not button.visible or button.disabled:
		return
	_pending = true
	_console_status.text = "BUSY"
	_console_light.color = Color("d1ad6b")
	for item in _buttons.values():
		item.disabled = true
	choice_requested.emit(choice_id)


func close() -> void:
	if _screen == null or not _screen.visible:
		return
	_screen.hide()
	closed.emit()
