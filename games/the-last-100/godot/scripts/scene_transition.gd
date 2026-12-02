extends CanvasLayer
## Soft scene fade for menu ↔ crew ↔ bunker flow (presentation only).
## Uses Cashew Universal Transition Shader Simple Fade recipe.
## Autoload: Last100Transition. Does not touch layout or tap targets when idle.

const SHADER_PATH := "res://assets/shaders/cashew-universal-transition/transition.gdshader"
const FADE_SEC := 0.28
const COVER_COLOR := Color(0.14, 0.15, 0.16, 1.0)

var _veil: ColorRect
var _material: ShaderMaterial
var _busy: bool = false
var _tween: Tween


func _ready() -> void:
	layer = 100
	process_mode = Node.PROCESS_MODE_ALWAYS
	_veil = ColorRect.new()
	_veil.name = "Veil"
	_veil.color = COVER_COLOR
	_veil.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_veil.mouse_force_pass_scroll_events = true
	add_child(_veil)
	_material = ShaderMaterial.new()
	var shader := load(SHADER_PATH) as Shader
	if shader:
		_material.shader = shader
		# Simple Fade recipe (Cashew README): Basic + grid_size (0,0) + feather > 0.
		_material.set_shader_parameter("transition_type", 0)
		_material.set_shader_parameter("grid_size", Vector2(0.0, 0.0))
		_material.set_shader_parameter("basic_feather", 1.25)
		_material.set_shader_parameter("invert", false)
		_material.set_shader_parameter("use_sprite_alpha", true)
		_material.set_shader_parameter("progress", 0.0)
		_veil.material = _material
	else:
		_veil.modulate.a = 0.0
	_veil.visible = false


## Cover → change_scene_to_file → reveal. Blocks taps only while busy.
func change_to(next_scene: String) -> void:
	if next_scene == "":
		return
	var tree := get_tree()
	if tree == null:
		return
	if _busy:
		tree.change_scene_to_file(next_scene)
		return
	_busy = true
	_veil.visible = true
	_veil.mouse_filter = Control.MOUSE_FILTER_STOP
	await _animate_progress(0.0, 1.0)
	if get_tree() == null:
		_busy = false
		return
	get_tree().change_scene_to_file(next_scene)
	# Let the new scene mount before revealing.
	await get_tree().process_frame
	await get_tree().process_frame
	await _animate_progress(1.0, 0.0)
	_veil.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_veil.visible = false
	_busy = false


func _animate_progress(from_v: float, to_v: float) -> void:
	if _material == null or _material.shader == null:
		# Fallback solid modulate fade if shader missing.
		_veil.modulate.a = from_v
		if _tween and _tween.is_valid():
			_tween.kill()
		_tween = create_tween()
		_tween.tween_property(_veil, "modulate:a", to_v, FADE_SEC).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
		await _tween.finished
		return
	_material.set_shader_parameter("progress", from_v)
	if _tween and _tween.is_valid():
		_tween.kill()
	_tween = create_tween()
	_tween.tween_method(_set_progress, from_v, to_v, FADE_SEC).set_trans(Tween.TRANS_QUAD).set_ease(Tween.EASE_IN_OUT)
	await _tween.finished


func _set_progress(value: float) -> void:
	if _material:
		_material.set_shader_parameter("progress", value)
