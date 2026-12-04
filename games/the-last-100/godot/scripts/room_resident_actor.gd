extends Control
## Presentation-only actor for a person already assigned by the owning room.
## The parent controls placement and size; this script owns only its sprite motion.

var _sprite: TextureRect
var _routine: Tween
var _person: Dictionary = {}
var _slot: int = 0


func _ready() -> void:
	_ensure_sprite()
	_start_routine()


func bind_person(person: Dictionary, slot: int) -> void:
	_stop_routine()
	_person = person.duplicate(true)
	_slot = maxi(0, slot)
	_ensure_sprite()
	if str(_person.get("id", "")).strip_edges() == "":
		_person = {}
		_sprite.texture = null
		visible = false
		return
	visible = true
	_sprite.modulate = Last100BewohnerPortrait.modulate_for(_person)
	_sprite.texture = Last100BewohnerPortrait.texture_for(_person, "idle")
	if is_inside_tree():
		_start_routine()


func _ensure_sprite() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	if is_instance_valid(_sprite):
		return
	_sprite = TextureRect.new()
	_sprite.name = "Sprite"
	_sprite.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_sprite.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_sprite.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	add_child(_sprite)
	_sprite.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_sprite.resized.connect(_update_pivot)
	_update_pivot()


func _update_pivot() -> void:
	if is_instance_valid(_sprite):
		_sprite.pivot_offset = _sprite.size * 0.5


func _stop_routine() -> void:
	if _routine and _routine.is_valid():
		_routine.kill()
	_routine = null
	if is_instance_valid(_sprite):
		_sprite.rotation = 0.0
		_sprite.position = Vector2.ZERO
		_sprite.scale = Vector2.ONE


func _start_routine() -> void:
	_stop_routine()
	if _person.is_empty() or not is_inside_tree():
		return
	var idle := Last100BewohnerPortrait.texture_for(_person, "idle")
	var walk := Last100BewohnerPortrait.texture_for(_person, "walk")
	var work := Last100BewohnerPortrait.texture_for(_person, "work")
	_sprite.texture = idle
	# A small double-take, short walk and quiet pause; stagger the timing by slot.
	var delay := 0.7 + float(_slot % 6) * 0.3
	var direction := 1.0 if _slot % 2 == 0 else -1.0
	_routine = create_tween().set_loops()
	_routine.tween_interval(delay)
	_routine.tween_callback(func() -> void: _sprite.texture = work)
	_routine.tween_property(_sprite, "rotation", direction * 0.12, 0.22).set_trans(Tween.TRANS_SINE)
	_routine.tween_property(_sprite, "rotation", -direction * 0.08, 0.22).set_trans(Tween.TRANS_SINE)
	_routine.tween_property(_sprite, "rotation", 0.0, 0.22).set_trans(Tween.TRANS_SINE)
	_routine.tween_interval(0.35)
	_routine.tween_callback(func() -> void: _sprite.texture = walk)
	_routine.tween_property(_sprite, "position:x", direction * 7.0, 0.38).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_routine.tween_property(_sprite, "position:x", 0.0, 0.38).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	_routine.tween_callback(func() -> void: _sprite.texture = idle)
	_routine.tween_interval(0.8)
