@tool
extends Control
## Isolated art study. All shapes and posed figures are drawn here.

const CARD := Vector2(392, 290)
const SHELL := Color("#1a2428")
const WALL := Color("#303a3d")
const FLOOR := Color("#3d4240")
const INK := Color("#11191b")
const STEEL := Color("#78868a")
const PALE := Color("#f3eadc")
const BRASS := Color("#e6a848")
const WATER := Color("#72d8e6")
const LEAF := Color("#a8d279")
const SUIT := Color("#edc694")
const GLOVE := Color("#ffe4aa")


func _ready() -> void:
	resized.connect(queue_redraw)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), INK)
	var columns := 3 if size.x >= size.y * 1.4 else 1
	var rows := 3 if columns == 1 else 1
	var sheet := Vector2(columns * 410, rows * 308)
	var scale_factor := maxf(0.01, minf((size.x - 20) / sheet.x, (size.y - 20) / sheet.y))
	var origin := (size - sheet * scale_factor) * 0.5
	for station: int in range(3):
		var cell := Vector2(station % columns, floori(float(station) / columns))
		draw_set_transform(origin + (Vector2(9, 9) + cell * Vector2(410, 308)) * scale_factor,
			0.0, Vector2.ONE * scale_factor)
		_room()
		match station:
			0: _ventilation()
			1: _water()
			2: _hydroponics()
	draw_set_transform(Vector2.ZERO)


func _room() -> void:
	draw_rect(Rect2(Vector2.ZERO, CARD), SHELL)
	draw_rect(Rect2(10, 55, 372, 160), WALL)
	draw_colored_polygon(PackedVector2Array([
		Vector2(10, 202), Vector2(382, 202), Vector2(373, 259), Vector2(19, 259),
	]), FLOOR)
	draw_line(Vector2(19, 259), Vector2(373, 259), STEEL, 2.0)
	for x: int in range(34, 370, 40):
		draw_line(Vector2(x, 58), Vector2(x, 201), SHELL, 2.0)
	draw_line(Vector2(24, 234), Vector2(367, 234), Color("#535a54"), 1.0)


func _label(title: String, action: String, accent: Color) -> void:
	var font: Font = ThemeDB.fallback_font
	draw_rect(Rect2(15, 17, 4, 25), accent)
	draw_string(font, Vector2(28, 37), title, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 24, PALE)
	draw_string(font, Vector2(20, 280), action, HORIZONTAL_ALIGNMENT_LEFT, -1.0, 14, accent)


func _plate(bounds: Rect2, surface: Color, edge: Color) -> void:
	draw_rect(bounds, INK)
	draw_rect(bounds.grow(-3.0), surface)
	draw_line(bounds.position + Vector2(3, 3), Vector2(bounds.end.x - 3, bounds.position.y + 3),
		edge, 2.0)


func _ventilation() -> void:
	_label("Lüftung", "Taster drücken", BRASS)
	# Rear bank and duct are visually separate from the floor-mounted control.
	_plate(Rect2(31, 77, 227, 33), STEEL, PALE)
	_plate(Rect2(44, 104, 221, 100), SHELL, STEEL)
	for x: int in [100, 203]:
		var hub := Vector2(x, 151)
		draw_circle(hub, 36, INK, true, -1.0, true)
		draw_circle(hub, 34, STEEL, false, 3.0, true)
		for blade: int in range(4):
			var angle := TAU * float(blade) / 4.0
			draw_arc(hub, 18, angle, angle + 0.74, 12, STEEL, 13.0, true)
		draw_circle(hub, 6, BRASS, true, -1.0, true)
	_plate(Rect2(268, 183, 15, 55), STEEL, PALE)
	_plate(Rect2(254, 162, 34, 25), SHELL, STEEL)
	draw_circle(Vector2(280, 172), 5, BRASS, true, -1.0, true)
	_worker(Vector2(329, 226), Vector2(321, 193), Vector2(311, 171),
		Vector2(297, 180), Vector2(281, 172), Vector2(310, 202), Vector2(316, 218),
		Vector2(340, 239), Vector2(321, 240))


func _water() -> void:
	_label("Wasser", "Probe am Auslauf nehmen", WATER)
	_plate(Rect2(52, 97, 190, 15), STEEL, PALE)
	for x: int in [58, 139]:
		_plate(Rect2(x, 90, 62, 112), STEEL, PALE)
		_plate(Rect2(x + 13, 109, 36, 76), Color("#256a78"), WATER)
		draw_rect(Rect2(x + 17, 139, 28, 40), WATER.darkened(0.30))
		draw_line(Vector2(x + 17, 139), Vector2(x + 45, 139), WATER, 3.0)
	_plate(Rect2(221, 179, 52, 11), STEEL, PALE)
	_plate(Rect2(231, 189, 24, 47), STEEL, PALE)
	draw_polyline(PackedVector2Array([Vector2(240, 178), Vector2(240, 155), Vector2(259, 155),
		Vector2(259, 165)]), WATER, 4.0, true)
	draw_line(Vector2(259, 169), Vector2(259, 175), WATER, 2.0, true)
	_worker(Vector2(326, 222), Vector2(303, 187), Vector2(287, 155),
		Vector2(281, 176), Vector2(261, 178), Vector2(300, 203), Vector2(286, 187),
		Vector2(337, 239), Vector2(307, 240))
	_plate(Rect2(252, 176, 14, 14), Color("#2f7b88"), WATER)


func _hydroponics() -> void:
	_label("Hydroponik", "Blätter in der Pflanzschale prüfen", LEAF)
	_plate(Rect2(37, 76, 195, 132), SHELL, STEEL)
	for y: int in [105, 163]:
		draw_line(Vector2(51, y - 22), Vector2(215, y - 22), PALE, 3.0, true)
		_plate(Rect2(45, y + 22, 177, 14), STEEL, PALE)
		for x: int in [65, 98, 131, 164, 197]:
			_leaf(Vector2(x, y + 23), 12.0)
	_plate(Rect2(202, 195, 83, 16), Color("#77563b"), LEAF)
	_plate(Rect2(212, 211, 59, 27), SHELL, STEEL)
	for x: int in [218, 243, 268]:
		_leaf(Vector2(x, 195), 11.0)
	_worker(Vector2(329, 226), Vector2(302, 197), Vector2(284, 176),
		Vector2(283, 191), Vector2(269, 188), Vector2(296, 213), Vector2(270, 202),
		Vector2(336, 240), Vector2(307, 239))


func _leaf(base: Vector2, height: float) -> void:
	draw_line(base, base - Vector2(0, height), LEAF, 2.0, true)
	draw_colored_polygon(PackedVector2Array([
		base - Vector2(0, 4), base - Vector2(10, height), base - Vector2(3, height),
	]), LEAF.darkened(0.22))
	draw_colored_polygon(PackedVector2Array([
		base - Vector2(0, 7), base + Vector2(10, -height - 6), base + Vector2(7, -height + 2),
	]), LEAF)


func _worker(hip: Vector2, shoulder: Vector2, head: Vector2,
		elbow: Vector2, hand: Vector2, far_elbow: Vector2, far_hand: Vector2,
		near_foot: Vector2, far_foot: Vector2) -> void:
	# Hand endpoints meet the foreground work surface. Legs and head distinguish the poses.
	_limb(PackedVector2Array([hip, far_foot - Vector2(0, 9), far_foot]), 8, Color("#7d796e"))
	_limb(PackedVector2Array([hip, near_foot - Vector2(0, 9), near_foot]), 9, SUIT)
	_limb(PackedVector2Array([shoulder, far_elbow, far_hand]), 7, Color("#aa8c68"))
	_limb(PackedVector2Array([hip, shoulder]), 16, SUIT)
	_limb(PackedVector2Array([shoulder, elbow, hand]), 8, SUIT)
	draw_circle(hand, 4, GLOVE, true, -1.0, true)
	draw_circle(head, 11, INK, true, -1.0, true)
	draw_circle(head, 8, SUIT, true, -1.0, true)
	draw_arc(head, 10, PI, TAU, 12, PALE, 3.0, true)
	draw_line(head - Vector2(12, 1), head + Vector2(5, -1), PALE, 3.0, true)


func _limb(points: PackedVector2Array, width: float, fill: Color) -> void:
	draw_polyline(points, INK, width + 4.0, true)
	draw_polyline(points, fill, width, true)
