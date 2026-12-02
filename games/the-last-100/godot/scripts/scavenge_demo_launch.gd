extends CanvasLayer
## godot-presentation Scavenge entry from the bunker cutaway.
## Opens the offline demo scene. Does not call the kernel.

const SCENE_SCAVENGE := "res://scenes/scavenge_sweep.tscn"
const BUTTON_LABEL := "Scavenge"

@onready var scavenge_button: Button = $ScavengeButton


func _ready() -> void:
	if scavenge_button:
		# Avoid Godot auto-translate turning the caption into "_Scavenge".
		scavenge_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		scavenge_button.text = BUTTON_LABEL
		if not scavenge_button.pressed.is_connected(_on_scavenge_pressed):
			scavenge_button.pressed.connect(_on_scavenge_pressed)


func _on_scavenge_pressed() -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(SCENE_SCAVENGE)
