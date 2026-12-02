extends CanvasLayer
## godot-presentation HUD host. Picks a compact or comfortable art shell
## from the live viewport. apply_snapshot(snapshot) copies a Dictionary
## onto that shell. Missing keys stay an em dash. Pause and 1x stay disabled.
## This is not a playable game and does not read the JavaScript kernel.

const COMPACT_SHELL := preload("res://ui/adaptive_hud_shell_compact.tscn")
const COMFORTABLE_SHELL := preload("res://ui/adaptive_hud_shell_comfortable.tscn")

@onready var slot: Control = $Root/ShellSlot
@onready var status_label: Label = $Root/Status

var _shell_kind := ""
var _snapshot: Dictionary = {}
var _has_snapshot := false


func _ready() -> void:
	if status_label:
		status_label.text = "Presentation shell — kernel snapshot not connected"
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_apply_profile):
		viewport.size_changed.connect(_apply_profile)
	_apply_profile()


func _apply_profile() -> void:
	if slot == null:
		return
	var profile := Last100ThemeTokens.layout_profile(_viewport_size())
	var kind := "comfortable" if profile == "tablet" or profile == "desktop" else "compact"
	if kind == _shell_kind:
		return
	_shell_kind = kind
	if kind == "comfortable":
		_mount(COMFORTABLE_SHELL)
	else:
		_mount(COMPACT_SHELL)


func _viewport_size() -> Vector2:
	var viewport := get_viewport()
	if viewport == null:
		return Vector2.ZERO
	return viewport.get_visible_rect().size


func _mount(scene: PackedScene) -> void:
	var previous := slot.get_children()
	for child in previous:
		slot.remove_child(child)
		child.queue_free()
	var shell := scene.instantiate()
	slot.add_child(shell)
	var control := shell as Control
	if control:
		control.set_anchors_preset(Control.PRESET_FULL_RECT)
		control.offset_left = 0.0
		control.offset_top = 0.0
		control.offset_right = 0.0
		control.offset_bottom = 0.0
	_paint()


func apply_snapshot(snapshot: Dictionary) -> void:
	_snapshot = snapshot.duplicate(true)
	_has_snapshot = true
	_paint()


func _mounted_shell() -> Node:
	if slot == null or slot.get_child_count() == 0:
		return null
	return slot.get_child(0)


func _paint() -> void:
	var shell := _mounted_shell()
	if shell == null:
		return
	if _has_snapshot:
		Last100HudBinder.apply_snapshot(shell, _snapshot)
		if status_label:
			status_label.text = "Presentation shell — snapshot dictionary applied, not a live simulation"
	else:
		Last100HudBinder.keep_time_controls_disabled(shell)
