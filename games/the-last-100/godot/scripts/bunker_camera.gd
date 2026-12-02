extends Node3D
## Orthographic cutaway camera rig: pan and zoom hooks only.
## Does not own simulation state. Touch/pinch can call pan_by / zoom_by later.

@export var pan_speed: float = 14.0
@export var zoom_speed: float = 10.0
@export var min_size: float = 8.0
@export var max_size: float = 48.0
@export var drag_pan_scale: float = 0.04

@onready var camera: Camera3D = $Camera3D

var _dragging: bool = false


func _ready() -> void:
	rotation_degrees = Vector3(-10.0, 12.0, 0.0)
	if camera:
		camera.projection = Camera3D.PROJECTION_ORTHOGONAL
		camera.current = true


func pan_by(offset: Vector2) -> void:
	# Cutaway plane is local X (along rooms) and local Y (floors).
	translate(Vector3(offset.x, offset.y, 0.0))


func zoom_by(delta: float) -> void:
	if camera == null:
		return
	camera.size = clampf(camera.size + delta, min_size, max_size)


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


func _unhandled_input(event: InputEvent) -> void:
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
		pan_by(Vector2(-motion.relative.x, motion.relative.y) * drag_pan_scale)
