extends Control
## godot-presentation attack interstitial. Not playable combat.
## Opens from the bunker flow chrome Attack button. Does not import
## the JavaScript kernel and does not run tower-defense rules.

const ATTACK_STREAM_PATH := "res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv"
const ATTACK_STILL_PATH := "res://assets/cinematics/attack-approach.jpg"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const VICTORY_SCENE := "res://scenes/victory.tscn"
const GAME_OVER_SCENE := "res://scenes/game_over.tscn"

@onready var video: VideoStreamPlayer = $Video
@onready var skip_button: Button = $Bar/SkipButton


func _ready() -> void:
	if skip_button:
		skip_button.disabled = true
	play_attack()


func return_to_bunker() -> void:
	_change(BUNKER_SCENE)


func open_victory() -> void:
	# Presentation stub. Does not resolve a raid.
	_change(VICTORY_SCENE)


func open_game_over() -> void:
	# Presentation stub. Does not resolve a raid.
	_change(GAME_OVER_SCENE)


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)


func play_attack() -> void:
	# Mood clip only. Does not enable Skip and does not apply raid rules.
	if video and video.stream:
		video.play()
