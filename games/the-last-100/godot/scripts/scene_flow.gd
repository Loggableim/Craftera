extends CanvasLayer
## godot-presentation scene flow.
## go_next() and go_back() change packed scenes only.
## Authority stays in the JavaScript host and kernel.
## This does not create residents, spend creation points, or advance simulated time.
## Not a playable game.
##
## flow_screen: "main_menu", "crew_builder", or "bunker_cutaway".
## Order: main menu, crew builder, bunker cutaway, attack interstitial.

const SCENE_MAIN_MENU := "res://scenes/main_menu.tscn"
const SCENE_CREW_BUILDER := "res://scenes/crew_builder.tscn"
const SCENE_BUNKER_CUTAWAY := "res://scenes/bunker_cutaway.tscn"
const SCENE_INTRO := "res://scenes/intro.tscn"
const SCENE_ATTACK := "res://scenes/attack_interstitial.tscn"
const SCENE_VICTORY := "res://scenes/victory.tscn"
const SCENE_GAME_OVER := "res://scenes/game_over.tscn"

@export var flow_screen: String = ""


func _ready() -> void:
	# Prefer immersive fullscreen on handheld exports (export preset also sets immersive_mode).
	var win := get_window()
	if win:
		win.mode = Window.MODE_FULLSCREEN


func go_next() -> void:
	var next_scene := ""
	if flow_screen == "main_menu":
		next_scene = SCENE_CREW_BUILDER
	elif flow_screen == "crew_builder":
		next_scene = SCENE_BUNKER_CUTAWAY
	elif flow_screen == "bunker_cutaway":
		next_scene = SCENE_ATTACK
	if next_scene == "":
		return
	_change(next_scene)


func open_intro() -> void:
	# Opens the hand-animated intro (The Sealing). Does not tick the world.
	_change(SCENE_INTRO)


func open_victory() -> void:
	# Presentation stub. Does not record a kernel win.
	_change(SCENE_VICTORY)


func open_game_over() -> void:
	# Presentation stub. Does not record a kernel loss.
	_change(SCENE_GAME_OVER)


func go_back() -> void:
	var next_scene := ""
	if flow_screen == "crew_builder":
		next_scene = SCENE_MAIN_MENU
	elif flow_screen == "bunker_cutaway":
		next_scene = SCENE_CREW_BUILDER
	if next_scene == "":
		return
	_change(next_scene)


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)
