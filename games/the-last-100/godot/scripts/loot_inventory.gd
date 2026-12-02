extends Control
## godot-presentation loot inventory panel.
## Shows conditioned item cards from Last100RunState.itemInstances
## (or stub sample rolls). Close returns to the bunker cutaway.
## Does not write the kernel. appliedToKernel stays false.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const SPRITE_ROOT := "res://assets/loot/items/"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Does not write the kernel."
const HONESTY := "Loot inventory — presentation only · appliedToKernel false"

## Industrial charcoal + gold condition frames (no purple tiers).
const CONDITION_BORDERS := {
	"poor": Color("8a6a4a"),
	"good": Color("d4af37"),
	"top": Color("f2d56b"),
	"ultrarare": Color("ffe08a"),
}

const CATEGORY_CHIPS := [
	{"id": "", "label": "All"},
	{"id": "weapons", "label": "Weapons"},
	{"id": "armor", "label": "Armor"},
	{"id": "tools", "label": "Tools"},
	{"id": "food", "label": "Food"},
	{"id": "medicine", "label": "Medicine"},
	{"id": "materials", "label": "Materials"},
	{"id": "electronics", "label": "Electronics"},
	{"id": "gear", "label": "Gear"},
]

@onready var title_label: Label = $Margin/Column/Title
@onready var status_label: Label = $Margin/Column/Status
@onready var filter_row: HBoxContainer = $Margin/Column/FilterScroll/FilterRow
@onready var item_grid: GridContainer = $Margin/Column/Scroll/ItemGrid
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton
@onready var honesty_label: Label = $Margin/Column/Honesty

var _filter_category: String = ""
var _chip_buttons: Array[Button] = []


func _ready() -> void:
	_disable_auto_translate()
	Last100RunState.ensure_loaded()
	Last100RunState.ensure_sample_inventory()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "inventory.open")
	if title_label:
		title_label.text = "Loot inventory"
	if honesty_label:
		honesty_label.text = HONESTY
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP
		close_button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE
		if not close_button.pressed.is_connected(_on_close_pressed):
			close_button.pressed.connect(_on_close_pressed)
		Last100PresentationJuice.attach_press_scale(close_button)
	_build_filter_chips()
	_refresh_grid()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_on_viewport_resized):
		viewport.size_changed.connect(_on_viewport_resized)
	_on_viewport_resized()


func _disable_auto_translate() -> void:
	auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	for node in [title_label, status_label, honesty_label, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _on_viewport_resized() -> void:
	if item_grid == null:
		return
	var viewport := get_viewport()
	if viewport == null:
		return
	var size: Vector2 = viewport.get_visible_rect().size
	var width: float = size.x
	var phone := (
		Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if phone or width < 1100.0:
		item_grid.columns = 2 if width >= 720.0 else 1
	else:
		item_grid.columns = 3
	if close_button:
		## Tall Close bar so calibrated ~1196,926 taps do not miss on landscape phones.
		close_button.custom_minimum_size = Vector2(48, 64) if phone else Last100ThemeTokens.TOUCH_ACTION_SIZE


func _build_filter_chips() -> void:
	if filter_row == null:
		return
	for child in filter_row.get_children():
		child.queue_free()
	_chip_buttons.clear()
	for chip in CATEGORY_CHIPS:
		var button := Button.new()
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		button.text = str(chip.get("label", "All"))
		button.toggle_mode = true
		button.custom_minimum_size = Vector2(48, 40)
		button.tooltip_text = "Filter loot by category. Presentation only."
		var category_id: String = str(chip.get("id", ""))
		button.set_meta("category_id", category_id)
		button.button_pressed = category_id == _filter_category
		button.pressed.connect(_on_chip_pressed.bind(category_id))
		filter_row.add_child(button)
		_chip_buttons.append(button)
		Last100PresentationJuice.attach_press_scale(button)


func _on_chip_pressed(category_id: String) -> void:
	_filter_category = category_id
	for button in _chip_buttons:
		if button == null:
			continue
		button.set_pressed_no_signal(str(button.get_meta("category_id", "")) == _filter_category)
	_refresh_grid()


func _refresh_grid() -> void:
	if item_grid == null:
		return
	for child in item_grid.get_children():
		child.queue_free()
	## Prefer camelCase alias (JSON / docs); getter shares the same array.
	var instances: Array = Last100RunState.itemInstances
	var shown: int = 0
	for entry in instances:
		if typeof(entry) != TYPE_DICTIONARY:
			continue
		var item: Dictionary = entry
		var category: String = str(item.get("category", ""))
		if _filter_category != "" and category != _filter_category:
			continue
		item_grid.add_child(_make_card(item))
		shown += 1
	if shown == 0:
		item_grid.add_child(_make_empty_state())
	if status_label:
		if _filter_category == "":
			status_label.text = "%s item%s · conditioned loot" % [
				str(shown),
				"" if shown == 1 else "s",
			]
		else:
			status_label.text = "%s item%s · filter %s" % [
				str(shown),
				"" if shown == 1 else "s",
				_filter_category,
			]


func _make_empty_state() -> Control:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(280, 96)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var style := StyleBoxFlat.new()
	style.bg_color = Last100ThemeTokens.CHARCOAL_RAISED
	style.border_color = Last100ThemeTokens.GOLD_DIM
	style.set_border_width_all(1)
	style.set_corner_radius_all(4)
	style.content_margin_left = 14
	style.content_margin_right = 14
	style.content_margin_top = 14
	style.content_margin_bottom = 14
	panel.add_theme_stylebox_override("panel", style)
	var label := Label.new()
	label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	label.text = "No conditioned loot in this filter. Scavenge ruins to fill the bag."
	label.add_theme_color_override("font_color", Last100ThemeTokens.MUTED)
	label.add_theme_font_size_override("font_size", 13)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	panel.add_child(label)
	return panel


func _make_card(item: Dictionary) -> Control:
	var border_color: Color = CONDITION_BORDERS.get(
		str(item.get("conditionId", "good")),
		CONDITION_BORDERS["good"],
	) as Color

	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(220, 156)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var style := StyleBoxFlat.new()
	style.bg_color = Last100ThemeTokens.CHARCOAL_PANEL
	style.border_color = border_color
	style.set_border_width_all(3)
	style.set_corner_radius_all(4)
	style.content_margin_left = 10
	style.content_margin_right = 10
	style.content_margin_top = 10
	style.content_margin_bottom = 10
	panel.add_theme_stylebox_override("panel", style)

	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	panel.add_child(row)

	var icon_frame := PanelContainer.new()
	icon_frame.custom_minimum_size = Vector2(72, 72)
	var icon_style := StyleBoxFlat.new()
	icon_style.bg_color = Last100ThemeTokens.CHARCOAL
	icon_style.border_color = border_color.darkened(0.25)
	icon_style.set_border_width_all(1)
	icon_style.set_corner_radius_all(3)
	icon_style.content_margin_left = 4
	icon_style.content_margin_right = 4
	icon_style.content_margin_top = 4
	icon_style.content_margin_bottom = 4
	icon_frame.add_theme_stylebox_override("panel", icon_style)
	row.add_child(icon_frame)

	var icon := TextureRect.new()
	icon.custom_minimum_size = Vector2(64, 64)
	icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon.texture = _load_sprite(str(item.get("sprite", "")), str(item.get("spriteBase", "")))
	icon_frame.add_child(icon)

	var col := VBoxContainer.new()
	col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	col.add_theme_constant_override("separation", 3)
	row.add_child(col)

	var name_label := Label.new()
	name_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	name_label.text = str(item.get("name", "Unknown"))
	name_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	name_label.add_theme_font_size_override("font_size", 15)
	name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	col.add_child(name_label)

	var condition_label := Label.new()
	condition_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	condition_label.text = "%s · %s" % [
		str(item.get("conditionLabel", item.get("conditionId", "?"))),
		str(item.get("category", "")),
	]
	condition_label.add_theme_color_override("font_color", border_color)
	condition_label.add_theme_font_size_override("font_size", 12)
	col.add_child(condition_label)

	var stats_label := Label.new()
	stats_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	stats_label.text = _format_stats(item.get("stats", {}))
	stats_label.add_theme_color_override("font_color", Last100ThemeTokens.MUTED)
	stats_label.add_theme_font_size_override("font_size", 12)
	stats_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	col.add_child(stats_label)

	var trade_label := Label.new()
	trade_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	trade_label.text = "Trade value %s" % str(item.get("tradeValue", 0))
	trade_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD)
	trade_label.add_theme_font_size_override("font_size", 13)
	col.add_child(trade_label)

	return panel


func _format_stats(stats_raw: Variant) -> String:
	if typeof(stats_raw) != TYPE_DICTIONARY:
		return "—"
	var stats: Dictionary = stats_raw
	var parts: PackedStringArray = []
	for key in stats.keys():
		parts.append("%s %s" % [str(key), str(stats[key])])
	return " · ".join(parts) if parts.size() > 0 else "—"


func _load_sprite(conditioned: String, base: String) -> Texture2D:
	var paths: Array[String] = []
	if conditioned != "":
		paths.append(SPRITE_ROOT + conditioned)
	if base != "":
		paths.append(SPRITE_ROOT + base)
	for path in paths:
		if ResourceLoader.exists(path):
			var tex: Resource = load(path)
			if tex is Texture2D:
				return tex as Texture2D
	return null


func _on_close_pressed() -> void:
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "inventory.close")

	var tree := get_tree()
	if tree == null:
		return
	tree.change_scene_to_file(BUNKER_SCENE)
