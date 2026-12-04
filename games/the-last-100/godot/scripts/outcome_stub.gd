extends Control
## godot-presentation outcome stub. Not a kernel win or loss.
## Continue opens the main menu. Retry opens the bunker cutaway.
## Authority stays in the JavaScript host and kernel.

const MENU_SCENE := "res://scenes/main_menu.tscn"
const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"

@export_enum("victory", "game_over") var outcome_kind: String = "victory"

@onready var caption_bar: Control = get_node_or_null("CaptionBar")
@onready var chapter: Label = get_node_or_null("CaptionBar/VBox/Chapter")
@onready var caption: Label = get_node_or_null("CaptionBar/VBox/Caption")
@onready var continue_button: Button = get_node_or_null("Bar/ContinueButton")
@onready var retry_button: Button = get_node_or_null("Bar/RetryButton")


func _ready() -> void:
	_apply_outcome_copy()
	if OS.has_feature("android"):
		_apply_offline_raid_copy()
	_apply_safe_area_chrome()


func _apply_offline_raid_copy() -> void:
	if outcome_kind == "game_over":
		chapter.text = "THE BUNKER WAS BREACHED"
		caption.text = "The raid damaged the bunker and shook the crew. Return to inspect the damage and keep the shelter running."
	else:
		chapter.text = "THE RIDGE HELD"
		caption.text = "The raiders pulled back. The crew can take stock, repair equipment and keep building."
	continue_button.text = "Main menu"
	retry_button.text = "Continue in bunker"


func _apply_outcome_copy() -> void:
	if outcome_kind == "game_over":
		if chapter:
			chapter.text = "THE SEAL FAILS"
		if caption:
			caption.text = "Cold ducts. Empty trays. Ashlight at the hatch. Presentation stub — not a kernel loss."
	else:
		if chapter:
			chapter.text = "THE HUNDRED ENDURES"
		if caption:
			caption.text = "Warm lamps. Full trays. The seal held. Presentation stub — not a kernel win."
	if continue_button:
		continue_button.text = "Continue — Main menu"
		continue_button.custom_minimum_size = Vector2(300, 56)
	if retry_button:
		retry_button.text = "Retry — Bunker"
		retry_button.custom_minimum_size = Vector2(220, 56)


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
	# Scene change only. Does not record a score or accept a crew.
	_change(MENU_SCENE)


func retry_bunker() -> void:
	# Scene change only. Does not rewind a host snapshot or tick the world.
	_change(BUNKER_SCENE)


func _change(next_scene: String) -> void:
	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(next_scene)
