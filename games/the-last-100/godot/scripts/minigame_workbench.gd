extends Control
## Artwork and state projection only. Buttons and minigame rules remain in the presenters.

const ART_ROOT := "res://assets/minigames/workbenches/"
const VAULT_AAA_ART := "res://assets/ui/generated/workbenches/cache_crack_vault_aaa.png"
const INK := Color(0.06, 0.095, 0.1)
const STEEL := Color(0.18, 0.24, 0.25)
const RIM := Color(0.38, 0.46, 0.45)
const DIM := Color(0.54, 0.64, 0.62)
const MINT := Color(0.53, 0.91, 0.78)
const BRASS := Color(1.0, 0.76, 0.38)
const RUST := Color(0.96, 0.48, 0.35)
const PAPER := Color(0.92, 0.93, 0.88)

@export_enum("Pipe", "Cache") var instrument: int = 0

var board_view: Dictionary = {}
var _art: Texture2D
var _mono_font: Font


func _ready() -> void:
	var file := ART_ROOT + "pipe_patch_bench.webp"
	if instrument == 1:
		file = VAULT_AAA_ART if ResourceLoader.exists(VAULT_AAA_ART) or FileAccess.file_exists(VAULT_AAA_ART) else (ART_ROOT + "cache_crack_bench.webp")
	if ResourceLoader.exists(file):
		_art = ResourceLoader.load(file) as Texture2D
	elif FileAccess.file_exists(file):
		var img := Image.load_from_file(ProjectSettings.globalize_path(file))
		if img and not img.is_empty():
			_art = ImageTexture.create_from_image(img)
	if ResourceLoader.exists("res://assets/fonts/ShareTechMono-Regular.ttf", "FontFile"):
		_mono_font = load("res://assets/fonts/ShareTechMono-Regular.ttf") as Font
	resized.connect(queue_redraw)


func show_route(labels: Array[String], states: Array[String]) -> void:
	board_view = {"labels": labels, "states": states}
	queue_redraw()


func show_lock(target: int, states: Array[String], values: Array[String]) -> void:
	board_view = {"target": target, "states": states, "values": values}
	queue_redraw()


func delivery_summary(rewards: Dictionary, confirmed: bool) -> String:
	if not confirmed:
		return "Bunker delivery unconfirmed."
	var supplies: Array[String] = []
	for key in rewards:
		var count: int = int(rewards[key])
		if count > 0:
			supplies.append("%d %s" % [count, str(key).replace("-", " ")])
	return "Delivered to the bunker: " + " · ".join(supplies) if not supplies.is_empty() else "No supplies recovered this time."


func _draw() -> void:
	if size.x < 32 or size.y < 32 or board_view.is_empty():
		return
	var edge := Rect2(Vector2(2, 2), size - Vector2(4, 4))
	draw_rect(edge, INK)
	draw_rect(edge, RIM, false, 2)
	var inset := edge.grow(-8)
	if _art:
		var art_size := _art.get_size()
		var crop_scale := maxf(inset.size.x / art_size.x, inset.size.y / art_size.y)
		var sampled := inset.size / crop_scale
		draw_texture_rect_region(_art, inset, Rect2((art_size - sampled) * 0.5, sampled))
		draw_rect(inset, Color(0.04, 0.06, 0.07, 0.18 if instrument == 1 else 0.5))
	else:
		_draw_plate(inset)
	if instrument == 0:
		_draw_route(inset)
	else:
		_draw_lock(inset)


func _draw_plate(bounds: Rect2) -> void:
	draw_rect(bounds, STEEL.darkened(0.24))
	var deck := bounds.grow(-12)
	draw_rect(deck, STEEL)
	draw_rect(deck, RIM.darkened(0.35), false, 2)
	var fasteners := [deck.position, Vector2(deck.end.x, deck.position.y), deck.end, Vector2(deck.position.x, deck.end.y)]
	for edge: Vector2 in fasteners:
		var screw := edge.lerp(deck.get_center(), 0.055)
		draw_circle(screw, 5, INK)
		draw_circle(screw - Vector2(0, 1), 3, RIM)
		draw_line(screw - Vector2(2, 1), screw + Vector2(2, 1), INK, 1.5, true)
	var rail_start := deck.position + Vector2(20, deck.size.y * 0.15)
	var rail_end := Vector2(deck.end.x - 20, rail_start.y)
	draw_line(rail_start, rail_end, INK, 5, true)
	draw_line(rail_start + Vector2(0, 3), rail_end + Vector2(0, 3), RIM.darkened(0.3), 1, true)
	var lower_rail := Vector2(0, deck.size.y * 0.7)
	draw_line(rail_start + lower_rail, rail_end + lower_rail, INK, 5, true)


func _draw_route(bounds: Rect2) -> void:
	var labels: Array = board_view["labels"]
	var states: Array = board_view["states"]
	if labels.size() < 2:
		return
	var plate := Rect2(bounds.position + bounds.size * Vector2(0.055, 0.28), bounds.size * Vector2(0.89, 0.48))
	draw_rect(plate, Color(0.06, 0.12, 0.13, 0.94))
	draw_rect(plate, RIM, false, 1)
	var route := plate.grow(-18)
	var step := route.size.x / float(labels.size() - 1)
	var inline := route.get_center().y
	var radius := clampf(step * 0.15, 6, 14)
	var points := PackedVector2Array()
	for i in range(labels.size()):
		points.append(Vector2(route.position.x + float(i) * step, inline))
	for i in range(points.size() - 1):
		var state: String = states[i]
		var color := _state_color(state)
		draw_line(points[i], points[i + 1], INK.darkened(0.5), 14, true)
		if state == "joined":
			draw_line(points[i], points[i + 1], color.darkened(0.35), 9, true)
			draw_line(points[i] - Vector2(0, 2), points[i + 1] - Vector2(0, 2), color, 2, true)
		else:
			draw_dashed_line(points[i], points[i + 1], color, 4, 8, true, true)
		var center := (points[i] + points[i + 1]) * 0.5 - Vector2(0, 21)
		if state == "next":
			_center_text("+", center, 18, color)
		elif state == "joined":
			_center_text("✓", center, 15, color)
	for i in range(points.size()):
		draw_circle(points[i], radius + 3, INK.darkened(0.4))
		draw_circle(points[i], radius, RIM)
		draw_circle(points[i], radius * 0.6, INK)
		var scale := clampi(int(step / 4.1), 11, 16)
		_center_text(labels[i], points[i] + Vector2(0, radius + 17), scale, PAPER)


func _draw_lock(bounds: Rect2) -> void:
	var states: Array = board_view["states"]
	var values: Array = board_view["values"]
	var target: int = board_view["target"]
	var dial := bounds.position + bounds.size * Vector2(0.5, 0.39)
	var radius := minf(bounds.size.x, bounds.size.y) * 0.185
	draw_circle(dial, radius + 3, Color(0.05, 0.07, 0.08, 0.92))
	draw_circle(dial, radius, Color(0.32, 0.27, 0.18, 0.9))
	draw_circle(dial, radius - 3, Color(0.07, 0.09, 0.10, 0.96))
	for i in range(4):
		var direction := Vector2.UP.rotated(float(i) * TAU / 4.0)
		var color := BRASS if i == target else DIM
		draw_line(dial + direction * radius * 0.72, dial + direction * radius * 0.92, color, 4 if i == target else 2, true)
	_center_text(str(target) if target >= 0 else "—", dial, maxi(26, int(radius * 0.85)), BRASS if target >= 0 else DIM)
	var strip := Rect2(bounds.position + bounds.size * Vector2(0.11, 0.79), bounds.size * Vector2(0.78, 0.13))
	var cell_width := strip.size.x / float(states.size())
	for i in range(states.size()):
		var cell := Rect2(strip.position + Vector2(float(i) * cell_width, 0), Vector2(cell_width - 5, strip.size.y))
		var state: String = states[i]
		var color := _state_color(state)
		draw_rect(cell, Color(0.13, 0.16, 0.13, 0.92) if state == "next" else Color(0.07, 0.10, 0.12, 0.90))
		draw_rect(cell, color, false, 2 if state == "next" else 1)
		var value: String = values[i]
		if state == "joined":
			value += " ✓"
		elif state == "missed":
			value = "×" if value == "—" else value + " ×"
		var glyph_color := Color(0.62, 0.68, 0.70, 0.92) if state == "unset" else color
		_center_text(value, cell.get_center(), clampi(int(cell_width * 0.28), 12, 22), glyph_color)


func _state_color(state: String) -> Color:
	match state:
		"joined":
			return MINT
		"next":
			return BRASS
		"missed":
			return RUST
		_:
			return DIM


func _center_text(value: String, center: Vector2, font_size: int, color: Color) -> void:
	var font: Font = _mono_font if _mono_font != null else ThemeDB.fallback_font
	var width := font.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size).x
	var baseline := center.y + (font.get_ascent(font_size) - font.get_descent(font_size)) * 0.5
	draw_string(font, Vector2(center.x - width * 0.5, baseline), value, HORIZONTAL_ALIGNMENT_LEFT, -1, font_size, color)
