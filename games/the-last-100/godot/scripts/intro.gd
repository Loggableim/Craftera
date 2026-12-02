extends Control
## godot-presentation intro hook. Not a playable game.
## The cutaway stays off this scene. Skip stays disabled.
## Does not import the JavaScript kernel.

const INTRO_STREAM_PATH := "res://assets/cinematics/intro-bunker.ogv"
const ATTACK_STREAM_PATH := "res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv"
const ATTACK_STILL_PATH := "res://assets/cinematics/attack-approach.jpg"
const MENU_SCENE := "res://scenes/main_menu.tscn"

@onready var video: VideoStreamPlayer = $Video
@onready var attack_video: VideoStreamPlayer = $AttackVideo
@onready var skip_button: Button = $SkipButton


func _ready() -> void:
	if skip_button:
		skip_button.disabled = true
	# The stream property stays autoplay off. Opening this scene asks it to play.
	play_intro()


func return_to_menu() -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(MENU_SCENE)


func play_intro() -> void:
	# Optional playback. Does not enable Skip and does not change the main scene.
	if video and video.stream:
		video.play()


func play_attack() -> void:
	# Optional attack interstitial. Unbound: no host or TD rule calls this.
	if attack_video and attack_video.stream:
		attack_video.visible = true
		attack_video.play()
