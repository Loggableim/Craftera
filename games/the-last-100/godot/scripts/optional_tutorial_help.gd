extends CanvasLayer
## An on-demand transcript with optional playback through the game's voice channel.

var _cue: String
var _audio: Node
var _opener: Button
var _panel: ColorRect
var _frame: MarginContainer
var _card: PanelContainer
var _scroll: ScrollContainer
var _content: VBoxContainer
var _crew_note: Label
var _heading: Label
var _text: Label
var _replay: Button
var _close: Button
var _owns_voice := false


func install(row: Control, cue: String) -> void:
	_audio = get_node_or_null("/root/Last100Audio")
	if row == null or _audio == null or not _audio.has_method("voice_text"):
		return
	_cue = cue
	if str(_audio.call("voice_text", _cue)).is_empty():
		return
	layer = 8
	_opener = Button.new()
	_opener.name = "TutorialHelpButton"
	_opener.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	_opener.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_opener.pressed.connect(_open)
	row.add_child(_opener)
	get_viewport().size_changed.connect(_resize)
	_resize()


func is_open() -> bool:
	return is_instance_valid(_panel) and _panel.visible


func dismiss() -> void:
	_stop_voice()
	if is_open():
		_panel.hide()
		if is_instance_valid(_opener) and _opener.is_visible_in_tree():
			_opener.grab_focus()


func _exit_tree() -> void:
	_stop_voice()


func _shortcut_input(event: InputEvent) -> void:
	if is_open() and event.is_action_pressed("ui_cancel"):
		dismiss()
		get_viewport().set_input_as_handled()


func _german() -> bool:
	return _audio.has_method("voice_language") and _audio.call("voice_language") == "de"


func _resize() -> void:
	var viewport := get_viewport()
	var visible_height := viewport.get_visible_rect().size.y
	var pixel_ratio := visible_height / maxf(float(get_window().size.y), 1.0) if viewport == get_window() else 1.0
	var touch := maxf(48.0, ceilf(48.0 * pixel_ratio))
	var language_is_german := _german()
	_opener.text = "How to play"
	_opener.custom_minimum_size = Vector2(touch, touch)
	_opener.add_theme_font_size_override("font_size", maxi(18, ceili(14.0 * pixel_ratio)))
	if not is_instance_valid(_panel):
		return
	_heading.text = "Spielhilfe" if language_is_german else "How to play"
	_close.text = "Schließen" if language_is_german else "Close help"
	_heading.add_theme_font_size_override("font_size", maxi(24, ceili(20.0 * pixel_ratio)))
	_text.add_theme_font_size_override("font_size", maxi(22, ceili(17.0 * pixel_ratio)))
	_crew_note.add_theme_font_size_override("font_size", maxi(22, ceili(17.0 * pixel_ratio)))
	for button in [_replay, _close]:
		button.custom_minimum_size = Vector2(touch, touch)
		button.add_theme_font_size_override("font_size", maxi(18, ceili(14.0 * pixel_ratio)))
	_fit_text_height.call_deferred()


func _open() -> void:
	var copy := str(_audio.call("voice_text", _cue))
	if copy.is_empty():
		return
	if not is_instance_valid(_panel):
		_build_panel()
	_resize()
	_text.text = copy
	_crew_note.visible = _cue == "tutorial_crew"
	_crew_note.text = "Zusatz · nicht gesprochen: Mindestens 4 Personen insgesamt, einschließlich der Leitung." if _german() else "Note · not spoken: At least 4 people total, including the leader."
	_scroll.scroll_vertical = 0
	_panel.show()
	_play()
	_close.grab_focus()


func _play() -> void:
	_owns_voice = _audio.has_method("play_voice") and bool(_audio.call("play_voice", _cue))
	if _cue == "tutorial_crew":
		_crew_note.visible = _owns_voice
		_text.text = str(_audio.call("voice_text", _cue)) if _owns_voice else ("Wähle mindestens 4 Personen insgesamt, einschließlich der Leitung. Achte auf das verfügbare Punktebudget." if _german() else "Choose at least 4 people in total, including the leader. Stay within the available points budget.")
	_replay.disabled = not _owns_voice
	if _owns_voice:
		_replay.text = "Nochmal anhören" if _german() else "Play again"
	else:
		_replay.text = "Nur Text" if _german() else "Text only"


func _stop_voice() -> void:
	if _owns_voice and is_instance_valid(_audio) and _audio.has_method("stop_voice"):
		_audio.call("stop_voice")
	_owns_voice = false


func _fit_text_height() -> void:
	# Keep room for the heading, card padding and fixed footer before sizing the scroll area.
	var chrome_height := _card.get_combined_minimum_size().y - _scroll.get_combined_minimum_size().y
	var available := maxf(_frame.size.y - chrome_height, 1.0)
	_scroll.custom_minimum_size.y = minf(_content.get_combined_minimum_size().y, available)


func _build_panel() -> void:
	_panel = ColorRect.new()
	_panel.name = "TutorialHelpPanel"
	_panel.color = Color(0.01, 0.02, 0.02, 0.84)
	_panel.theme = _opener.theme
	_panel.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	add_child(_panel)
	_panel.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	_frame = MarginContainer.new()
	_panel.add_child(_frame)
	_frame.anchor_left = 0.14
	_frame.anchor_right = 0.86
	_frame.anchor_top = 0.12
	_frame.anchor_bottom = 0.88
	_frame.resized.connect(_fit_text_height)

	_card = PanelContainer.new()
	_card.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var frame := StyleBoxFlat.new()
	frame.bg_color = Color("#192626")
	frame.border_color = Color("#af9153")
	frame.set_border_width_all(2)
	frame.set_corner_radius_all(10)
	for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
		frame.set_content_margin(side, 20.0)
	_card.add_theme_stylebox_override("panel", frame)
	_frame.add_child(_card)

	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 14)
	_card.add_child(column)
	_heading = Label.new()
	_heading.add_theme_color_override("font_color", Color("#f0ca82"))
	column.add_child(_heading)
	_scroll = ScrollContainer.new()
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	column.add_child(_scroll)
	_content = VBoxContainer.new()
	_content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_content.add_theme_constant_override("separation", 12)
	_scroll.add_child(_content)
	_content.minimum_size_changed.connect(_fit_text_height)
	_crew_note = Label.new()
	_crew_note.name = "TutorialCrewNote"
	_crew_note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_crew_note.add_theme_color_override("font_color", Color("#f0ca82"))
	_content.add_child(_crew_note)
	_text = Label.new()
	_text.name = "TutorialHelpText"
	_text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_content.add_child(_text)
	_text.minimum_size_changed.connect(_fit_text_height)

	var actions := HBoxContainer.new()
	actions.add_theme_constant_override("separation", 12)
	column.add_child(actions)
	_replay = Button.new()
	_replay.name = "TutorialHelpReplay"
	_replay.pressed.connect(_play)
	actions.add_child(_replay)
	_close = Button.new()
	_close.name = "TutorialHelpClose"
	_close.pressed.connect(dismiss)
	actions.add_child(_close)
	for button in [_replay, _close]:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var other := _close if button == _replay else _replay
		button.focus_next = button.get_path_to(other)
		button.focus_previous = button.get_path_to(other)
		button.focus_neighbor_left = button.get_path_to(other)
		button.focus_neighbor_right = button.get_path_to(other)
