extends Control
## godot-presentation attack interstitial + Raid Hold entry.
## Opens from the bunker flow chrome Attack button. Mood clip plus a
## presentation combat demo (raid_hold.tscn). Does not import the
## JavaScript kernel and does not run tower-defense rules as authority.

const ATTACK_STREAM_PATH := "res://assets/cinematics/ASSET_CINEMATIC_ATTACK.ogv"
const ATTACK_STILL_PATH := "res://assets/cinematics/attack-approach.jpg"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const RAID_HOLD_SCENE := "res://scenes/raid_hold.tscn"
const VICTORY_SCENE := "res://scenes/victory.tscn"
const GAME_OVER_SCENE := "res://scenes/game_over.tscn"

@onready var video: VideoStreamPlayer = $Video
@onready var still: TextureRect = $Still
@onready var skip_button: Button = $Bar/SkipButton
@onready var back_button: Button = $Bar/BackButton
@onready var raid_button: Button = $Bar/RaidHoldButton
@onready var caption_bar: Control = $CaptionBar
@onready var chapter: Label = $CaptionBar/VBox/Chapter
@onready var caption: Label = $CaptionBar/VBox/Caption


func _ready() -> void:
	_apply_safe_area_chrome()
	if skip_button:
		skip_button.disabled = false
		skip_button.focus_mode = Control.FOCUS_ALL
	if raid_button:
		raid_button.disabled = false
		raid_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		raid_button.text = "Hold the ridge"
		raid_button.tooltip_text = "Opens Raid Hold: five wave choices. Presentation scoring only — appliedToKernel false."
	if chapter:
		chapter.text = "RAID APPROACH"
	if caption:
		caption.text = "Raiders at the blast door. Hold the ridge for wave choices (turret / reinforce / hold fire), or Skip back. Presentation scoring — not kernel combat."
	play_attack()


func _apply_safe_area_chrome() -> void:
	var safe: Rect2 = DisplayServer.get_display_safe_area()
	var screen: Vector2 = Vector2(DisplayServer.screen_get_size())
	if screen.x <= 0.0 or screen.y <= 0.0:
		return
	var inset_left: float = maxf(safe.position.x, 16.0)
	var inset_right: float = maxf(screen.x - safe.end.x, 16.0)
	var inset_bottom: float = maxf(screen.y - safe.end.y, 8.0)
	var bar: Control = get_node_or_null("Bar") as Control
	if bar:
		bar.offset_left = inset_left
		bar.offset_right = -inset_right
		bar.offset_top = -60.0 - inset_bottom
		bar.offset_bottom = -inset_bottom
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -168.0 - inset_bottom
		caption_bar.offset_bottom = -72.0 - inset_bottom
	var vignette: Control = get_node_or_null("Vignette") as Control
	if vignette:
		vignette.offset_top = -220.0 - inset_bottom
		vignette.offset_bottom = 0.0


func return_to_bunker() -> void:
	_stop_video()
	_change(BUNKER_SCENE)


func skip_to_bunker() -> void:
	# Same destination as Back / finished. Does not resolve a raid.
	_stop_video()
	_change(BUNKER_SCENE)


func open_raid_hold() -> void:
	# Presentation combat demo. Scores offline; appliedToKernel false.
	_stop_video()
	_change(RAID_HOLD_SCENE)


func open_victory() -> void:
	# Presentation stub. Does not resolve a raid.
	_stop_video()
	_change(VICTORY_SCENE)


func open_game_over() -> void:
	# Presentation stub. Does not resolve a raid.
	_stop_video()
	_change(GAME_OVER_SCENE)


func _stop_video() -> void:
	if video and video.is_playing():
		video.stop()


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)


func play_attack() -> void:
	# Mood clip. Skip returns to the bunker; Hold the ridge opens Raid Hold.
	if still and still.texture == null and ResourceLoader.exists(ATTACK_STILL_PATH):
		still.texture = load(ATTACK_STILL_PATH)
	if video:
		if video.stream == null and ResourceLoader.exists(ATTACK_STREAM_PATH):
			video.stream = load(ATTACK_STREAM_PATH)
		if video.stream:
			video.play()
