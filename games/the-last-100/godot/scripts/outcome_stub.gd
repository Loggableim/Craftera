extends Control
## godot-presentation end-of-run summary screen (or Android raid aftermath).
## Continue opens the main menu; Retry/Continue either starts a new campaign,
## enters endless mode after Day-30 victory, or returns to the bunker after a raid.
## Authority stays in the JavaScript host and kernel on desktop.

const MENU_SCENE := "res://scenes/main_menu.tscn"
const CREW_SCENE := "res://scenes/crew_builder.tscn"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const VICTORY_ART := "res://assets/ui/generated/outcomes/victory_hundred_endures.png"
const GAME_OVER_ART := "res://assets/ui/generated/outcomes/game_over_seal_failed.png"
const PANEL_FRAME_ART := "res://assets/ui/generated/gui/panel_bunker_frame.png"
const FONT_STENCIL := "res://assets/fonts/SairaStencilOne-Regular.ttf"
const FONT_MONO := "res://assets/fonts/ShareTechMono-Regular.ttf"

@export_enum("victory", "game_over") var outcome_kind: String = "victory"

@onready var caption_bar: Control = get_node_or_null("CaptionBar")
@onready var chapter: Label = get_node_or_null("CaptionBar/VBox/Chapter")
@onready var caption: Label = get_node_or_null("CaptionBar/VBox/Caption")
@onready var continue_button: Button = get_node_or_null("Bar/ContinueButton")
@onready var retry_button: Button = get_node_or_null("Bar/RetryButton")

var _resolved_outcome: String = ""
var _campaign_end: bool = false


func _ready() -> void:
	Last100RunState.ensure_loaded()
	_resolved_outcome = outcome_kind
	_campaign_end = not Last100RunState.run_outcome.is_empty()
	if _campaign_end:
		_resolved_outcome = Last100RunState.run_outcome
	_install_backdrop_art()
	_apply_outcome_copy()
	if OS.has_feature("android") and not _campaign_end:
		_apply_offline_raid_copy()
	if _campaign_end or _resolved_outcome in ["victory", "game_over"]:
		_build_stats_card()
	_apply_safe_area_chrome()


func _load_outcome_tex(path: String) -> Texture2D:
	if ResourceLoader.exists(path):
		return load(path) as Texture2D
	if FileAccess.file_exists(path):
		var img := Image.load_from_file(ProjectSettings.globalize_path(path))
		if img and not img.is_empty():
			return ImageTexture.create_from_image(img)
	return null


func _bunker_panel_style(content_margin: float) -> StyleBox:
	var panel_tex := _load_outcome_tex(PANEL_FRAME_ART)
	var hm := maxf(content_margin, 26.0)
	var vm := maxf(content_margin, 22.0)
	if panel_tex != null:
		var st := StyleBoxTexture.new()
		st.texture = panel_tex
		for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
			st.set_texture_margin(side, 20.0)
		st.content_margin_left = hm
		st.content_margin_right = hm
		st.content_margin_top = vm
		st.content_margin_bottom = vm
		st.modulate_color = Color(0.95, 0.93, 0.90, 0.92) if _resolved_outcome == "victory" else Color(1.0, 0.85, 0.84, 0.92)
		return st
	var box := StyleBoxFlat.new()
	box.bg_color = Color(0.05, 0.08, 0.10, 0.86)
	box.border_color = Color("d9a854") if _resolved_outcome == "victory" else Color("d2665a")
	box.set_border_width_all(2)
	box.set_corner_radius_all(8)
	box.set_content_margin_all(content_margin)
	return box


func _install_backdrop_art() -> void:
	var path := GAME_OVER_ART if _resolved_outcome == "game_over" else VICTORY_ART
	var tex := _load_outcome_tex(path)
	if tex == null:
		return
	var art := TextureRect.new()
	art.name = "BackdropArt"
	art.texture = tex
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(art)
	art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var still := get_node_or_null("Still")
	if still:
		move_child(art, still.get_index() + 1)
	var vignette := get_node_or_null("Vignette") as ColorRect
	if vignette:
		vignette.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		vignette.color = Color(0.02, 0.03, 0.04, 0.28)
	if caption_bar is PanelContainer:
		(caption_bar as PanelContainer).add_theme_stylebox_override("panel", _bunker_panel_style(22.0))
		var caption_vbox := caption_bar.get_node_or_null("VBox") as VBoxContainer
		if caption_vbox:
			caption_vbox.alignment = BoxContainer.ALIGNMENT_CENTER
			caption_vbox.add_theme_constant_override("separation", 8)
	if chapter and ResourceLoader.exists(FONT_STENCIL, "FontFile"):
		chapter.add_theme_font_override("font", load(FONT_STENCIL) as Font)
		chapter.add_theme_color_override("font_outline_color", Color(0.03, 0.04, 0.04, 0.94))
		chapter.add_theme_constant_override("outline_size", 3)


func _apply_offline_raid_copy() -> void:
	if _resolved_outcome == "game_over":
		chapter.text = "THE BUNKER WAS BREACHED"
		caption.text = "The raid damaged the bunker and shook the crew. Return to inspect the damage and keep the shelter running."
	else:
		chapter.text = "THE RIDGE HELD"
		caption.text = "The raiders pulled back. The crew can take stock, repair equipment and keep building."
	continue_button.text = "Main menu"
	retry_button.text = "Continue in bunker"


func _apply_outcome_copy() -> void:
	var custom_reason := Last100RunState.run_outcome_reason.strip_edges() if _campaign_end else ""
	if _resolved_outcome == "game_over":
		if chapter:
			chapter.text = "THE SEAL FAILS"
		if caption:
			caption.text = custom_reason if not custom_reason.is_empty() else "Cold ducts. Empty trays. Ashlight at the hatch."
		if continue_button:
			continue_button.text = "Main menu"
		if retry_button:
			retry_button.text = "Start new campaign" if _campaign_end else "Retry — Bunker"
	else:
		if chapter:
			chapter.text = "THE HUNDRED ENDURES"
		if caption:
			caption.text = custom_reason if not custom_reason.is_empty() else "Warm lamps. Full trays. The seal held."
		if continue_button:
			continue_button.text = "Main menu"
		if retry_button:
			retry_button.text = "Continue endless" if _campaign_end else "Return to bunker"
	if continue_button:
		continue_button.custom_minimum_size = Vector2(300, 56)
	if retry_button:
		retry_button.custom_minimum_size = Vector2(220, 56)


func _build_stats_card() -> void:
	var existing := get_node_or_null("StatsCard")
	if existing:
		existing.queue_free()
	var card := PanelContainer.new()
	card.name = "StatsCard"
	card.anchor_left = 0.5
	card.anchor_right = 0.5
	card.anchor_top = 0.14
	card.anchor_bottom = 0.14
	card.offset_left = -280.0
	card.offset_right = 280.0
	card.offset_top = 0.0
	card.offset_bottom = 228.0
	card.add_theme_stylebox_override("panel", _bunker_panel_style(24.0))
	add_child(card)
	var col := VBoxContainer.new()
	col.alignment = BoxContainer.ALIGNMENT_CENTER
	col.add_theme_constant_override("separation", 8)
	card.add_child(col)
	var header := Label.new()
	header.text = "BUNKER ARCHIVE · SUMMARY"
	header.add_theme_color_override("font_color", Color("d4af37"))
	header.add_theme_font_size_override("font_size", 18)
	if ResourceLoader.exists(FONT_STENCIL, "FontFile"):
		header.add_theme_font_override("font", load(FONT_STENCIL) as Font)
	col.add_child(header)
	var mono_font: Font = load(FONT_MONO) as Font if ResourceLoader.exists(FONT_MONO, "FontFile") else null
	var chips := Last100RunState.get_survival_chips()
	var rows := [
		"Days survived: %d" % Last100RunState.day,
		"Rooms operational: %d" % (4 + Last100RunState.built_room_ids.size()),
		"Crew morale: %d%%" % roundi(Last100RunState.morale),
		"Bunker scars: %d / 3" % Last100RunState.bunker_scar_level,
		"Stock: Food %d · Water %d · Power %d · Metal %d" % [
			int(chips.get("food", 0)), int(chips.get("water", 0)),
			int(chips.get("power", 0)), Last100RunState.material_amount("metal"),
		],
	]
	for line in rows:
		var lbl := Label.new()
		lbl.text = line
		lbl.add_theme_color_override("font_color", Color("e4edf0"))
		lbl.add_theme_font_size_override("font_size", 16)
		if mono_font:
			lbl.add_theme_font_override("font", mono_font)
		col.add_child(lbl)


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
		bar.offset_top = -76.0 - inset_bottom
		bar.offset_bottom = -12.0 - inset_bottom
	if caption_bar:
		caption_bar.offset_left = inset_left
		caption_bar.offset_right = -inset_right
		caption_bar.offset_top = -220.0 - inset_bottom
		caption_bar.offset_bottom = -92.0 - inset_bottom
	var vignette: Control = get_node_or_null("Vignette") as Control
	if vignette:
		vignette.offset_top = -300.0 - inset_bottom


func continue_to_menu() -> void:
	_change(MENU_SCENE)


func retry_bunker() -> void:
	if _campaign_end:
		if _resolved_outcome == "victory":
			Last100RunState.continue_endless()
			_change(BUNKER_SCENE)
			return
		Last100RunState.reset()
		Last100RunState.save()
		_change(CREW_SCENE)
		return
	_change(BUNKER_SCENE)


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)
