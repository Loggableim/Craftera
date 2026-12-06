extends Control
## The Sealing intro — reviewable cinematic path + hand-animated fallback.
## If `intro-sealing.ogv` exists and USE_REVIEW_VIDEO is true, plays AI video (Skip always on).
## Otherwise: solid-color beat panels + Tween (AI intro stills unhooked for CC0 ship).
## Does not tick the kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"
const CREW_SCENE := "res://scenes/crew_builder.tscn"
const BRIEFING := [
	["ASHFALL", "The Grid Wars ended under a sky full of ash. The Last Compact sends you below ground with a small crew and enough supplies to get started."],
	["THE SEAL", "The shelter was built for one hundred. The generator, pumps and vents keep it habitable. Every new resident needs food, water and clean air."],
	["YOUR FIRST DAYS", "Choose a leader and assemble a crew. Bring back supplies, open another bay and prepare to defend the bunker as it grows."],
]
const BRIEFING_ART := [
	["ashfall_background.png", "ashfall_foreground.png"],
	["seal_background.png", "seal_foreground.png"],
	["first_days_background.png", "first_days_foreground.png"],
]
const BRIEFING_ART_DIR := "res://assets/ui/generated/briefing/"
const VOICE_CUES_PATH := "res://assets/audio/voice/cues.json"
const BRIEFING_CUES := ["briefing_ashfall", "briefing_seal", "briefing_first_days"]
const BRIEFING_TITLES_DE := ["ASCHEREGEN", "DIE VERSIEGELUNG", "DIE ERSTEN TAGE"]
# Normalized stage rectangles: two standing people and a lower supply case.
const BRIEFING_FOREGROUND_RECTS := [
	Rect2(0.18, 0.05, 0.28, 0.90),
	Rect2(0.43, 0.05, 0.28, 0.90),
	Rect2(0.49, 0.30, 0.34, 0.62),
]
## Flip to true after you approve `assets/cinematics/intro-sealing-review.mp4` / `.ogv`.
## Default stays solid panels; do not enable without reviewing INTRO_REVIEW.md + CC0 clearance.
const USE_REVIEW_VIDEO := false
const REVIEW_VIDEO_PATH := "res://assets/cinematics/intro-sealing.ogv"

@onready var caption: Label = $CaptionBar/VBox/Caption
@onready var chapter: Label = $CaptionBar/VBox/Chapter
@onready var ash: CPUParticles2D = $Stage/Ash
@onready var skyline: Control = $Stage/Skyline
@onready var skyline_art: ColorRect = $Stage/Skyline/Art
@onready var hatch: Control = $Stage/Hatch
@onready var shaft: Control = $Stage/Shaft
@onready var seal_plate: Label = $Stage/SealPlate
@onready var title_card: Label = $Stage/TitleCard
@onready var runners: Control = $Stage/Runners
@onready var runners_art: ColorRect = $Stage/Runners/Art
@onready var skip_button: Button = $SkipButton
@onready var continue_button: Button = $ContinueButton
@onready var review_video: VideoStreamPlayer = $ReviewVideo

var _playing: bool = false
var _leg_loop: Tween
var _mode: String = "plates"
var _briefing_page: int = 0
var _briefing_motion: Tween
var _briefing_background: TextureRect
var _briefing_foreground: TextureRect
var _briefing_fallback: Control
var _fallback_crew: Array[Texture2D] = []
var _briefing_back: Button
var _language_button: Button
var _voice_cues: Dictionary = {}
var _briefing_desktop := false
var _briefing_return_menu := false
var _briefing_horizontal_scale := 1.0


func _ready() -> void:
	_apply_safe_area_chrome()
	# The old timed desktop plates could not follow the selected narration.
	# Keep their original main-menu destination with the same manual pages.
	var menu_context := bool(get_tree().root.get_meta("last100_story_return_menu", false))
	get_tree().root.remove_meta("last100_story_return_menu")
	_start_briefing(not OS.has_feature("android"), menu_context)


func _start_briefing(desktop: bool = false, return_to_menu: bool = false) -> void:
	_briefing_desktop = desktop
	_briefing_return_menu = desktop or return_to_menu
	_mode = "briefing"
	_reset_stage()
	# Keep the film above the independent, shaded caption and controls.
	($Stage as Control).offset_bottom = ($CaptionBar as Control).offset_top - 8.0
	if skip_button.pressed.is_connected(_on_skip):
		skip_button.pressed.disconnect(_on_skip)
	if continue_button.pressed.is_connected(_on_skip):
		continue_button.pressed.disconnect(_on_skip)
	_setup_briefing_art()
	_setup_briefing_back()
	_setup_language_button()
	_load_voice_cues()
	_layout_briefing_for_window()
	if not get_viewport().size_changed.is_connected(_layout_briefing_for_window):
		get_viewport().size_changed.connect(_layout_briefing_for_window)
	skip_button.text = "Skip to crew"
	skip_button.tooltip_text = "Open the main menu." if _briefing_return_menu else "Go straight to the crew builder."
	if not skip_button.pressed.is_connected(_open_crew):
		skip_button.pressed.connect(_open_crew)
	continue_button.visible = true
	continue_button.disabled = false
	continue_button.tooltip_text = "Read the next page of the briefing."
	if not continue_button.pressed.is_connected(_advance_briefing):
		continue_button.pressed.connect(_advance_briefing)
	_show_briefing_page()


func _show_briefing_page() -> void:
	var page: Array = BRIEFING[_briefing_page]
	var language := _voice_language()
	var title := str(BRIEFING_TITLES_DE[_briefing_page]) if language == "de" else str(page[0])
	_beat(title, _briefing_caption(language, BRIEFING_CUES[_briefing_page], str(page[1])))
	_show_briefing_art()
	_briefing_back.disabled = _briefing_page == 0
	_briefing_back.text = "Zurück" if language == "de" else "Back"
	if _briefing_return_menu:
		skip_button.text = "Zum Menü" if language == "de" else "Skip to menu"
	else:
		skip_button.text = "Zur Crew" if language == "de" else "Skip to crew"
	_language_button.text = "DE → EN" if language == "de" else "EN → DE"
	if _briefing_page == BRIEFING.size() - 1:
		if _briefing_return_menu:
			continue_button.text = "Zum Menü" if language == "de" else "Continue to menu"
			continue_button.tooltip_text = "Open the main menu."
		else:
			continue_button.text = "Crew wählen" if language == "de" else "Choose crew"
			continue_button.tooltip_text = "Open the crew builder."
	else:
		continue_button.text = "Weiter" if language == "de" else "Continue"
		continue_button.tooltip_text = "Read the next page of the briefing."
	_layout_briefing_navigation()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio:
		if _has_voice_caption(language, BRIEFING_CUES[_briefing_page]) and audio.has_method("play_voice"):
			audio.call("play_voice", BRIEFING_CUES[_briefing_page])
		elif audio.has_method("stop_voice"):
			audio.call("stop_voice")


func _voice_language() -> String:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("voice_language"):
		return str(audio.call("voice_language"))
	return "de" if OS.get_locale_language().to_lower() == "de" else "en"


func _load_voice_cues() -> void:
	_voice_cues = {}
	if not FileAccess.file_exists(VOICE_CUES_PATH):
		return
	var file := FileAccess.open(VOICE_CUES_PATH, FileAccess.READ)
	if file == null:
		return
	var data: Variant = JSON.parse_string(file.get_as_text())
	if data is Dictionary:
		_voice_cues = data


func _briefing_caption(language: String, cue: String, fallback: String) -> String:
	for locale in [language, "en"]:
		var group: Variant = _voice_cues.get(locale, {})
		if group is Dictionary:
			var value: Variant = group.get(cue, "")
			if value is String and not value.strip_edges().is_empty():
				return value
	return fallback


func _has_voice_caption(language: String, cue: String) -> bool:
	var group: Variant = _voice_cues.get(language, {})
	if not group is Dictionary:
		return false
	var value: Variant = group.get(cue, "")
	return value is String and not value.strip_edges().is_empty()


func _setup_language_button() -> void:
	if _language_button != null:
		return
	_language_button = Button.new()
	_language_button.name = "LanguageButton"
	_language_button.text = "DE / EN"
	_language_button.tooltip_text = "Deutsch / English"
	_language_button.z_index = 21
	add_child(_language_button)
	_language_button.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	_language_button.pressed.connect(_toggle_voice_language)


func _toggle_voice_language() -> void:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("set_voice_language"):
		audio.call("set_voice_language", "en" if _voice_language() == "de" else "de")
	_show_briefing_page()


func _setup_briefing_art() -> void:
	if _briefing_background != null:
		return
	var stage := $Stage as Control
	_briefing_fallback = Control.new()
	_briefing_fallback.name = "BriefingFallback"
	_briefing_fallback.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_briefing_fallback.z_index = 1
	stage.add_child(_briefing_fallback)
	_briefing_fallback.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_briefing_fallback.draw.connect(_draw_briefing_fallback)
	_briefing_fallback.resized.connect(_briefing_fallback.queue_redraw)
	# Kenney CC0 characters; see assets/characters/kenney/SOURCE.md.
	for path in ["res://assets/characters/kenney/platformer/adventurer_idle.png", "res://assets/characters/kenney/toon/male_idle.png"]:
		var texture: Texture2D = load(path) as Texture2D if ResourceLoader.exists(path, "Texture2D") else null
		_fallback_crew.append(texture)
	_briefing_background = TextureRect.new()
	_briefing_background.name = "BriefingBackground"
	_briefing_foreground = TextureRect.new()
	_briefing_foreground.name = "BriefingForeground"
	for layer in [_briefing_background, _briefing_foreground]:
		stage.add_child(layer)
		layer.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
		layer.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		layer.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		layer.z_index = 2
	_briefing_foreground.z_index = 3
	_briefing_foreground.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED


func _briefing_texture(path: String) -> Texture2D:
	if not ResourceLoader.exists(path):
		return null
	return load(path) as Texture2D


func _show_briefing_art() -> void:
	if _briefing_motion and _briefing_motion.is_valid():
		_briefing_motion.kill()
	var paths: Array = BRIEFING_ART[_briefing_page]
	var foreground_rect: Rect2 = BRIEFING_FOREGROUND_RECTS[_briefing_page]
	_briefing_foreground.anchor_left = foreground_rect.position.x
	_briefing_foreground.anchor_top = foreground_rect.position.y
	_briefing_foreground.anchor_right = foreground_rect.end.x
	_briefing_foreground.anchor_bottom = foreground_rect.end.y
	for i in 2:
		var layer: TextureRect = [_briefing_background, _briefing_foreground][i]
		var path := BRIEFING_ART_DIR + str(paths[i])
		layer.set_meta("briefing_path", path)
		layer.texture = _briefing_texture(path)
		layer.visible = layer.texture != null
		layer.offset_left = -24.0 if i == 0 else 0.0
		layer.offset_right = 24.0 if i == 0 else 0.0
		layer.offset_top = -16.0 if i == 0 else 0.0
		layer.offset_bottom = 16.0 if i == 0 else 0.0
	_briefing_fallback.visible = _briefing_background.texture == null
	_briefing_fallback.set_meta("briefing_page", _briefing_page)
	_briefing_fallback.queue_redraw()
	_briefing_motion = create_tween().set_loops()
	var first := true
	for layer in [_briefing_background, _briefing_foreground]:
		var shift := 3.0 if layer == _briefing_background else 6.0
		var left := -24.0 if layer == _briefing_background else 0.0
		var right := 24.0 if layer == _briefing_background else 0.0
		if not first:
			_briefing_motion.parallel()
		_briefing_motion.tween_property(layer, "offset_left", left + shift, 8.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		_briefing_motion.parallel().tween_property(layer, "offset_right", right + shift, 8.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		first = false
	first = true
	for layer in [_briefing_background, _briefing_foreground]:
		var left := -24.0 if layer == _briefing_background else 0.0
		var right := 24.0 if layer == _briefing_background else 0.0
		if not first:
			_briefing_motion.parallel()
		_briefing_motion.tween_property(layer, "offset_left", left, 8.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		_briefing_motion.parallel().tween_property(layer, "offset_right", right, 8.0).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		first = false


# Text-free stage, uniformly scaled so figures and the hatch retain their proportions.
func _draw_briefing_fallback() -> void:
	var c := _briefing_fallback
	if c == null or c.size.x <= 0.0 or c.size.y <= 0.0:
		return
	c.draw_rect(Rect2(Vector2.ZERO, c.size), Color("1c292c"))
	var scale := minf(c.size.x / 1000.0, c.size.y / 400.0)
	var origin := (c.size - Vector2(1000, 400) * scale) * 0.5
	c.draw_set_transform(origin, 0.0, Vector2(scale, scale))
	var ink := Color("17272b")
	var steel := Color("637678")
	var amber_ink := Color("e4b976")
	if _briefing_page == 0:
		# Ashfall: dusk, broken skyline and two people crossing the ash.
		c.draw_rect(Rect2(0, 0, 1000, 400), Color("394343"))
		c.draw_circle(Vector2(710, 105), 57, Color("c48b60"))
		for i in range(13):
			var h := float([110, 150, 85, 180, 125, 165, 90, 145, 105, 175, 120, 155, 95][i])
			var x := float(i * 83 - 30)
			c.draw_rect(Rect2(x, 310 - h, 72, h), ink)
			c.draw_rect(Rect2(x + 13, 332 - h, 7, 18), Color("8e7a5b"))
		c.draw_rect(Rect2(0, 310, 1000, 90), Color("253633"))
		c.draw_colored_polygon(PackedVector2Array([Vector2(0,350), Vector2(300,300), Vector2(590,345), Vector2(1000,300), Vector2(1000,400), Vector2(0,400)]), Color("1a2929"))
		for i in range(27):
			var x := float((i * 137 + 41) % 1000)
			var y := float((i * 71 + 23) % 290)
			c.draw_line(Vector2(x,y), Vector2(x - 5,y + 10), Color(0.82,0.78,0.67,0.6), 2)
		_draw_fallback_person(c, 0, Rect2(255, 240, 56, 78))
		_draw_fallback_person(c, 1, Rect2(320, 248, 54, 72))
	elif _briefing_page == 1:
		# The seal: a massive circular hatch with warning lamps.
		c.draw_rect(Rect2(0, 0, 1000, 400), Color("283a3c"))
		for x in [80, 190, 810, 920]:
			c.draw_rect(Rect2(x, 0, 18, 400), Color("42575a"))
		c.draw_rect(Rect2(258, 24, 484, 362), ink)
		c.draw_rect(Rect2(270, 34, 460, 342), steel, false, 8)
		c.draw_circle(Vector2(500, 205), 156, Color("70827d"))
		c.draw_circle(Vector2(500, 205), 135, Color("263b3d"))
		c.draw_arc(Vector2(500, 205), 111, 0, TAU, 64, amber_ink, 7)
		c.draw_line(Vector2(405,205), Vector2(595,205), steel, 17)
		c.draw_line(Vector2(500,110), Vector2(500,300), steel, 17)
		c.draw_circle(Vector2(500,205), 29, amber_ink)
		for x in [308, 692]:
			c.draw_rect(Rect2(x, 75, 18, 44), amber_ink)
	else:
		# First days: two levels, supplies, a lit work surface and a crew.
		c.draw_rect(Rect2(0, 0, 1000, 400), Color("213236"))
		c.draw_rect(Rect2(68, 34, 864, 335), Color("455754"))
		for y in [49, 195, 354]:
			c.draw_rect(Rect2(68, y, 864, 12), steel)
		for x in [76, 350, 638, 920]:
			c.draw_rect(Rect2(x, 48, 12, 316), steel)
		for x in [112, 390, 682]:
			c.draw_rect(Rect2(x, 69, 190, 10), amber_ink)
			c.draw_rect(Rect2(x, 215, 190, 10), amber_ink)
		c.draw_rect(Rect2(114, 267, 155, 65), Color("26383b"))
		c.draw_circle(Vector2(192, 291), 22, Color("80b2a1"))
		c.draw_rect(Rect2(405, 275, 170, 15), Color("ac875a"))
		c.draw_rect(Rect2(423, 290, 12, 55), ink)
		c.draw_rect(Rect2(547, 290, 12, 55), ink)
		for i in range(4):
			c.draw_rect(Rect2(680 + i * 44, 284, 32, 52), Color("90a980"))
		_draw_fallback_person(c, 0, Rect2(480, 209, 52, 72))
		_draw_fallback_person(c, 1, Rect2(785, 212, 52, 70))
	c.draw_set_transform(Vector2.ZERO)


func _draw_fallback_person(c: Control, index: int, rect: Rect2) -> void:
	var texture: Texture2D = _fallback_crew[index] if index < _fallback_crew.size() else null
	if texture:
		c.draw_texture_rect(texture, rect, false)
	else:
		c.draw_circle(rect.position + Vector2(rect.size.x * 0.5, 14), 12, Color("d9c4a4"))
		c.draw_rect(Rect2(rect.position + Vector2(10, 28), Vector2(rect.size.x - 20, rect.size.y - 28)), Color("b69060"))


func _setup_briefing_back() -> void:
	if _briefing_back == null:
		_briefing_back = Button.new()
		_briefing_back.name = "BriefingBackButton"
		add_child(_briefing_back)
		_briefing_back.set_anchors_and_offsets_preset(Control.PRESET_BOTTOM_LEFT)
		_briefing_back.z_index = 21
		_briefing_back.text = "Back"
		_briefing_back.tooltip_text = "Read the previous briefing page."
		_briefing_back.pressed.connect(_back_briefing)
	_briefing_back.offset_left = continue_button.offset_left
	_briefing_back.offset_right = continue_button.offset_left + 108.0
	_briefing_back.offset_top = continue_button.offset_top
	_briefing_back.offset_bottom = continue_button.offset_bottom
	continue_button.offset_left = _briefing_back.offset_right + 8.0
	continue_button.offset_right = continue_button.offset_left + 180.0


func _layout_briefing_for_window() -> void:
	var logical := get_viewport().get_visible_rect().size
	var physical := Vector2(DisplayServer.window_get_size())
	var safe := Rect2(DisplayServer.get_display_safe_area())
	if physical.x <= 0.0 or physical.y <= 0.0:
		physical = logical
	_layout_briefing(logical, physical, safe)


func _layout_briefing(logical: Vector2, physical: Vector2, safe: Rect2) -> void:
	if _briefing_back == null or logical.x <= 0.0 or logical.y <= 0.0 or physical.x <= 0.0 or physical.y <= 0.0:
		return
	var sx := logical.x / physical.x
	var sy := logical.y / physical.y
	_briefing_horizontal_scale = sx
	var valid_safe := safe.size.x > 0.0 and safe.size.y > 0.0 and safe.end.x <= physical.x + 1.0 and safe.end.y <= physical.y + 1.0
	var left := maxf(8.0, safe.position.x if valid_safe else 0.0) * sx
	var right := maxf(8.0, physical.x - safe.end.x if valid_safe else 0.0) * sx
	var bottom := maxf(6.0, physical.y - safe.end.y if valid_safe else 0.0) * sy
	var height := maxf(48.0, 50.0 * sy)
	var top := maxf(6.0, safe.position.y if valid_safe else 0.0) * sy
	if _language_button:
		_language_button.custom_minimum_size = Vector2.ZERO
		_language_button.add_theme_font_size_override("font_size", maxi(16, roundi(16.0 * sy)))
		_language_button.offset_right = -right
		_language_button.offset_left = -right - maxf(92.0 * sx, _language_button.get_combined_minimum_size().x)
		_language_button.offset_top = top
		_language_button.offset_bottom = top + height
	for button in [_briefing_back, continue_button, skip_button]:
		button.custom_minimum_size = Vector2.ZERO
		button.add_theme_font_size_override("font_size", maxi(16, roundi(16.0 * sy)))
		button.offset_top = -bottom - height
		button.offset_bottom = -bottom
	_briefing_back.offset_left = left
	skip_button.offset_right = -right
	_layout_briefing_navigation()
	var caption_bar := $CaptionBar as Control
	caption_bar.offset_left = left
	caption_bar.offset_right = -right
	caption_bar.offset_bottom = -bottom - height - 6.0 * sy
	caption_bar.offset_top = caption_bar.offset_bottom - 78.0 * sy
	chapter.add_theme_font_size_override("font_size", maxi(15, roundi(14.0 * sy)))
	caption.add_theme_font_size_override("font_size", maxi(16, roundi(16.0 * sy)))
	($Stage as Control).offset_bottom = caption_bar.offset_top - 4.0 * sy
	($CaptionVignette as Control).offset_top = caption_bar.offset_top - 12.0 * sy


func _layout_briefing_navigation() -> void:
	var scale_x := _briefing_horizontal_scale
	var gap := 8.0 * scale_x
	var back_width := maxf(72.0 * scale_x, _briefing_back.get_combined_minimum_size().x)
	var next_width := maxf(150.0 * scale_x, continue_button.get_combined_minimum_size().x)
	var skip_width := maxf(150.0 * scale_x, skip_button.get_combined_minimum_size().x)
	_briefing_back.offset_right = _briefing_back.offset_left + back_width
	continue_button.offset_left = _briefing_back.offset_right + gap
	continue_button.offset_right = continue_button.offset_left + next_width
	skip_button.offset_left = skip_button.offset_right - skip_width


func _back_briefing() -> void:
	if _briefing_page > 0:
		_briefing_page -= 1
		_show_briefing_page()


func _advance_briefing() -> void:
	if _briefing_page == BRIEFING.size() - 1:
		_open_crew()
		return
	_briefing_page += 1
	_show_briefing_page()


func _open_crew() -> void:
	_stop_briefing_voice()
	get_tree().change_scene_to_file(MENU_SCENE if _briefing_return_menu else CREW_SCENE)


func _stop_briefing_voice() -> void:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("stop_voice"):
		audio.call("stop_voice")


func _exit_tree() -> void:
	if _mode == "briefing":
		_stop_briefing_voice()


func _apply_safe_area_chrome() -> void:
	var safe: Rect2 = DisplayServer.get_display_safe_area()
	var screen: Vector2 = Vector2(DisplayServer.screen_get_size())
	if screen.x <= 0.0 or screen.y <= 0.0:
		return
	var inset_left: float = maxf(safe.position.x, 16.0)
	var inset_right: float = maxf(screen.x - safe.end.x, 16.0)
	var inset_bottom: float = maxf(screen.y - safe.end.y, 8.0)
	if skip_button:
		skip_button.offset_left = -220.0 - inset_right + 16.0
		skip_button.offset_right = -inset_right
		skip_button.offset_top = -52.0 - inset_bottom
		skip_button.offset_bottom = -inset_bottom
	if continue_button:
		continue_button.offset_left = inset_left
		continue_button.offset_right = inset_left + 264.0
		continue_button.offset_top = -52.0 - inset_bottom
		continue_button.offset_bottom = -inset_bottom
	var caption_bar: Control = get_node_or_null("CaptionBar") as Control
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -118.0 - inset_bottom
		caption_bar.offset_bottom = -60.0 - inset_bottom
	var vignette: Control = get_node_or_null("CaptionVignette") as Control
	if vignette:
		vignette.offset_top = -200.0 - inset_bottom


func play_intro() -> void:
	if _playing:
		return
	_playing = true
	if USE_REVIEW_VIDEO and _can_play_review_video():
		_mode = "video"
		_run_review_video()
	else:
		_mode = "plates"
		_run_sequence()


func play_attack() -> void:
	pass


func _can_play_review_video() -> bool:
	if review_video == null:
		return false
	if review_video.stream != null:
		return true
	if not ResourceLoader.exists(REVIEW_VIDEO_PATH):
		return false
	var stream: Resource = load(REVIEW_VIDEO_PATH)
	if stream == null:
		return false
	review_video.stream = stream
	return true


func _run_review_video() -> void:
	_set_alpha(skyline, 0.0)
	_set_alpha(hatch, 0.0)
	_set_alpha(shaft, 0.0)
	_set_alpha(runners, 0.0)
	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 0.0)
	if ash:
		ash.emitting = false
	if review_video:
		review_video.visible = true
		review_video.play()
	_beat("THE SEALING", "Ashfall. The Compact. Capacity is a seal.")
	if skip_button:
		skip_button.text = "Skip — Main menu"


func _on_review_finished() -> void:
	_set_alpha(title_card, 1.0)
	_beat("THE LAST 100", "You are the founding crew of that seal.")
	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
		continue_button.text = "Continue — Main menu"
	_playing = false


func _reset_stage() -> void:
	_stop_leg_bob()
	if review_video:
		review_video.visible = false
		review_video.stop()
	_set_alpha(skyline, 1.0)
	_set_alpha(hatch, 0.0)
	_set_alpha(shaft, 0.0)
	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 0.0)
	_set_alpha(runners, 0.0)
	if runners:
		runners.position = Vector2(0.0, 40.0)
	if ash:
		ash.emitting = true
	# Beat 1 hook — sparse bunker, clear stakes.
	_beat("SPARSE BUNKER", "One sealed shaft. Empty bays. Loot to grow — size draws raids.")


func _run_sequence() -> void:
	await get_tree().create_timer(0.7).timeout
	if _mode == "briefing":
		return
	_beat("ASHFALL", "Open air is poison. The surface is spent.")
	await get_tree().create_timer(1.1).timeout
	if _mode == "briefing":
		return
	await _fade(skyline, 1.0, 0.0)
	if _mode == "briefing":
		return

	_set_alpha(hatch, 1.0)
	_set_alpha(runners, 1.0)
	if runners:
		runners.position = Vector2(-40.0, 80.0)
	_beat("THE COMPACT", "Scavenge parts. Grow the bunker. Growth attracts threats.")
	if runners:
		var tw := create_tween()
		tw.tween_property(runners, "position:x", 120.0, 1.3).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		await tw.finished
	else:
		await get_tree().create_timer(1.3).timeout
	if _mode == "briefing":
		return

	_set_alpha(hatch, 0.0)
	_set_alpha(runners, 0.0)
	_set_alpha(shaft, 1.0)
	_beat("DESCENT", "Ammo and scrap hold the ridge. Stay small or learn to fight.")
	await get_tree().create_timer(1.3).timeout
	if _mode == "briefing":
		return

	_set_alpha(shaft, 0.0)
	_set_alpha(seal_plate, 1.0)
	_beat("THE SEAL", "The plate reads one hundred. Capacity is a seal — not a hope.")
	await get_tree().create_timer(1.5).timeout
	if _mode == "briefing":
		return

	_set_alpha(seal_plate, 0.0)
	_set_alpha(title_card, 1.0)
	_beat("THE LAST 100", "Founding crew. Keep the seal. Raid when size draws fire.")
	await get_tree().create_timer(1.1).timeout
	if _mode == "briefing":
		return

	if continue_button:
		continue_button.visible = true
		continue_button.disabled = false
		continue_button.text = "Continue — Main menu"
	if skip_button:
		skip_button.text = "Skip — Main menu"
	_playing = false
	_beat("THE LAST 100", "Capacity is a seal. Grow carefully — threats scale with you.")


func _start_leg_bob() -> void:
	_stop_leg_bob()


func _stop_leg_bob() -> void:
	if _leg_loop and _leg_loop.is_valid():
		_leg_loop.kill()
	_leg_loop = null


func _beat(chapter_text: String, caption_text: String) -> void:
	if chapter:
		chapter.text = chapter_text
	if caption:
		caption.text = caption_text


func _set_alpha(node: CanvasItem, a: float) -> void:
	if node == null:
		return
	var c := node.modulate
	c.a = a
	node.modulate = c


func _fade(node: CanvasItem, from_a: float, to_a: float) -> void:
	if node == null:
		await get_tree().create_timer(0.55).timeout
		return
	_set_alpha(node, from_a)
	var tw := create_tween()
	tw.tween_property(node, "modulate:a", to_a, 0.75)
	await tw.finished


func _on_skip() -> void:
	if review_video and review_video.is_playing():
		review_video.stop()
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(MENU_SCENE)
