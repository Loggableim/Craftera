extends Control
## godot-presentation outcome stub. Not a kernel win or loss.
## Continue opens the main menu. Retry opens the bunker cutaway.
## Authority stays in the JavaScript host and kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"


func continue_to_menu() -> void:
	# Scene change only. Does not record a score or accept a crew.
	_change(MENU_SCENE)


func retry_bunker() -> void:
	# Scene change only. Does not rewind a host snapshot or tick the world.
	_change(BUNKER_SCENE)


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)
