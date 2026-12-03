extends Node3D
## Orthographic cutaway camera rig: pan and zoom hooks only.
## Does not own simulation state. Keyboard, mouse, one-finger drag, and pinch call pan_by / zoom_by.
## Touch deltas map through ortho size / viewport height so phone landscape stays usable.
## Targets lerp smoothly; pan is clamped so the view stays out of the rock overburden.

@export var pan_speed: float = 14.0
@export var zoom_speed: float = 10.0
@export var min_size: float = 10.0
@export var max_size: float = 40.0
@export var drag_pan_scale: float = 0.04
@export var pinch_zoom_scale: float = 0.05
@export var pan_lerp: float = 14.0
@export var zoom_lerp: float = 12.0
## World XY bounds for the camera rig. Max Y keeps the cutaway below SurfaceLandscape / RockOverburden.
@export var pan_min: Vector2 = Vector2(-22.0, 1.2)
@export var pan_max: Vector2 = Vector2(20.0, 8.4)

@onready var camera: Camera3D = $Camera3D

var _dragging: bool = false
## Active screen touches: finger index -> viewport position.
var _touches: Dictionary = {}
var _pinch_distance: float = 0.0
var _pinch_midpoint: Vector2 = Vector2.ZERO
var _pan_target: Vector3 = Vector3.ZERO
var _zoom_target: float = 24.0


func _ready() -> void:
	rotation_degrees = Vector3(-10.0, 12.0, 0.0)
	_pan_target = position
	_clamp_pan_target()
	position = _pan_target
	if camera:
		camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		camera.current = true
		_zoom_target = clampf(camera.size, min_size, max_size)
		camera.size = _zoom_target


func pan_by(offset: Vector2) -> void:
	# Cutaway plane is local X (along rooms) and local Y (floors).
	_pan_target += Vector3(offset.x, offset.y, 0.0)
	_clamp_pan_target()


func zoom_by(delta: float) -> void:
	_zoom_target = clampf(_zoom_target + delta, min_size, max_size)


## Brief ortho punch (zoom in then settle) — Expand / loot return juice.
func punch(amount: float = 2.2) -> void:
	if camera == null:
		return
	var peak: float = clampf(camera.size - amount, min_size, max_size)
	_zoom_target = peak
	camera.size = peak
	var settle: float = clampf(peak + amount * 0.55, min_size, max_size)
	var tween: Tween = create_tween()
	tween.tween_interval(0.08)
	tween.tween_callback(func() -> void:
		_zoom_target = settle
	)


## Pan toward a world XY cutaway point, then punch. Used after Expand builds a bay.
func focus_world_xy(world_xy: Vector2, punch_amount: float = 2.4) -> void:
	_pan_target = Vector3(world_xy.x, world_xy.y, _pan_target.z)
	_clamp_pan_target()
	punch(punch_amount)


func _clamp_pan_target() -> void:
	_pan_target.x = clampf(_pan_target.x, pan_min.x, pan_max.x)
	_pan_target.y = clampf(_pan_target.y, pan_min.y, pan_max.y)


func _process(delta: float) -> void:
	var pan := Vector2.ZERO
	if Input.is_action_pressed("camera_pan_left"):
		pan.x -= 1.0
	if Input.is_action_pressed("camera_pan_right"):
		pan.x += 1.0
	if Input.is_action_pressed("camera_pan_up"):
		pan.y += 1.0
	if Input.is_action_pressed("camera_pan_down"):
		pan.y -= 1.0
	if pan != Vector2.ZERO:
		pan_by(pan.normalized() * pan_speed * delta)
	if Input.is_action_pressed("camera_zoom_in"):
		zoom_by(-zoom_speed * delta)
	if Input.is_action_pressed("camera_zoom_out"):
		zoom_by(zoom_speed * delta)

	var pan_t: float = 1.0 - exp(-pan_lerp * delta)
	var zoom_t: float = 1.0 - exp(-zoom_lerp * delta)
	position = position.lerp(_pan_target, pan_t)
	if camera:
		camera.size = lerpf(camera.size, _zoom_target, zoom_t)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventScreenTouch:
		_handle_screen_touch(event as InputEventScreenTouch)
		get_viewport().set_input_as_handled()
		return
	if event is InputEventScreenDrag:
		_handle_screen_drag(event as InputEventScreenDrag)
		get_viewport().set_input_as_handled()
		return
	if event is InputEventMouseButton:
		var mouse := event as InputEventMouseButton
		if mouse.button_index == MOUSE_BUTTON_WHEEL_UP and mouse.pressed:
			zoom_by(-zoom_speed * 0.15)
		elif mouse.button_index == MOUSE_BUTTON_WHEEL_DOWN and mouse.pressed:
			zoom_by(zoom_speed * 0.15)
		elif mouse.button_index == MOUSE_BUTTON_MIDDLE or mouse.button_index == MOUSE_BUTTON_RIGHT:
			_dragging = mouse.pressed
	elif event is InputEventMouseMotion and _dragging:
		var motion := event as InputEventMouseMotion
		_pan_from_screen_delta(motion.relative)


func _handle_screen_touch(touch: InputEventScreenTouch) -> void:
	if touch.pressed:
		_touches[touch.index] = touch.position
	else:
		_touches.erase(touch.index)
	_refresh_pinch_state()


func _handle_screen_drag(drag: InputEventScreenDrag) -> void:
	_touches[drag.index] = drag.position
	if _touches.size() >= 2:
		var dist := _touch_distance()
		var mid := _touch_midpoint()
		if _pinch_distance > 0.0:
			# Multiplicative pinch keeps phone landscape zoom stable across DPI.
			var ratio := _pinch_distance / maxf(dist, 1.0)
			_zoom_target = clampf(_zoom_target * ratio, min_size, max_size)
			var mid_delta: Vector2 = mid - _pinch_midpoint
			_pan_from_screen_delta(mid_delta)
		_pinch_distance = dist
		_pinch_midpoint = mid
	elif _touches.size() == 1:
		_pan_from_screen_delta(drag.relative)
		_pinch_distance = 0.0


func _refresh_pinch_state() -> void:
	if _touches.size() >= 2:
		_pinch_distance = _touch_distance()
		_pinch_midpoint = _touch_midpoint()
	else:
		_pinch_distance = 0.0
		_pinch_midpoint = Vector2.ZERO


func _pan_from_screen_delta(screen_delta: Vector2) -> void:
	# Ortho height maps to viewport height; landscape phones keep world-speed pan.
	var scale := _screen_to_world_scale()
	pan_by(Vector2(-screen_delta.x, screen_delta.y) * scale)


func _screen_to_world_scale() -> float:
	var vp_size: Vector2 = get_viewport().get_visible_rect().size
	var height := maxf(vp_size.y, 1.0)
	var ortho := _zoom_target if camera else 24.0
	# Fallback constant keeps desktop middle-drag feel if viewport is tiny.
	return maxf(ortho / height, drag_pan_scale)


func _touch_distance() -> float:
	if _touches.size() < 2:
		return 0.0
	var positions: Array = _touches.values()
	var a: Vector2 = positions[0] as Vector2
	var b: Vector2 = positions[1] as Vector2
	return a.distance_to(b)


func _touch_midpoint() -> Vector2:
	if _touches.size() < 2:
		return Vector2.ZERO
	var positions: Array = _touches.values()
	var a: Vector2 = positions[0] as Vector2
	var b: Vector2 = positions[1] as Vector2
	return (a + b) * 0.5
