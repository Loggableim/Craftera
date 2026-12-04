extends Control
## Draws the station when its review illustration is unavailable.

const WALL := Color("#272822")
const IRON := Color("#333831")
const STEEL := Color("#535a4f")
const EDGE := Color("#81816a")
const SHADOW := Color("#101411")
const BRASS := Color("#d7a254")
const WATER := Color("#73aaa5")
const LEAF := Color("#a3bb73")

var station := "air":
	set(value):
		station = value
		queue_redraw()


func _ready() -> void:
	resized.connect(queue_redraw)


func _draw() -> void:
	draw_rect(Rect2(Vector2.ZERO, size), Color("#131613"))
	var available := size - Vector2(32, 99)
	if available.x <= 0.0 or available.y <= 0.0:
		return
	var factor := minf(available.x / 600.0, available.y / 440.0)
	var origin := Vector2(16, 86) + (available - Vector2(600, 440) * factor) / 2.0
	draw_set_transform(origin, 0.0, Vector2.ONE * factor)

	_plate(Rect2(10, 12, 580, 374), WALL)
	draw_rect(Rect2(32, 34, 536, 324), SHADOW, false, 3.0)
	for x: int in [56, 184, 312, 440, 544]:
		draw_line(Vector2(x, 35), Vector2(x, 359), IRON, 2.0, true)
	draw_colored_polygon(PackedVector2Array([
		Vector2(10, 356), Vector2(590, 356), Vector2(570, 420), Vector2(30, 420)
	]), SHADOW)
	draw_line(Vector2(30, 418), Vector2(570, 418), STEEL, 2.0, true)
	for x: int in range(55, 550, 28):
		draw_line(Vector2(x, 396), Vector2(x + 14, 380), Color("#8d7043"), 4.0, true)

	match station:
		"power": _draw_generator()
		"water": _draw_treatment()
		"food": _draw_hydroponics()
		_: _draw_ventilation()
	draw_set_transform(Vector2.ZERO)


func _draw_generator() -> void:
	_pipe(PackedVector2Array([Vector2(122, 72), Vector2(122, 111), Vector2(210, 111), Vector2(210, 173)]), BRASS)
	_plate(Rect2(97, 309, 411, 48), IRON)
	_plate(Rect2(118, 169, 256, 149), STEEL)
	for x: int in range(144, 355, 23):
		draw_rect(Rect2(x, 191, 8, 103), SHADOW)
	_plate(Rect2(341, 144, 155, 181), IRON)
	_plate(Rect2(358, 162, 121, 72), SHADOW)
	draw_arc(Vector2(418, 213), 28, PI, TAU, 28, BRASS, 3.0, true)
	for x: int in [371, 418, 465]:
		draw_circle(Vector2(x, 263), 6.0, BRASS, true, -1.0, true)
	draw_rect(Rect2(364, 288, 109, 12), STEEL)


func _draw_treatment() -> void:
	_pipe(PackedVector2Array([Vector2(89, 306), Vector2(89, 111), Vector2(497, 111), Vector2(497, 315)]), WATER)
	for x: int in [154, 315]:
		_plate(Rect2(x, 144, 132, 186), STEEL)
		draw_arc(Vector2(x + 66, 146), 53, PI, TAU, 28, WATER, 3.0, true)
		draw_line(Vector2(x + 12, 208), Vector2(x + 120, 208), EDGE, 6.0)
		draw_line(Vector2(x + 12, 275), Vector2(x + 120, 275), IRON, 8.0)
		draw_circle(Vector2(x + 66, 239), 13.0, WATER, false, 3.0, true)
	_plate(Rect2(126, 330, 348, 27), IRON)


func _draw_hydroponics() -> void:
	_pipe(PackedVector2Array([Vector2(122, 335), Vector2(122, 120), Vector2(475, 120), Vector2(475, 333)]), LEAF)
	for y: int in [195, 278]:
		draw_rect(Rect2(159, y - 51, 282, 7), LEAF)
		_plate(Rect2(143, y + 22, 314, 29), STEEL)
		for x: int in [174, 231, 288, 345, 402]:
			draw_line(Vector2(x, y + 23), Vector2(x + 2, y - 6), LEAF, 4.0, true)
			draw_line(Vector2(x, y + 12), Vector2(x - 10, y + 1), LEAF, 5.0, true)
			draw_line(Vector2(x, y + 7), Vector2(x + 13, y - 4), LEAF, 5.0, true)


func _draw_ventilation() -> void:
	_plate(Rect2(70, 141, 460, 156), STEEL)
	_plate(Rect2(50, 165, 500, 101), IRON)
	for x: int in [206, 394]:
		var hub := Vector2(x, 216)
		draw_circle(hub, 69.0, SHADOW, true, -1.0, true)
		draw_circle(hub, 63.0, EDGE, false, 3.0, true)
		for blade: int in range(5):
			var angle := TAU * float(blade) / 5.0
			draw_arc(hub, 43, angle, angle + 0.65, 12, WATER.darkened(0.28), 16.0, true)
		draw_circle(hub, 15.0, STEEL, true, -1.0, true)
	for x: int in [93, 106, 494, 507]:
		draw_line(Vector2(x, 186), Vector2(x, 245), EDGE, 3.0)
	_plate(Rect2(100, 297, 400, 23), IRON)


func _pipe(points: PackedVector2Array, tint: Color) -> void:
	draw_polyline(points, SHADOW, 25.0, true)
	draw_polyline(points, IRON, 17.0, true)
	draw_polyline(points, tint.darkened(0.32), 4.0, true)


func _plate(bounds: Rect2, tint: Color) -> void:
	draw_rect(bounds, SHADOW)
	draw_rect(bounds.grow(-4.0), tint)
	draw_line(bounds.position + Vector2(4, 4), Vector2(bounds.end.x - 4, bounds.position.y + 4), EDGE, 2.0)
