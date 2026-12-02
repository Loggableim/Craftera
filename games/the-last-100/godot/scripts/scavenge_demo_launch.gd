extends CanvasLayer
## godot-presentation mini-game entry from the bunker cutaway.
## Opens offline demo scenes. Does not call the kernel.

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const SCENE_PIPE := "res://scenes/pipe_patch.tscn"
const SCENE_POWER := "res://scenes/power_balance.tscn"
const BUTTON_LABEL := "Scavenge"
const PIPE_LABEL := "Pipe Patch"
const POWER_LABEL := "Power Balance"

@onready var scavenge_button: Button = $ScavengeButton
@onready var pipe_button: Button = $PipePatchButton
@onready var power_button: Button = $PowerBalanceButton


func _ready() -> void:
	_wire_button(scavenge_button, BUTTON_LABEL, _on_scavenge_pressed)
	_wire_button(pipe_button, PIPE_LABEL, _on_pipe_pressed)
	_wire_button(power_button, POWER_LABEL, _on_power_pressed)


func _wire_button(button: Button, label: String, handler: Callable) -> void:
	if button == null:
		return
	# Avoid Godot auto-translate turning captions into "_Scavenge" / "_Pipe Patch".
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.text = label
	if not button.pressed.is_connected(handler):
		button.pressed.connect(handler)


func _on_scavenge_pressed() -> void:
	_open(SCENE_SCAVENGE)


func _on_pipe_pressed() -> void:
	_open(SCENE_PIPE)


func _on_power_pressed() -> void:
	_open(SCENE_POWER)


func _open(scene_path: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(scene_path)
