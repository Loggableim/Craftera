extends CanvasLayer

signal bunks_built

const STARTER_ART := "res://assets/bunker/generated/dormitory/sleep-bay.jpg"
const BUNKS_ART := "res://assets/bunker/generated/dormitory/sleep-bay-bunks.jpg"
const RESIDENT_ACTOR := preload("res://scripts/room_resident_actor.gd")
const BUTTON_ART := "res://assets/ui/generated/button-steel-brass.png"
const BED_POSITIONS := [
	Vector2(0.20, 0.38), Vector2(0.20, 0.63),
	Vector2(0.84, 0.38), Vector2(0.84, 0.63),
	Vector2(0.46, 0.41), Vector2(0.46, 0.62),
]
const AISLE_POSITIONS := [
	Vector2(0.15, 0.80), Vector2(0.25, 0.82), Vector2(0.74, 0.78),
	Vector2(0.84, 0.81), Vector2(0.41, 0.78), Vector2(0.53, 0.81),
]

var _screen := ColorRect.new()
var _art := TextureRect.new()
var _residents := Control.new()
var _upgrade_art: Array[TextureRect] = []
var _bed_markers := Control.new()
var _count := Label.new()
var _feedback := Label.new()
var _back := Button.new()
var _upgrade := Button.new()
var _previous_page := Button.new()
var _next_page := Button.new()
var _page := 0
var _chooser := PopupMenu.new()
var _names: Dictionary = {}
var _resident_ids: Array[String] = []
var _selected_bed := -1
var _button_styles: Dictionary = {}
var _fallback_room: Control
var _fallback_beds: Array[Control] = []


func _ready() -> void:
	layer = 30
	_prepare_button_styles()
	add_child(_screen)
	_screen.color = Color("#101d24")
	_screen.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var frame := AspectRatioContainer.new()
	frame.ratio = 1672.0 / 941.0
	frame.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_screen.add_child(frame)
	frame.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	frame.add_child(_art)
	_art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_build_fallback_room()
	for index in 2:
		var bed := TextureRect.new()
		bed.name = "UpgradeBed%d" % (index + 2)
		bed.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		bed.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		bed.mouse_filter = Control.MOUSE_FILTER_IGNORE
		bed.anchor_left = 0.30 + float(index) * 0.22
		bed.anchor_right = 0.52 + float(index) * 0.22
		bed.anchor_top = 0.23
		bed.anchor_bottom = 0.75
		_art.add_child(bed)
		_upgrade_art.append(bed)
	for overlay in [_residents, _bed_markers]:
		_art.add_child(overlay)
		overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_back.text = "Back to bunker"
	_skin_button(_back)
	_back.pressed.connect(close)
	_place(_screen, _back, Vector2.ZERO, Rect2(20, 16, 200, 56))
	_count.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_place(_screen, _count, Vector2(1, 0), Rect2(-315, 16, 295, 56))
	_feedback.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_place(_art, _feedback, Vector2(0.5, 1), Rect2(-340, -125, 680, 44))
	_previous_page.text = "◀ Beds"
	_next_page.text = "Beds ▶"
	_previous_page.pressed.connect(_change_page.bind(-1))
	_next_page.pressed.connect(_change_page.bind(1))
	for button in [_previous_page, _next_page]:
		_skin_button(button)
	_place(_screen, _previous_page, Vector2(0, 0.5), Rect2(12, -30, 125, 60))
	_place(_screen, _next_page, Vector2(1, 0.5), Rect2(-137, -30, 125, 60))
	_upgrade.pressed.connect(_build_bunks)
	_skin_button(_upgrade)
	_place(_art, _upgrade, Vector2(0.5, 1), Rect2(-217, -75, 434, 58))
	_chooser.id_pressed.connect(_assign)
	add_child(_chooser)
	get_viewport().size_changed.connect(_layout_touch_controls)
	_layout_touch_controls()
	close()


func _build_fallback_room() -> void:
	_fallback_room = Control.new()
	_fallback_room.name = "FallbackSleepBay"
	_fallback_room.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_art.add_child(_fallback_room)
	_fallback_room.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_fallback_rect(_fallback_room, Rect2(0, 0, 1, 1), Color("263840"))
	_fallback_rect(_fallback_room, Rect2(0, 0.76, 1, 0.24), Color("42565b"))
	_fallback_rect(_fallback_room, Rect2(0.05, 0.08, 0.90, 0.025), Color("739493"))
	for i in range(6):
		var bed := Control.new()
		bed.name = "FallbackBed%d" % (i + 1)
		bed.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_fallback_room.add_child(bed)
		bed.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		var point: Vector2 = BED_POSITIONS[i]
		_fallback_rect(bed, Rect2(point.x - 0.085, point.y - 0.07, 0.17, 0.14), Color("8ea5a3"))
		_fallback_rect(bed, Rect2(point.x - 0.075, point.y - 0.055, 0.15, 0.095), Color("526a70"))
		_fallback_rect(bed, Rect2(point.x - 0.07, point.y - 0.05, 0.045, 0.045), Color("d5e0dc"))
		_fallback_beds.append(bed)


func _fallback_rect(parent: Control, rect: Rect2, color: Color) -> void:
	var part := ColorRect.new()
	part.color = color
	part.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(part)
	part.anchor_left = rect.position.x
	part.anchor_top = rect.position.y
	part.anchor_right = rect.end.x
	part.anchor_bottom = rect.end.y


func _set_room_art(texture: Texture2D, upgraded: bool) -> void:
	_art.texture = texture
	_fallback_room.visible = texture == null
	for i in range(_fallback_beds.size()):
		_fallback_beds[i].visible = i < 4 or upgraded


func _place(parent: Control, control: Control, anchor: Vector2, box: Rect2) -> void:
	parent.add_child(control)
	control.anchor_left = anchor.x
	control.anchor_right = anchor.x
	control.anchor_top = anchor.y
	control.anchor_bottom = anchor.y
	control.offset_left = box.position.x
	control.offset_top = box.position.y
	control.offset_right = box.end.x
	control.offset_bottom = box.end.y
	control.add_theme_font_size_override("font_size", 22)
	if control is Label:
		control.add_theme_color_override("font_color", Color("#e5f1ef"))
		control.add_theme_color_override("font_outline_color", Color("#101a20"))
		control.add_theme_constant_override("outline_size", 9)


func _prepare_button_styles() -> void:
	if not ResourceLoader.exists(BUTTON_ART, "Texture2D"):
		return
	var texture := load(BUTTON_ART) as Texture2D
	if not texture:
		return
	var tints := {
		"normal": Color.WHITE,
		"hover": Color(1.15, 1.10, 0.94),
		"pressed": Color(0.82, 0.75, 0.63),
		"disabled": Color(0.61, 0.58, 0.51),
	}
	for variant in tints:
		var style := StyleBoxTexture.new()
		style.texture = texture
		style.modulate_color = tints[variant]
		_button_styles[variant] = style


func _layout_touch_controls() -> void:
	var extent := get_viewport().get_visible_rect().size
	var physical := Vector2(get_window().size)
	if extent.x <= 0.0 or extent.y <= 0.0:
		return
	var scale := maxf(0.01, minf(physical.x / extent.x, physical.y / extent.y))
	var touch_height := maxf(58.0, ceilf(49.0 / scale))
	var font_size := maxi(22, ceili(13.0 / scale))
	_back.offset_bottom = _back.offset_top + touch_height
	for button in [_previous_page, _next_page]:
		button.offset_top = -touch_height / 2.0
		button.offset_bottom = touch_height / 2.0
	_upgrade.offset_top = _upgrade.offset_bottom - touch_height
	_feedback.offset_bottom = _upgrade.offset_top - 6.0
	_feedback.offset_top = _feedback.offset_bottom - 44.0
	for control in [_back, _upgrade, _count, _feedback]:
		control.add_theme_font_size_override("font_size", font_size)
	for marker in _bed_markers.get_children():
		marker.offset_top = -0.5 * touch_height
		marker.offset_bottom = 0.5 * touch_height
		marker.add_theme_font_size_override("font_size", font_size)
	_chooser.add_theme_font_size_override("font_size", font_size)
	_chooser.add_theme_constant_override("v_separation", maxi(28, ceili(touch_height) - font_size))


func _skin_button(control: Button) -> void:
	for variant in _button_styles:
		control.add_theme_stylebox_override(variant, _button_styles[variant])
	if not _button_styles.is_empty():
		control.add_theme_color_override("font_color", Color("#e5f1ef"))
		control.add_theme_color_override("font_outline_color", Color("#101a20"))
		control.add_theme_constant_override("outline_size", 4)


func try_open_at(screen_position: Vector2, camera: Camera3D, room: Node3D) -> void:
	if _screen.visible or not is_instance_valid(room) or not room.is_visible_in_tree():
		return
	var origin := camera.project_ray_origin(screen_position)
	var direction := camera.project_ray_normal(screen_position)
	var local_start := room.to_local(origin)
	var local_direction := room.to_local(origin + direction) - local_start
	if is_zero_approx(local_direction.z):
		return
	var distance := (2.9 - local_start.z) / local_direction.z
	var point := local_start + local_direction * distance
	if distance > 0.0 and absf(point.x) <= 3.42 and absf(point.y) <= 1.94:
		open()


func open() -> void:
	_feedback.text = "Tap a bunk to assign a bed."
	_refresh()
	_screen.show()


func close() -> void:
	_chooser.hide()
	_screen.hide()


func _refresh() -> void:
	var state := Last100RunState.dormitory_state()
	var beds: Array = state["beds"]
	_names.clear()
	for row in Last100RunState.get_crew_roster():
		_names[str(row.get("id", ""))] = row
	for group in [_bed_markers, _residents]:
		for child in group.get_children():
			group.remove_child(child)
			child.queue_free()

	var occupied := 0
	for bed in beds:
		if not str(bed).is_empty():
			occupied += 1
	_page = clampi(_page, 0, (beds.size() - 1) / 6)
	_previous_page.visible = _page > 0
	_next_page.visible = (_page + 1) * 6 < beds.size()
	for slot in range(_page * 6, mini(beds.size(), (_page + 1) * 6)):
		var marker := Button.new()
		_skin_button(marker)
		var resident: Dictionary = _names.get(beds[slot], {})
		marker.text = "Bed %d · %s" % [slot + 1, "Free" if resident.is_empty() else str(resident.get("displayName", "Resident"))]
		marker.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		marker.pressed.connect(_select_bed.bind(slot, marker))
		_place(_bed_markers, marker, BED_POSITIONS[slot % 6], Rect2(-68, -26, 136, 52))
		if not resident.is_empty():
			_add_resident(resident, slot)
	var art_path := BUNKS_ART if state["upgraded"] else STARTER_ART
	_set_room_art(load(art_path) as Texture2D if ResourceLoader.exists(art_path, "Texture2D") else null, bool(state["upgraded"]))
	for index in _upgrade_art.size():
		var texture := Last100BunkerProps.support_upgrade_texture("room.dormitory", index + 2) if int(state["level"]) >= index + 2 else null
		_upgrade_art[index].texture = texture
		_upgrade_art[index].visible = texture != null
	_count.text = "Sleep bay   %d / %d beds" % [occupied, beds.size()]
	var level: int = state["level"]
	_upgrade.visible = level < 3
	if level < 3:
		var cost: Dictionary = Last100RunState.DORMITORY_COSTS[level]
		_upgrade.disabled = not Last100RunState.can_afford(cost)
		var parts: Array[String] = []
		for material in cost:
			parts.append("%d %s" % [cost[material], str(material).replace("construction-material", "supplies")])
		_upgrade.text = "Upgrade to %d beds · %s" % [Last100RunState.DORMITORY_CAPACITIES[level + 1], " + ".join(parts)]
	_layout_touch_controls()


func _change_page(delta: int) -> void:
	_page += delta
	_refresh()


func _add_resident(resident: Dictionary, slot: int) -> void:
	var figure := RESIDENT_ACTOR.new()
	_place(_residents, figure, AISLE_POSITIONS[slot % 6], Rect2(-51, -132, 102, 132))
	figure.bind_person(resident, slot)


func _select_bed(slot: int, marker: Button) -> void:
	_selected_bed = slot
	var beds: Array = Last100RunState.dormitory_state()["beds"]
	_chooser.clear()
	_resident_ids.assign([""])
	_chooser.add_item("Leave empty", 0)
	for id in _names:
		if id == "":
			continue
		var current_bed := beds.find(id)
		var label := _resident_name(id)
		if current_bed >= 0:
			label += "  ·  Bed %d" % (current_bed + 1)
		label = _fit_chooser_name(label, _resident_ids.size())
		_chooser.add_item(label, _resident_ids.size())
		_resident_ids.append(id)
	var position := Vector2i(marker.get_screen_position())
	_chooser.popup(Rect2i(position, Vector2i(190, 0)))


func _fit_chooser_name(label: String, choice: int) -> String:
	var font := _chooser.get_theme_font("font")
	var font_size := _chooser.get_theme_font_size("font_size")
	# Reserve room for popup styling and screen edges. PopupMenu otherwise
	# expands to the widest name and can extend beyond the mobile viewport.
	var width := maxf(64.0, get_viewport().get_visible_rect().size.x - 96.0)
	if font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x <= width:
		return label
	# The number is a visible choice marker, not a resident ID. It keeps two
	# similarly abbreviated names distinct; _resident_ids retains exact IDs.
	var prefix := "%d · " % choice
	var low := 0
	var high := label.length()
	while low < high:
		var count := (low + high + 1) / 2
		var left := (count + 1) / 2
		var right := count / 2
		var candidate := prefix + label.substr(0, left) + "…" + label.substr(label.length() - right, right)
		if font.get_string_size(candidate, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x <= width:
			low = count
		else:
			high = count - 1
	var left := (low + 1) / 2
	var right := low / 2
	return prefix + label.substr(0, left) + "…" + label.substr(label.length() - right, right)


func _assign(choice: int) -> void:
	var beds: Array = Last100RunState.dormitory_state()["beds"]
	var new_resident := _resident_ids[choice]
	var previous: String = beds[_selected_bed]
	if not Last100RunState.set_dormitory_bed(_selected_bed, new_resident):
		_feedback.text = "Bed change could not be saved."
		return
	if new_resident.is_empty():
		_feedback.text = "Bed %d is free." % (_selected_bed + 1)
	else:
		_feedback.text = "%s took bed %d." % [_resident_name(new_resident), _selected_bed + 1]
		if not previous.is_empty() and previous != new_resident:
			_feedback.text += " %s needs a bed." % _resident_name(previous)
	_refresh()


func _resident_name(id: String) -> String:
	var resident: Dictionary = _names.get(id, {})
	return str(resident.get("displayName", "Resident"))


func _build_bunks() -> void:
	if not Last100RunState.upgrade_dormitory():
		_feedback.text = "The new bunks could not be installed."
		return
	_feedback.text = "Sleep bay upgraded to %d beds." % Last100RunState.dormitory_state()["capacity"]
	_refresh()
	bunks_built.emit()
