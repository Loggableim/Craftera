extends CanvasLayer
## godot-presentation HUD host. Picks a compact or comfortable art shell
## from the live viewport. apply_snapshot(snapshot) copies a Dictionary
## onto that shell. Missing keys stay an em dash.
## Pause / 1x enable for the desktop sidecar or a local presentation clock.
## This does not embed the JavaScript kernel.

const COMPACT_SHELL := preload("res://ui/adaptive_hud_shell_compact.tscn")
const COMFORTABLE_SHELL := preload("res://ui/adaptive_hud_shell_comfortable.tscn")

signal pause_pressed
signal advance_pressed

@onready var slot: Control = $Root/ShellSlot
@onready var status_label: Label = $Root/Status

var _shell_kind := ""
var _snapshot: Dictionary = {}
var _has_snapshot := false
var _controls_live := false
var _paused := true
var _control_tick: Variant = null
var _control_source := "none"


func _ready() -> void:
	if status_label:
		status_label.text = "Presentation shell — kernel snapshot not connected"
		if OS.has_feature("android"):
			status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			status_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
			status_label.offset_top = -64
			status_label.offset_bottom = -12
			status_label.offset_right = -16
			status_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
			status_label.text = ""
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
	_wire_time_controls()


func apply_snapshot(snapshot: Dictionary) -> void:
	_snapshot = snapshot.duplicate(true)
	_has_snapshot = true
	_paint()


func get_snapshot() -> Dictionary:
	## Used by presentation_root merge so empty run-state merges do not wipe chips.
	if not _has_snapshot:
		return {}
	return _snapshot.duplicate(true)


## source: "sidecar" | "presentation" | "none"
func set_sidecar_controls(enabled: bool, paused: bool = true, tick: Variant = null, source: String = "sidecar") -> void:
	_controls_live = enabled
	_paused = paused
	_control_source = source if enabled else "none"
	if tick != null:
		_control_tick = tick
	elif not enabled:
		_control_tick = null
	_wire_time_controls()
	_paint()


func _mounted_shell() -> Node:
	if slot == null or slot.get_child_count() == 0:
		return null
	return slot.get_child(0)


func _is_phone_landscape() -> bool:
	var size: Vector2 = _viewport_size()
	return Last100ThemeTokens.layout_profile(size) == "phone_landscape" or OS.has_feature("mobile") or OS.has_feature("android")


func _paint() -> void:
	var shell := _mounted_shell()
	if shell == null:
		return
	if _has_snapshot:
		Last100HudBinder.apply_snapshot(shell, _snapshot)
		if status_label:
			var phone: bool = _is_phone_landscape()
			if OS.has_feature("android"):
				status_label.text = "Offline · Day %s" % str(Last100RunState.day)
			elif _controls_live and _control_source == "sidecar":
				if _control_tick != null:
					status_label.text = ("Sidecar · tick %s" % str(_control_tick)) if phone else "Bunker connected"
				else:
					status_label.text = "Sidecar HUD" if phone else "Desktop sidecar HUD — incomplete demo, not a finished bunker"
			elif _controls_live and _control_source == "presentation":
				if _control_tick != null:
					status_label.text = ("File · tick %s" % str(_control_tick)) if phone else ("Presentation clock — tick %s (file/embedded reload, not kernel)." % str(_control_tick))
				else:
					status_label.text = "File clock" if phone else "Presentation clock — Pause/1x local only, not a live kernel"
			else:
				status_label.text = "Snapshot applied" if phone else "Presentation shell — snapshot dictionary applied, not a live simulation"
	else:
		Last100HudBinder.keep_time_controls_disabled(shell)
	if _controls_live:
		Last100HudBinder.set_time_controls_enabled(shell, true, _control_source)
		_paint_pause_caption(shell)
		if OS.has_feature("android"):
			var speed := Last100HudBinder.find_time_button(shell, "SpeedButton")
			if speed:
				speed.text = "Next day"
				speed.tooltip_text = "Advance one day. The crew consumes supplies and equipment wears down."
	else:
		Last100HudBinder.keep_time_controls_disabled(shell)


func _paint_pause_caption(shell: Node) -> void:
	var pause := Last100HudBinder.find_time_button(shell, "PauseButton")
	if pause:
		pause.text = "Resume" if _paused else "Pause"


func _wire_time_controls() -> void:
	var shell := _mounted_shell()
	if shell == null:
		return
	var pause := Last100HudBinder.find_time_button(shell, "PauseButton")
	var speed := Last100HudBinder.find_time_button(shell, "SpeedButton")
	if pause:
		if not pause.pressed.is_connected(_on_pause_pressed):
			pause.pressed.connect(_on_pause_pressed)
	if speed:
		if not speed.pressed.is_connected(_on_advance_pressed):
			speed.pressed.connect(_on_advance_pressed)
		if OS.has_feature("android"):
			speed.icon = null
		elif _controls_live:
			speed.text = "1x"
	if pause and OS.has_feature("android"):
		pause.hide()


func _on_pause_pressed() -> void:
	if _controls_live:
		pause_pressed.emit()


func _on_advance_pressed() -> void:
	if _controls_live:
		advance_pressed.emit()
