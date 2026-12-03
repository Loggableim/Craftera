extends Control
## godot-presentation loot inventory panel.
## Shows conditioned item cards from Last100RunState.itemInstances
## (or stub sample rolls) plus a materials bag line.
## Food cards expose Use — stock Food: consumes the item into the presentation
## bag and sets last_mats_gained so bunker return pulses the Food HUD chip.
## Desktop: GET /snapshot and sync materials from kernel stocks (appliedToKernel true
## for the bag read — no second bag authority). Conditioned cards stay presentation.
## Android / sidecar-down stay presentation-only.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const SPRITE_ROOT := "res://assets/loot/items/"
const CLOSE_LABEL := "Close — Bunker cutaway"
const CLOSE_TIP := "Return to the bunker cutaway. Desktop may have synced kernel stocks via sidecar."
const HONESTY_PRESENTATION := "Loot inventory — presentation only · appliedToKernel false"
const HONESTY_KERNEL := "Loot inventory — kernel stocks synced · appliedToKernel true · conditioned cards presentation"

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
var _sidecar: Last100HostSidecarClient
var _applied_to_kernel: bool = false
var _sync_pending: bool = false
var _host_materials: Dictionary = {}
var _last_grant_line: String = ""
var _last_use_line: String = ""


func _ready() -> void:
	_disable_auto_translate()
	Last100RunState.ensure_loaded()
	Last100RunState.ensure_sample_inventory()
	_applied_to_kernel = Last100RunState.kernel_materials_synced
	_host_materials = Last100RunState.get_materials()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "inventory.open")
	if title_label:
		title_label.text = "Loot inventory"
		title_label.tooltip_text = (
			"Desktop syncs materials from sidecar snapshot.materials after minigame-reward. "
			+ "Conditioned item cards stay presentation-only."
		)
	if honesty_label:
		honesty_label.text = HONESTY_KERNEL if _applied_to_kernel else HONESTY_PRESENTATION
	if close_button:
		close_button.text = CLOSE_LABEL
		close_button.tooltip_text = CLOSE_TIP
		close_button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE
		if not close_button.pressed.is_connected(_on_close_pressed):
			close_button.pressed.connect(_on_close_pressed)
		Last100PresentationJuice.attach_press_scale(close_button)
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "LootSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	_build_filter_chips()
	_refresh_grid()
	_try_sync_kernel_bag()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_on_viewport_resized):
		viewport.size_changed.connect(_on_viewport_resized)
	_on_viewport_resized()
	var margin := get_node_or_null("Margin") as Control
	if margin:
		call_deferred("_open_panel_juice", margin)


func _open_panel_juice(panel: Control) -> void:
	Last100PresentationJuice.play_panel_open(panel)


func _disable_auto_translate() -> void:
	auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	for node in [title_label, status_label, honesty_label, close_button]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _try_sync_kernel_bag() -> void:
	## Desktop vertical slice: inventory reflects kernel stocks after minigame rewards.
	if _sidecar == null or not _sidecar.is_desktop():
		_applied_to_kernel = false
		_set_honesty(HONESTY_PRESENTATION)
		return
	_sync_pending = true
	_set_honesty("Loot inventory — syncing kernel stocks from desktop sidecar…")
	_sidecar.refresh_snapshot()


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_sync_pending = false
	if str(snapshot.get("bridge", "")) != "sidecar" and not bool(snapshot.get("live", false)):
		_applied_to_kernel = false
		_last_grant_line = ""
		_set_honesty(HONESTY_PRESENTATION)
		_refresh_grid()
		return
	var mats_raw: Variant = snapshot.get("materials", {})
	if mats_raw is Dictionary:
		_host_materials = (mats_raw as Dictionary).duplicate(true)
	_last_grant_line = _sync_line_from_last_minigame(snapshot)
	var synced: bool = Last100RunState.sync_materials_from_host(snapshot)
	_applied_to_kernel = synced or Last100RunState.kernel_materials_synced
	_set_honesty(HONESTY_KERNEL if _applied_to_kernel else HONESTY_PRESENTATION)
	_refresh_grid()


func _on_sidecar_unavailable(_message: String) -> void:
	_sync_pending = false
	_applied_to_kernel = false
	_set_honesty(HONESTY_PRESENTATION)
	_refresh_grid()


func _on_sidecar_command_failed(_message: String) -> void:
	## Inventory only GETs /snapshot; keep honesty honest if a stray command fails.
	if _sync_pending:
		_sync_pending = false
		_applied_to_kernel = false
		_set_honesty(HONESTY_PRESENTATION)
		_refresh_grid()


func _set_honesty(text: String) -> void:
	if honesty_label:
		honesty_label.text = text


func _sync_line_from_last_minigame(snapshot: Dictionary) -> String:
	var last_raw: Variant = snapshot.get("lastMinigame", null)
	if not (last_raw is Dictionary):
		return ""
	var last: Dictionary = last_raw as Dictionary
	if not bool(last.get("appliedToKernel", false)):
		return ""
	var rewards_raw: Variant = last.get("rewards", {})
	if not (rewards_raw is Dictionary) or (rewards_raw as Dictionary).is_empty():
		return "last host grant · %s" % str(last.get("minigameId", "minigame"))
	var bits: PackedStringArray = []
	var rewards: Dictionary = rewards_raw as Dictionary
	for key in rewards.keys():
		var amount: int = int(rewards[key])
		if amount == 0:
			continue
		bits.append("%s %+d" % [str(key), amount])
	if bits.is_empty():
		return ""
	return "last host grant · %s · %s" % [str(last.get("minigameId", "minigame")), " · ".join(bits)]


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
		button.tooltip_text = (
			"Filter loot by category. Kernel bag sync is separate from conditioned cards."
			if _applied_to_kernel
			else "Filter loot by category. Presentation only."
		)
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
		var bag_line: String = Last100RunState.materials_summary()
		if _applied_to_kernel and not _host_materials.is_empty():
			bag_line = _format_host_bag(_host_materials)
		var item_line: String
		if _filter_category == "":
			item_line = "%s item%s · conditioned loot" % [
				str(shown),
				"" if shown == 1 else "s",
			]
		else:
			item_line = "%s item%s · filter %s" % [
				str(shown),
				"" if shown == 1 else "s",
				_filter_category,
			]
		var authority: String = (
			"appliedToKernel true"
			if _applied_to_kernel
			else ("syncing…" if _sync_pending else "appliedToKernel false")
		)
		var extras: PackedStringArray = []
		if _last_use_line != "":
			extras.append(_last_use_line)
		if _last_grant_line != "":
			extras.append(_last_grant_line)
		if extras.is_empty():
			status_label.text = "Bag %s · %s · %s" % [bag_line, item_line, authority]
		else:
			status_label.text = "Bag %s · %s · %s · %s" % [
				bag_line, item_line, authority, " · ".join(extras),
			]


func _format_host_bag(bag: Dictionary) -> String:
	var bits: PackedStringArray = []
	for key in Last100RunState.MATERIAL_KEYS:
		var amount: int = int(bag.get(key, 0))
		if amount <= 0:
			continue
		bits.append("%s %s" % [str(key), str(amount)])
		if bits.size() >= 8:
			break
	if bits.is_empty():
		return "kernel bag empty"
	return " · ".join(bits)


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

	## Slice A: one real use path — food stocks the Food HUD chip via the bag.
	if str(item.get("category", "")) == "food":
		var use_button := Button.new()
		use_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		use_button.text = "Use — stock Food"
		use_button.tooltip_text = (
			"Consume this ration into the presentation food bag. "
			+ "Close inventory to see the Food HUD chip bump (appliedToKernel false)."
		)
		use_button.custom_minimum_size = Vector2(48, 44)
		use_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var instance_id: String = str(item.get("instanceId", item.get("instance_id", "")))
		use_button.pressed.connect(_on_use_item_pressed.bind(instance_id))
		col.add_child(use_button)
		Last100PresentationJuice.attach_press_scale(use_button)

	return panel


func _on_use_item_pressed(instance_id: String) -> void:
	var result: Dictionary = Last100RunState.use_item_instance(instance_id)
	if not bool(result.get("ok", false)):
		_last_use_line = "Use failed · %s" % str(result.get("reason", "blocked"))
		if status_label:
			status_label.text = _last_use_line
		var audio_err := get_node_or_null("/root/Last100Audio")
		if audio_err and audio_err.has_method("play"):
			audio_err.call("play", "ui.error")
		return
	_last_use_line = str(result.get("line", "Used item · Food stocked"))
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "loot.pickup")
	_refresh_grid()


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
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
