extends Control
## godot-presentation intro hook. Not a playable game.
## The cutaway stays off this scene. Skip stays disabled.
## Does not import the JavaScript kernel.

const INTRO_STREAM_PATH := "res://assets/cinematics/intro-bunker.mp4"
const ATTACK_STREAM_PATH := "res://assets/cinematics/ASSET_CINEMATIC_ATTACK.mp4"
const ATTACK_STILL_PATH := "res://assets/cinematics/attack-approach.jpg"

@onready var video: VideoStreamPlayer = $Video
@onready var attack_video: VideoStreamPlayer = $AttackVideo
@onready var skip_button: Button = $SkipButton


func _ready() -> void:
	if skip_button:
		skip_button.disabled = true


func play_intro() -> void:
	# Optional playback. Does not enable Skip and does not change the main scene.
	if video and video.stream:
		video.play()


func play_attack() -> void:
	# Optional attack interstitial. Unbound: no host or TD rule calls this.
	if attack_video and attack_video.stream:
		attack_video.visible = true
		attack_video.play()
