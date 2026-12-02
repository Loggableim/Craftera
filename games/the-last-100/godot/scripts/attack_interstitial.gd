extends Control
## godot-presentation attack interstitial. Not playable combat.
## Opens from the bunker flow chrome Attack button. Does not import
## the JavaScript kernel and does not run tower-defense rules.

const ATTACK_STREAM_PATH := "res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv"
const ATTACK_STILL_PATH := "res://assets/cinematics/attack-approach.jpg"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"

@onready var video: VideoStreamPlayer = $Video
@onready var skip_button: Button = $SkipButton


func _ready() -> void:
	if skip_button:
		skip_button.disabled = true
	play_attack()


func return_to_bunker() -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(BUNKER_SCENE)


func play_attack() -> void:
	# Mood clip only. Does not enable Skip and does not apply raid rules.
	if video and video.stream:
		video.play()
