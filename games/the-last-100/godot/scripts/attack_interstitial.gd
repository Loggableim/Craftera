extends Control
## godot-presentation attack interstitial + Raid Hold entry.
## Opens from the bunker flow chrome Attack button. Solid-panel mood beat
## (AI Theora / attack still unhooked for CC0 ship). Presentation combat demo
## (raid_hold.tscn). Does not import the JavaScript kernel and does not run
## tower-defense rules as authority.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const RAID_HOLD_SCENE := "res://scenes/raid_hold.tscn"
const VICTORY_SCENE := "res://scenes/victory.tscn"
const GAME_OVER_SCENE := "res://scenes/game_over.tscn"

@onready var video: VideoStreamPlayer = $Video
@onready var still: ColorRect = $Still
@onready var skip_button: Button = $Bar/SkipButton
@onready var back_button: Button = $Bar/BackButton
@onready var raid_button: Button = $Bar/RaidHoldButton
@onready var caption_bar: Control = $CaptionBar
@onready var chapter: Label = $CaptionBar/VBox/Chapter
@onready var caption: Label = $CaptionBar/VBox/Caption

var flash_rect: ColorRect
var _leaving: bool = false


func _ready() -> void:
	_apply_safe_area_chrome()
	flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	if skip_button:
		skip_button.disabled = false
		skip_button.focus_mode = Control.FOCUS_ALL
		skip_button.text = "Skip — abandon"
		skip_button.tooltip_text = (
			"Abandon the ridge. Hurts morale, raises attraction, scars the bunker. Not a free exit."
		)
	if raid_button:
		raid_button.disabled = false
		raid_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		raid_button.text = "Hold the ridge"
		raid_button.tooltip_text = (
			"Opens Raid Hold: five wave choices. Finish scars the cutaway and swings morale."
		)
	if back_button:
		back_button.tooltip_text = "Returns to the bunker without resolving the raid (no Skip penalty)."
	if chapter:
		chapter.text = "RAID APPROACH"
	if caption:
		caption.text = (
			"Raiders at the blast door. Hold the ridge to fight — Skip abandons and hurts "
			+ "morale / attraction / bunker scar. Presentation stakes — not kernel combat."
		)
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
		bar.offset_top = -68.0 - inset_bottom
		bar.offset_bottom = -inset_bottom
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -180.0 - inset_bottom
		caption_bar.offset_bottom = -80.0 - inset_bottom
	var vignette: Control = get_node_or_null("Vignette") as Control
	if vignette:
		vignette.offset_top = -240.0 - inset_bottom
		vignette.offset_bottom = 0.0


func return_to_bunker() -> void:
	## Soft cancel — no Skip penalty (player opened Attack by mistake).
	if _leaving:
		return
	_leaving = true
	_stop_video()
	_change(BUNKER_SCENE)


func skip_to_bunker() -> void:
	## Abandon defense: attraction / morale / scar + damage FX, then bunker.
	if _leaving:
		return
	_leaving = true
	_stop_video()
	var result: Dictionary = Last100RunState.apply_attack_skip()
	if caption:
		caption.text = str(result.get("toast", "SKIPPED RAID — bunker scarred."))
		caption.add_theme_color_override("font_color", Last100ThemeTokens.FEEDBACK_BAD)
	if chapter:
		chapter.text = "RAID ABANDONED"
		chapter.add_theme_color_override("font_color", Last100ThemeTokens.FEEDBACK_BAD)
	if still:
		still.color = Color(0.22, 0.06, 0.05, 1)
	Last100PresentationJuice.play_feedback_flash(self, flash_rect, "bad")
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "combat.hit", -2.0)
	## Brief hit beat so the player feels Skip before the cutaway loads scars.
	await get_tree().create_timer(0.45).timeout
	_change(BUNKER_SCENE)


func open_raid_hold() -> void:
	# Presentation combat demo. Scores offline; desktop may post kernel grants.
	if _leaving:
		return
	_leaving = true
	_stop_video()
	_change(RAID_HOLD_SCENE)


func open_victory() -> void:
	# Presentation stub. Does not resolve a raid.
	if _leaving:
		return
	_leaving = true
	_stop_video()
	_change(VICTORY_SCENE)


func open_game_over() -> void:
	# Presentation stub. Does not resolve a raid.
	if _leaving:
		return
	_leaving = true
	_stop_video()
	_change(GAME_OVER_SCENE)


func _stop_video() -> void:
	if video and video.is_playing():
		video.stop()


func _change(next_scene: String) -> void:
	Last100PresentationJuice.change_scene(next_scene)


func play_attack() -> void:
	# CC0 ship: no Theora / AI still. Solid panel only; Skip / Hold the ridge stay live.
	if video:
		video.stream = null
		video.stop()
		video.visible = false
	if still:
		still.visible = true
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "attack.stinger")
	if audio and audio.has_method("set_fire_alarm"):
		audio.call("set_fire_alarm", false)
