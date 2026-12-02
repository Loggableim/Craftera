extends Control
## Deprecated AI-video intro hook. Live intro is `intro_story.gd` on `scenes/intro.tscn`.
## API stubs kept for older references. Does not tick the kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"


func play_intro() -> void:
	pass


func play_attack() -> void:
	pass


func return_to_menu() -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(MENU_SCENE)
