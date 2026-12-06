extends PanelContainer

signal close_requested
signal person_requested(person_id: String)

const THEME_PATH := "res://themes/bunker_ui.tres"

var back: Button
var _count: Label
var _people: VBoxContainer
var _portrait: TextureRect
var _initial: Label
var _name: Label
var _post: Label
var _status: Label
var _details: ScrollContainer
var _routes: VBoxContainer
var _listed_rows: Array = []
var _shown_person := ""


func _ready() -> void:
	theme = load(THEME_PATH) as Theme
	mouse_filter = Control.MOUSE_FILTER_STOP
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_theme_stylebox_override("panel", _surface(Color("#14191b"), Color("#283236"), 16))
	var page := VBoxContainer.new()
	page.add_theme_constant_override("separation", 14)
	add_child(page)
	var header := HBoxContainer.new()
	header.add_theme_constant_override("separation", 16)
	page.add_child(header)
	var heading := _label("Crew", 46)
	heading.name = "CrewDetailHeading"
	heading.autowrap_mode = TextServer.AUTOWRAP_OFF
	header.add_child(heading)
	_count = _label("", 26)
	_count.autowrap_mode = TextServer.AUTOWRAP_OFF
	_count.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_count.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	header.add_child(_count)
	back = _button("← Bunker")
	back.name = "InhabitantDetailBack"
	back.pressed.connect(func() -> void: close_requested.emit())
	header.add_child(back)

	var body := HBoxContainer.new()
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", 14)
	page.add_child(body)

	var roster := ScrollContainer.new()
	roster.name = "CrewDetailRoster"
	roster.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	roster.follow_focus = true
	roster.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.add_child(roster)
	_people = VBoxContainer.new()
	_people.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_people.add_theme_constant_override("separation", 6)
	roster.add_child(_people)

	var stage := PanelContainer.new()
	stage.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	stage.size_flags_stretch_ratio = 1.4
	stage.add_theme_stylebox_override("panel", _surface(Color("#273132"), Color("#54625e"), 30))
	body.add_child(stage)
	_portrait = TextureRect.new()
	_portrait.name = "CrewDetailPortrait"
	_portrait.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_portrait.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_portrait.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	stage.add_child(_portrait)
	_initial = _label("", 100)
	_initial.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stage.add_child(_initial)

	_details = ScrollContainer.new()
	_details.name = "CrewDetailSpecifications"
	_details.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_details.follow_focus = true
	_details.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_details.size_flags_stretch_ratio = 1.25
	body.add_child(_details)
	var fields := VBoxContainer.new()
	fields.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	fields.add_theme_constant_override("separation", 12)
	_details.add_child(fields)
	_name = _label("", 40)
	_name.name = "InhabitantDetailText"
	fields.add_child(_name)
	fields.add_child(HSeparator.new())
	fields.add_child(_label("Current post", 24))
	_post = _label("", 34)
	_post.name = "CrewDetailPost"
	fields.add_child(_post)
	_status = _label("", 26)
	fields.add_child(_status)
	_routes = VBoxContainer.new()
	_routes.add_theme_constant_override("separation", 8)
	fields.add_child(_routes)


func _unhandled_key_input(event: InputEvent) -> void:
	if is_visible_in_tree() and event.is_action_pressed("ui_cancel"):
		get_viewport().set_input_as_handled()
		close_requested.emit()


func display(roster: Array, selected: Dictionary, selected_post: String, status: String, presentations: Array, routes: Array) -> void:
	var id := str(selected.get("id", ""))
	var display_name := str(selected.get("displayName", "Bewohner"))
	_count.text = "%d residents" % roster.size() if roster.size() != 1 else "1 resident"
	_name.text = display_name
	_post.text = selected_post
	_status.text = status
	_status.visible = not status.is_empty()
	_status.add_theme_color_override("font_color", Color("#e8ab85") if selected_post.contains("paused") else Color("#b7c8b3"))
	_portrait.texture = null if bool(selected.get("host_arrival", false)) else Last100BewohnerPortrait.detail_texture_for(selected)
	_portrait.modulate = Last100BewohnerPortrait.modulate_for(selected)
	_initial.visible = _portrait.texture == null
	_initial.text = display_name.left(1).to_upper()
	if id != _shown_person or presentations != _listed_rows:
		_rebuild_roster(presentations, id)
	if id != _shown_person:
		_details.scroll_vertical = 0
	_shown_person = id
	_show_routes(routes)


func _rebuild_roster(presentations: Array, selected: String) -> void:
	_listed_rows = presentations.duplicate(true)
	var focused := get_viewport().gui_get_focus_owner()
	var focused_id := str(focused.get_meta("person_id", "")) if focused != null and focused.get_parent() == _people else ""
	_clear(_people)
	var current: Button
	for row: Dictionary in presentations:
		var id: String = row.id
		var button := _button("%s\n%s" % [row.name, row.post])
		button.clip_text = true
		button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		button.set_meta("person_id", id)
		button.disabled = not row.selectable
		button.pressed.connect(func() -> void: person_requested.emit(id))
		if id == selected:
			button.add_theme_stylebox_override("normal", _surface(Color("#34433d"), Color("#a6c39b"), 12))
			current = button
		_people.add_child(button)
		if id == focused_id:
			button.call_deferred("grab_focus")
	if current and focused_id.is_empty():
		_people.get_parent().call_deferred("ensure_control_visible", current)


func _show_routes(routes: Array) -> void:
	if _routes.get_child_count() == routes.size() and _routes.get_meta("buttons", []) == routes:
		return
	_routes.set_meta("buttons", routes)
	_clear(_routes)
	for route: Dictionary in routes:
		var button := _button(route.label)
		if route.get("primary", false):
			button.add_theme_stylebox_override("normal", _surface(Color("#d8a552"), Color("#f0c77d"), 12))
			button.add_theme_stylebox_override("hover", _surface(Color("#edbe70"), Color("#ffe1a0"), 12))
			for state in ["font_color", "font_hover_color", "font_focus_color"]:
				button.add_theme_color_override(state, Color("#181c1d"))
		button.pressed.connect(route.open)
		_routes.add_child(button)


func _clear(container: Container) -> void:
	for child in container.get_children():
		container.remove_child(child)
		child.queue_free()


func _label(text: String, font_size: int) -> Label:
	var label := Label.new()
	label.text = text
	label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	label.add_theme_font_size_override("font_size", font_size)
	label.add_theme_color_override("font_color", Color("#f0e9d8"))
	return label


func _button(text: String) -> Button:
	var button := Button.new()
	button.text = text
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.custom_minimum_size = Vector2(96, 96)
	button.add_theme_font_size_override("font_size", 26)
	button.add_theme_stylebox_override("normal", _surface(Color("#242d30"), Color("#53605c"), 12))
	button.add_theme_stylebox_override("hover", _surface(Color("#394944"), Color("#a6c39b"), 12))
	button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	return button


func _surface(fill: Color, line: Color, padding: int) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = fill
	box.border_color = line
	box.set_border_width_all(1)
	box.set_corner_radius_all(4)
	for edge: Side in [SIDE_TOP, SIDE_LEFT, SIDE_RIGHT, SIDE_BOTTOM]:
		box.set_content_margin(edge, padding)
	return box
