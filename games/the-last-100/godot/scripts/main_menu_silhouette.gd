extends Control
## Title screen layout with an original geometric fallback for filtered builds.

const ART_SIZE := Vector2(740, 680)
const SKY := Color(0.13, 0.17, 0.18)
const HORIZON := Color(0.30, 0.24, 0.19)
const GROUND := Color(0.125, 0.13, 0.125)
const METAL := Color(0.28, 0.25, 0.20)
const RIM := Color(0.57, 0.48, 0.33)
const RECESS := Color(0.067, 0.072, 0.068)
const WARM := Color(1.0, 0.69, 0.34)


func _ready() -> void:
	resized.connect(queue_redraw)
	get_viewport().size_changed.connect(_schedule_menu_layout)
	_load_menu_illustration()
	_schedule_menu_layout()


func _load_menu_illustration() -> void:
	var picture := get_node("../BackgroundImage") as TextureRect
	for art_path in [
		"res://assets/ui/generated/main-menu/bunker-entry-v2.png",
		"res://assets/ui/generated/main-menu/background.jpg",
	]:
		var texture: Texture2D
		if ResourceLoader.exists(art_path):
			texture = load(art_path) as Texture2D
		elif OS.has_feature("editor") and FileAccess.file_exists(art_path):
			# Source playtests may run before the editor has imported the review art.
			var source_image := Image.load_from_file(art_path)
			if source_image and not source_image.is_empty():
				texture = ImageTexture.create_from_image(source_image)
		if texture:
			picture.texture = texture
			picture.show()
			hide()
			return


func _schedule_menu_layout() -> void:
	# Dynamic controls are added by scene_flow after the illustration enters the tree.
	_apply_menu_presentation.call_deferred()


func _apply_menu_presentation() -> void:
	if not is_inside_tree():
		return
	var screen := get_parent() as Control
	var extent := screen.size
	if extent.x <= 0.0 or extent.y <= 0.0:
		return
	var window_size := Vector2(get_window().size)
	var physical_scale := maxf(0.01, minf(window_size.x / extent.x, window_size.y / extent.y))
	var inset := clampf(extent.x * 0.032, 18.0, 54.0)
	var panel_width := minf(720.0, extent.x * (0.44 if extent.x >= extent.y else 0.86))
	var content_width := panel_width - 2.0 * inset

	var panel := screen.get_node("BottomWash") as ColorRect
	_place_control(panel, Rect2(0, 0, panel_width, extent.y))
	panel.color = Color("#121617")
	_ensure_menu_bulkhead_art(panel)
	var image_bounds := Rect2(panel_width, 0, extent.x - panel_width, extent.y)
	_place_control(screen.get_node("BackgroundImage"), image_bounds)
	_place_control(screen.get_node("HeroDim"), image_bounds)
	_place_control(self, image_bounds)

	var brand := screen.get_node("Brand") as VBoxContainer
	brand.alignment = BoxContainer.ALIGNMENT_CENTER
	var title := brand.get_node("Title") as Label
	var title_font := title.get_theme_font("font")
	var title_width := title_font.get_string_size(title.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 100).x
	var title_fs := clampi(floori(100.0 * (content_width - 14.0) / maxf(1.0, title_width)), 22, 84)
	while title_fs > 20 and title_font.get_string_size(title.text, HORIZONTAL_ALIGNMENT_LEFT, -1, title_fs).x > content_width - 10.0:
		title_fs -= 1
	title.add_theme_font_size_override("font_size", title_fs)
	title.update_minimum_size()
	brand.custom_minimum_size = Vector2.ZERO
	_place_control(brand, Rect2(inset, 0, content_width, extent.y))
	brand.set_deferred(&"size", Vector2(content_width, extent.y))
	var menu_font_size := maxi(23, ceili(13.0 / physical_scale))
	(brand.get_node("Kicker") as Label).add_theme_font_size_override("font_size", menu_font_size - 2)
	(brand.get_node("Body") as Label).add_theme_font_size_override("font_size", menu_font_size)

	var nav := brand.get_node("Nav") as Container
	var action_size := ceilf(49.0 / physical_scale)
	for node in nav.get_children():
		var button := node as Button
		var primary := button.name == &"NextButton"
		button.custom_minimum_size = Vector2(0, maxf(70.0 if primary else 56.0, action_size))
		button.add_theme_font_size_override("font_size", menu_font_size)
		_apply_action_style(button, primary)


func _place_control(control: Control, bounds: Rect2) -> void:
	control.set_anchors_preset(Control.PRESET_TOP_LEFT)
	control.position = bounds.position
	control.size = bounds.size


func _apply_action_style(button: Button, primary: bool) -> void:
	if button.has_theme_stylebox_override("normal"):
		return
	var text_color := Color("#141716") if primary else Color("#ece5d4")
	var hover_color := Color("#141716") if primary else Color("#ffd57a")
	button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	button.add_theme_color_override("font_color", text_color)
	button.add_theme_color_override("font_hover_color", hover_color)
	button.add_theme_color_override("font_pressed_color", text_color)
	button.add_theme_color_override("font_focus_color", hover_color)
	button.add_theme_color_override("font_outline_color", Color(0, 0, 0, 0) if primary else Color(0.03, 0.04, 0.04, 0.92))
	button.add_theme_constant_override("outline_size", 0 if primary else 1)
	var normal_path := "res://assets/ui/generated/gui/btn_primary_amber.png" if primary else "res://assets/ui/generated/gui/btn_steel_normal.png"
	var hover_path := "res://assets/ui/generated/gui/btn_primary_amber_hover.png" if primary else "res://assets/ui/generated/gui/btn_steel_hover.png"
	var pressed_path := "res://assets/ui/generated/gui/btn_primary_amber_pressed.png" if primary else "res://assets/ui/generated/gui/btn_steel_pressed.png"
	button.add_theme_stylebox_override("normal", _textured_action_style(normal_path, Color("#d9a854") if primary else Color("#151a1b"), primary))
	button.add_theme_stylebox_override("hover", _textured_action_style(hover_path, Color("#edbc69") if primary else Color("#252e2f"), primary))
	button.add_theme_stylebox_override("pressed", _textured_action_style(pressed_path, Color("#b98842") if primary else Color("#303a3a"), primary))
	var focus := _action_style(Color("#d9a854") if primary else Color("#151a1b"))
	focus.draw_center = false
	focus.border_color = Color("#ffd57a")
	focus.set_border_width_all(2)
	button.add_theme_stylebox_override("focus", focus)


func _textured_action_style(tex_path: String, fallback_color: Color, primary: bool = false) -> StyleBox:
	var tex: Texture2D = load(tex_path) as Texture2D if ResourceLoader.exists(tex_path, "Texture2D") else null
	if tex == null and FileAccess.file_exists(tex_path):
		var img := Image.load_from_file(tex_path)
		if img and not img.is_empty():
			tex = ImageTexture.create_from_image(img)
	if tex == null:
		return _action_style(fallback_color)
	var style := StyleBoxTexture.new()
	style.texture = tex
	var hm := 18.0 if primary else 14.0
	style.texture_margin_left = hm
	style.texture_margin_top = 10.0
	style.texture_margin_right = hm
	style.texture_margin_bottom = 10.0
	style.content_margin_left = 28.0 if primary else 22.0
	style.content_margin_right = 24.0 if primary else 18.0
	style.content_margin_top = 10.0
	style.content_margin_bottom = 10.0
	return style


func _ensure_menu_bulkhead_art(panel: ColorRect) -> void:
	if panel == null or panel.get_node_or_null("MenuBulkheadArt") != null:
		return
	var tex_path := "res://assets/ui/generated/gui/menu_sidebar_plate.png"
	var tex: Texture2D = load(tex_path) as Texture2D if ResourceLoader.exists(tex_path, "Texture2D") else null
	if tex == null and FileAccess.file_exists(tex_path):
		var img := Image.load_from_file(tex_path)
		if img and not img.is_empty():
			tex = ImageTexture.create_from_image(img)
	if tex != null:
		var art := TextureRect.new()
		art.name = "MenuBulkheadArt"
		art.texture = tex
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		art.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(art)
	var divider := ColorRect.new()
	divider.name = "MenuBulkheadDivider"
	divider.color = Color("#8a6c3a")
	divider.anchor_left = 1.0
	divider.anchor_right = 1.0
	divider.anchor_top = 0.0
	divider.anchor_bottom = 1.0
	divider.offset_left = -2.0
	divider.offset_right = 0.0
	divider.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(divider)


func _action_style(color: Color) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = color
	style.content_margin_left = 18.0
	style.content_margin_right = 14.0
	style.set_corner_radius_all(3)
	return style


func _draw() -> void:
	var scale_factor := minf(size.x / ART_SIZE.x, size.y / ART_SIZE.y)
	if scale_factor <= 0.0:
		return
	var origin := (size - ART_SIZE * scale_factor) * 0.5
	draw_rect(Rect2(Vector2.ZERO, size), GROUND)
	if origin.y > 0.0:
		draw_rect(Rect2(0, 0, size.x, origin.y + 1), SKY)
	draw_set_transform(origin, 0.0, Vector2.ONE * scale_factor)
	_draw_surface()
	_draw_vault()
	draw_set_transform(Vector2.ZERO)


func _solid(points: Array[Vector2], color: Color) -> void:
	draw_colored_polygon(PackedVector2Array(points), color)


func _draw_surface() -> void:
	for band in range(24):
		var height := 18.0
		draw_rect(Rect2(0, float(band) * height, ART_SIZE.x, height + 1.0), SKY.lerp(HORIZON, float(band) / 23.0))
	_solid([Vector2(0, 308), Vector2(88, 267), Vector2(154, 282), Vector2(235, 230), Vector2(340, 268),
		Vector2(506, 208), Vector2(635, 252), Vector2(740, 223), Vector2(740, 520), Vector2(0, 520)], Color(0.26, 0.25, 0.21))
	_solid([Vector2(0, 386), Vector2(104, 326), Vector2(179, 351), Vector2(240, 324), Vector2(343, 363),
		Vector2(503, 285), Vector2(615, 321), Vector2(740, 271), Vector2(740, 548), Vector2(0, 548)], Color(0.18, 0.20, 0.18))
	_solid([Vector2(0, 516), Vector2(170, 491), Vector2(419, 502), Vector2(590, 467), Vector2(740, 499),
		Vector2(740, 680), Vector2(0, 680)], GROUND)
	_solid([Vector2(290, 532), Vector2(477, 532), Vector2(611, 680), Vector2(159, 680)], Color(0.24, 0.225, 0.19))
	draw_line(Vector2(292, 546), Vector2(182, 680), RIM.darkened(0.35), 2.0, true)
	draw_line(Vector2(475, 546), Vector2(586, 680), RIM.darkened(0.35), 2.0, true)
	for x in [80.0, 104.0, 132.0, 638.0, 668.0, 699.0]:
		var y := 566.0 + fmod(x * 13.0, 80.0)
		_solid([Vector2(x - 18, y + 8), Vector2(x, y - 5), Vector2(x + 13, y), Vector2(x + 23, y + 8)], RECESS)


func _draw_vault() -> void:
	# Block out the shelter in planes so the entry reads at small screen sizes.
	_solid([Vector2(105, 546), Vector2(160, 296), Vector2(263, 252), Vector2(594, 265),
		Vector2(650, 337), Vector2(708, 546)], RECESS)
	_solid([Vector2(139, 538), Vector2(178, 307), Vector2(258, 275), Vector2(575, 285),
		Vector2(631, 347), Vector2(674, 538)], Color(0.31, 0.29, 0.23))
	_solid([Vector2(139, 538), Vector2(178, 307), Vector2(258, 275), Vector2(239, 537)], Color(0.39, 0.34, 0.26))
	_solid([Vector2(575, 285), Vector2(631, 347), Vector2(674, 538), Vector2(551, 538)], Color(0.20, 0.20, 0.17))
	draw_line(Vector2(178, 307), Vector2(258, 275), RIM, 3.0, true)
	draw_line(Vector2(258, 275), Vector2(575, 285), RIM, 3.0, true)
	draw_rect(Rect2(149, 530, 497, 14), RECESS)
	draw_line(Vector2(594, 285), Vector2(594, 179), METAL, 4.0, true)
	draw_line(Vector2(579, 208), Vector2(608, 201), RIM, 2.0, true)
	draw_circle(Vector2(594, 179), 3.0, WARM, true, -1.0, true)
	_draw_door()


func _draw_door() -> void:
	_solid([Vector2(237, 537), Vector2(237, 363), Vector2(278, 316), Vector2(518, 316),
		Vector2(552, 360), Vector2(552, 537)], RIM)
	_solid([Vector2(251, 530), Vector2(251, 369), Vector2(285, 332), Vector2(510, 332),
		Vector2(537, 369), Vector2(537, 530)], RECESS)
	_solid([Vector2(268, 520), Vector2(268, 376), Vector2(295, 350), Vector2(502, 350),
		Vector2(520, 378), Vector2(520, 520)], METAL)
	_solid([Vector2(268, 520), Vector2(268, 376), Vector2(295, 350), Vector2(394, 350),
		Vector2(394, 520)], Color(0.36, 0.31, 0.24))
	draw_rect(Rect2(277, 470, 235, 19), Color(0.15, 0.15, 0.13))
	for stripe in range(7):
		var x := 280.0 + float(stripe) * 30.0
		_solid([Vector2(x, 489), Vector2(x + 12, 489), Vector2(x + 29, 470), Vector2(x + 17, 470)], Color(0.61, 0.45, 0.25))
	draw_line(Vector2(394, 352), Vector2(394, 520), RECESS, 3.0, true)
	draw_line(Vector2(267, 518), Vector2(520, 518), RIM.darkened(0.28), 2.0, true)
	var lock := Vector2(394, 425)
	draw_circle(lock, 26.0, RECESS, true, -1.0, true)
	draw_circle(lock, 20.0, RIM, false, 3.0, true)
	for spoke in range(3):
		var tip := Vector2.RIGHT.rotated(0.5 + float(spoke) * TAU / 3.0)
		draw_line(lock + tip * 4.0, lock + tip * 18.0, RIM, 3.0, true)
	for lamp_x in [211.0, 572.0]:
		var lamp := Vector2(lamp_x, 395.0)
		for radius in [45.0, 32.0, 20.0]:
			draw_circle(lamp, radius, Color(WARM, 0.08), true, -1.0, true)
		draw_rect(Rect2(lamp - Vector2(8, 15), Vector2(16, 30)), RECESS)
		draw_rect(Rect2(lamp - Vector2(3, 10), Vector2(6, 20)), WARM)
