extends CanvasLayer
## godot-presentation HUD host. Picks a compact or comfortable art shell
## from the live viewport. Does not tick the world or bind a snapshot.
## Resource text stays an em dash. Pause and 1x stay disabled.

const COMPACT_SHELL := preload("res://ui/adaptive_hud_shell_compact.tscn")
const COMFORTABLE_SHELL := preload("res://ui/adaptive_hud_shell_comfortable.tscn")

@onready var slot: Control = $Root/ShellSlot
@onready var status_label: Label = $Root/Status

var _shell_kind := ""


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
