extends Node3D

signal room_tap(screen_position: Vector2)

const TAP_SLOP := 14.0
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
@onready var _classroom := get_node_or_null("../BunkerShell/Rooms/room.classroom") as Node3D

var _dragging: bool = false
## Active screen touches: finger index -> viewport position.
var _touches: Dictionary = {}
var _pinch_distance: float = 0.0
var _pinch_midpoint: Vector2 = Vector2.ZERO
var _pan_target: Vector3 = Vector3.ZERO
var _zoom_target: float = 24.0
var _tap_finger := -1
var _tap_start := Vector2.ZERO
var _mouse_tap_start := Vector2.INF
var _floor_expanded := false


func set_floor_expanded(expanded: bool) -> void:
	_floor_expanded = expanded
	_clamp_pan_target()


func _ready() -> void:
	rotation_degrees = Vector3(-10.0, 12.0, 0.0)
	if OS.has_feature("mobile"):
		# A shallower view centers both decks below the phone header.
		rotation_degrees = Vector3(-4.0, 5.0, 0.0)
		position.y = 7.5
		camera.size = 19.5
	if _classroom:
		_classroom.visibility_changed.connect(_clamp_pan_target)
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
	if OS.has_feature("mobile") or world_xy.x > pan_max.x:
		# The camera is behind the room plane; account for its oblique view.
		var plane_offset: Vector3 = basis.z * (_pan_target.z / basis.z.z)
		_pan_target.x += plane_offset.x
		_pan_target.y += plane_offset.y
	_clamp_pan_target()
	punch(punch_amount)


## One-shot framing of the new upper deck and stairs. No delayed tween may
## change the player's subsequent pan or zoom.
func focus_floor_expansion() -> void:
	# Leave the bay to the right of the phone's goal panel.
	var target := Vector3(10.0, 9.0, 4.5)
	var plane_offset: Vector3 = basis.z * ((_pan_target.z - target.z) / basis.z.z)
	_pan_target = Vector3(target.x + plane_offset.x, target.y + plane_offset.y, _pan_target.z)
	_clamp_pan_target()
	_zoom_target = clampf(19.5, min_size, max_size)
	position = _pan_target
	if camera:
		camera.size = _zoom_target


func _clamp_pan_target() -> void:
	var limit := pan_max
	if _floor_expanded:
		limit.y += 5.2
	if is_instance_valid(_classroom) and _classroom.is_visible_in_tree():
		var center := _classroom.global_position
		var plane_offset: Vector3 = basis.z * (_pan_target.z / basis.z.z)
		limit = limit.max(Vector2(center.x + plane_offset.x, center.y + plane_offset.y))
	_pan_target.x = clampf(_pan_target.x, pan_min.x, limit.x)
	_pan_target.y = clampf(_pan_target.y, pan_min.y, limit.y)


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
		elif mouse.button_index == MOUSE_BUTTON_LEFT and mouse.device != InputEvent.DEVICE_ID_EMULATION:
			if mouse.pressed:
				_mouse_tap_start = mouse.position
			else:
				if _mouse_tap_start.distance_to(mouse.position) <= TAP_SLOP:
					room_tap.emit(mouse.position)
				_mouse_tap_start = Vector2.INF
	elif event is InputEventMouseMotion and _dragging:
		var motion := event as InputEventMouseMotion
		_pan_from_screen_delta(motion.relative)


func _handle_screen_touch(touch: InputEventScreenTouch) -> void:
	if touch.pressed:
		_tap_finger = touch.index if _touches.is_empty() else -1
		_tap_start = touch.position
		_touches[touch.index] = touch.position
	else:
		_touches.erase(touch.index)
		if touch.index == _tap_finger:
			_tap_finger = -1
			if not touch.canceled and touch.position.distance_to(_tap_start) <= TAP_SLOP:
				room_tap.emit(touch.position)
	_refresh_pinch_state()


func _handle_screen_drag(drag: InputEventScreenDrag) -> void:
	# GUI controls can consume the press without consuming a later drag.
	if not _touches.has(drag.index):
		return
	if drag.index == _tap_finger and drag.position.distance_to(_tap_start) <= TAP_SLOP:
		return
	_tap_finger = -1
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
