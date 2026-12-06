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
const ATTACK_ART := "res://assets/ui/generated/encounters/airlock_threat.webp"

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
var _android_offline: bool = OS.has_feature("android")
var _attack_backdrop: TextureRect


func _ready() -> void:
	_apply_safe_area_chrome()
	_setup_attack_art()
	_style_attack_actions()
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
	if not _android_offline:
		skip_button.disabled = true
		skip_button.tooltip_text = "Desktop defense must be resolved by the host."
		$Bar/VictoryButton.hide()
		$Bar/GameOverButton.hide()
		caption.text = "Hold the ridge to start the host defense. A connection is required."
	if _android_offline:
		$Bar/VictoryButton.hide()
		$Bar/GameOverButton.hide()
		skip_button.text = "Abandon defense"
		_show_android_abandon_costs()
	play_attack()


func _show_android_abandon_costs() -> void:
	Last100RunState.ensure_loaded()
	var morale_loss := minf(Last100RunState.morale, Last100RunState.SKIP_MORALE_HIT)
	var parts_loss := mini(Last100RunState.material_amount("spare-parts"), 2)
	var damage := maxi(Last100RunState.bunker_scar_level, Last100RunState.SKIP_SCAR_LEVEL)
	caption.text = "Abandon: Morale −%s · Attraction +%.2f · Damage level %d/%d · Spare parts −%d. Back costs nothing." % [
		str(snappedf(morale_loss, 0.01)), Last100RunState.SKIP_ATTRACTION_BUMP,
		damage, Last100RunState.SCAR_MAX, parts_loss]


func _style_attack_actions() -> void:
	var touch_height := _android_touch_height()
	for button in [back_button, raid_button, skip_button]:
		button.custom_minimum_size.y = touch_height
		var normal := StyleBoxFlat.new()
		normal.bg_color = Color("2b3030") if button != raid_button else Color("69502a")
		normal.border_color = Color("927f62") if button != raid_button else Color("f0c77c")
		normal.set_border_width_all(2)
		normal.set_corner_radius_all(4)
		normal.content_margin_left = 12
		normal.content_margin_right = 12
		button.add_theme_stylebox_override("normal", normal)
		button.add_theme_color_override("font_color", Color("fff2dc"))


func _encounter_texture(path: String) -> Texture2D:
	if not ResourceLoader.exists(path):
		return null
	return load(path) as Texture2D


func _setup_attack_art() -> void:
	_attack_backdrop = TextureRect.new()
	_attack_backdrop.name = "AttackBackdrop"
	_attack_backdrop.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_attack_backdrop.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_attack_backdrop.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	add_child(_attack_backdrop)
	move_child(_attack_backdrop, 1)
	_attack_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_set_attack_art(_encounter_texture(ATTACK_ART))


func _set_attack_art(texture: Texture2D) -> void:
	_attack_backdrop.texture = texture
	_attack_backdrop.visible = texture != null
	$AlertDisplay.visible = texture == null


func _android_touch_height() -> float:
	if not _android_offline:
		return 72.0
	var logical := get_viewport().get_visible_rect().size
	var physical := Vector2(get_window().size)
	var scale := minf(physical.x / maxf(logical.x, 1.0), physical.y / maxf(logical.y, 1.0))
	return maxf(72.0, 48.0 / maxf(scale, 0.01))


func _apply_safe_area_chrome() -> void:
	var safe: Rect2 = DisplayServer.get_display_safe_area()
	var screen: Vector2 = Vector2(DisplayServer.screen_get_size())
	var inset_left := 16.0
	var inset_right := 16.0
	var inset_bottom := 8.0
	if screen.x > 0.0 and screen.y > 0.0:
		inset_left = maxf(safe.position.x, 16.0)
		inset_right = maxf(screen.x - safe.end.x, 16.0)
		inset_bottom = maxf(screen.y - safe.end.y, 8.0)
	var bar_height := maxf(80.0, _android_touch_height() + 8.0)
	var bar: Control = get_node_or_null("Bar") as Control
	if bar:
		bar.offset_left = inset_left
		bar.offset_right = -inset_right
		bar.offset_top = -bar_height - inset_bottom
		bar.offset_bottom = -inset_bottom
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -bar_height - 100.0 - inset_bottom
		caption_bar.offset_bottom = -bar_height - inset_bottom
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
	if not _android_offline:
		return
	## Abandon defense: attraction / morale / scar + damage FX, then bunker.
	if _leaving:
		return
	_leaving = true
	var result: Dictionary = Last100RunState.apply_attack_skip()
	if not bool(result.get("ok", false)):
		_leaving = false
		if chapter:
			chapter.text = "COULD NOT SAVE"
			chapter.add_theme_color_override("font_color", Last100ThemeTokens.FEEDBACK_BAD)
		if caption:
			caption.text = "Could not save the abandoned defense. No penalty was applied. Retry saving or return to the bunker."
			caption.add_theme_color_override("font_color", Last100ThemeTokens.FEEDBACK_BAD)
		if skip_button:
			skip_button.text = "Retry saving"
			skip_button.tooltip_text = "Retry saving the abandoned defense."
		return
	_stop_video()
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
