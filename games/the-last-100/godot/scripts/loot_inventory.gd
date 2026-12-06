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
const TUTORIAL_HELP := preload("res://scripts/optional_tutorial_help.gd")
const SPRITE_ROOT := "res://assets/loot/items/"
const GENERATED_ITEM_ICON_ROOT := "res://assets/ui/generated/items/"
const GENERATED_ITEM_ICONS := {
	"item.tool.fire-extinguisher": "item.tool.fire-extinguisher.png",
	"item.tool.ratchet-set": "item.tool.ratchet-set.png",
	"item.food.ration-brick": "item.food.ration-brick.png",
	"item.elec.relay-board": "item.elec.relay-board.png",
	"item.electronics.relay-board": "item.elec.relay-board.png",
	"item.armor.welded-vest": "item.armor.welded-vest.png",
	"item.weapon.pipe-spear": "item.weapon.pipe-spear.png",
}
const STAT_LABELS := {
	"nutrition": "Nutrition",
	"morale": "Morale",
	"spoilDays": "Shelf life",
	"defense": "Defense",
	"mobility": "Mobility",
	"durability": "Durability",
	"damage": "Damage",
	"range": "Range",
	"powerDraw": "Power draw",
	"signal": "Signal",
	"efficiency": "Efficiency",
	"precision": "Precision",
	"charges": "Charges",
	"warmth": "Warmth",
}
# Display-only categories for known Ruin Crawl reward IDs whose legacy drops omit category.
const RUIN_REWARD_CATEGORIES := {
	"item.tool.crowbar": "tools",
	"item.materials.scrap-bundle": "materials",
	"item.gear.filter-mask": "gear",
	"item.electronics.relay-board": "electronics",
	"item.weapon.pipe-spear": "weapons",
	"item.tool.fire-extinguisher": "tools",
}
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
const WORKSHOP_BG_ART := "res://assets/ui/generated/workshop/workshop_bg_aaa.png"
const RELAY_BOOST_ICON := "res://assets/ui/generated/workshop/relay_boost_icon.png"

@onready var title_label: Label = $Margin/Column/Title
@onready var status_label: Label = $Margin/Column/Status
@onready var filter_row: HBoxContainer = $Margin/Column/FilterScroll/FilterRow
@onready var item_grid: GridContainer = $Margin/Column/Scroll/ItemGrid
@onready var close_button: Button = $Margin/Column/CloseBar/CloseButton
@onready var honesty_label: Label = $Margin/Column/Honesty
@onready var workshop: Control = $Margin/Column/Workshop
@onready var craft_button: Button = $Margin/Column/Workshop/CraftExtinguisher
@onready var workshop_status: Label = $Margin/Column/Workshop/Status

var _filter_category: String = ""
var _chip_buttons: Array[Button] = []
var _sidecar: Last100HostSidecarClient
var _applied_to_kernel: bool = false
var _sync_pending: bool = false
var _host_materials: Dictionary = {}
var _last_grant_line: String = ""
var _last_use_line: String = ""
var _android_inventory := OS.has_feature("android")
var _starter_notice := ""
var _offline_workshop_enabled := false
var _equipment_heading: Label
var _mobile_scroll: ScrollContainer
var _mobile_body: VBoxContainer
var _recipe_heading: Label
var _recipe_values: Dictionary = {}
var _workshop_power: Label
var _relay_heading: Label
var _relay_button: Button
var _mobile_touch_height := 72
var _mobile_font_size := 21
var _scroll_finger := -1
var _scroll_start := Vector2.ZERO
var _scroll_last := Vector2.ZERO
var _scroll_dragging := false
var _scroll_horizontal := false
var _scroll_filter_dragging := false


var _tutorial_help: TUTORIAL_HELP


func _ready() -> void:
	_disable_auto_translate()
	Last100RunState.ensure_loaded()
	var starter_first := _android_inventory and not Last100RunState.flags.has(Last100RunState.OFFLINE_STARTER_ITEMS_FLAG)
	var starter_empty := Last100RunState.item_instances.is_empty()
	var starter_saved := Last100RunState.ensure_sample_inventory(_android_inventory)
	if _android_inventory and not starter_saved:
		_starter_notice = "Starter equipment could not be saved. Reopen to try again."
	elif starter_first and starter_empty:
		_starter_notice = "Starting equipment: ration brick and ratchet set."
	_applied_to_kernel = Last100RunState.kernel_materials_synced
	_host_materials = Last100RunState.get_materials()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "inventory.open")
	_install_backdrop_art()
	if title_label:
		title_label.text = "Loot inventory"
		var stencil := load("res://assets/fonts/SairaStencilOne-Regular.ttf") as Font if ResourceLoader.exists("res://assets/fonts/SairaStencilOne-Regular.ttf", "FontFile") else null
		if stencil:
			title_label.add_theme_font_override("font", stencil)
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
	if _android_inventory:
		_enable_offline_workshop()
	_tutorial_help = TUTORIAL_HELP.new()
	add_child(_tutorial_help)
	_tutorial_help.install($Margin/Column/CloseBar, "tutorial_workshop")
	_refresh_grid()
	_try_sync_kernel_bag()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_on_viewport_resized):
		viewport.size_changed.connect(_on_viewport_resized)
	_on_viewport_resized()
	var margin := get_node_or_null("Margin") as Control
	if margin:
		call_deferred("_open_panel_juice", margin)


func _enable_offline_workshop() -> void:
	_offline_workshop_enabled = true
	title_label.text = "Inventory & Workshop"
	title_label.tooltip_text = "Inspect equipment and craft a fire extinguisher."
	close_button.text = "Back to bunker"
	close_button.tooltip_text = "Return to the bunker and open Incident to use a fire extinguisher."
	_set_honesty(HONESTY_PRESENTATION)
	if _equipment_heading == null:
		_equipment_heading = Label.new()
		_equipment_heading.name = "EquipmentHeading"
		_equipment_heading.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		_equipment_heading.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_equipment_heading.add_theme_font_size_override("font_size", 14)
		_equipment_heading.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
		var column := $Margin/Column
		column.add_child(_equipment_heading)
		column.move_child(_equipment_heading, $Margin/Column/FilterScroll.get_index())
	for button in _chip_buttons:
		if str(button.get_meta("category_id", "")) == "materials":
			button.text = "Material items"
		button.tooltip_text = "Filter stored item cards; material stocks are listed above."
	craft_button.text = "Craft extinguisher"
	if not craft_button.pressed.is_connected(_on_craft_extinguisher_pressed):
		craft_button.pressed.connect(_on_craft_extinguisher_pressed)
	Last100PresentationJuice.attach_press_scale(craft_button)
	workshop.show()
	_setup_mobile_scrolling()
	_on_viewport_resized()
	_refresh_grid()


func _setup_mobile_scrolling() -> void:
	if _mobile_scroll != null:
		return
	# Both columns share one vertical touch surface. Back stays outside it.
	var column := $Margin/Column as VBoxContainer
	var filter_scroll := $Margin/Column/FilterScroll as ScrollContainer
	var original_scroll := $Margin/Column/Scroll as ScrollContainer
	_mobile_scroll = ScrollContainer.new()
	_mobile_scroll.name = "MobileScroll"
	_mobile_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_mobile_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_mobile_scroll.follow_focus = true
	column.add_child(_mobile_scroll)
	column.move_child(_mobile_scroll, 0)
	_mobile_body = VBoxContainer.new()
	_mobile_body.name = "Content"
	_mobile_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_mobile_body.add_theme_constant_override("separation", 10)
	_mobile_scroll.add_child(_mobile_body)
	for node in [title_label, status_label]:
		node.reparent(_mobile_body)
	var columns := HBoxContainer.new()
	columns.add_theme_constant_override("separation", 20)
	_mobile_body.add_child(columns)
	var equipment := VBoxContainer.new()
	equipment.name = "WorkshopEquipment"
	equipment.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	equipment.size_flags_stretch_ratio = 1.15
	equipment.add_theme_constant_override("separation", 8)
	columns.add_child(equipment)
	for node in [_equipment_heading, filter_scroll, item_grid]:
		node.reparent(equipment)
	_build_workshop_recipe(columns)
	honesty_label.reparent(_mobile_body)
	original_scroll.queue_free()
	item_grid.columns = 1
	craft_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	craft_button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	craft_button.add_theme_color_override("font_disabled_color", Color(0.56, 0.57, 0.55, 0.85))


func _build_workshop_recipe(parent: HBoxContainer) -> void:
	var panel := PanelContainer.new()
	panel.name = "WorkshopRecipe"
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var panel_tex := _load_optional_texture("res://assets/ui/generated/gui/panel_bunker_frame.png")
	var frame: StyleBox
	if panel_tex != null:
		var tex_frame := StyleBoxTexture.new()
		tex_frame.texture = panel_tex
		for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
			tex_frame.set_texture_margin(side, 28.0)
			tex_frame.set_content_margin(side, 16.0)
		tex_frame.modulate_color = Color(1, 1, 1, 0.96)
		frame = tex_frame
	else:
		var flat := StyleBoxFlat.new()
		flat.bg_color = Color(0.08, 0.11, 0.13, 0.92)
		flat.border_color = Color("#68522b")
		flat.set_border_width_all(1)
		flat.set_corner_radius_all(4)
		for side in [SIDE_LEFT, SIDE_TOP, SIDE_RIGHT, SIDE_BOTTOM]:
			flat.set_content_margin(side, 16)
		frame = flat
	panel.add_theme_stylebox_override("panel", frame)
	parent.add_child(panel)
	workshop.reparent(panel)
	(workshop as VBoxContainer).add_theme_constant_override("separation", 8)

	var title_row := HBoxContainer.new()
	title_row.add_theme_constant_override("separation", 12)
	workshop.add_child(title_row)
	workshop.move_child(title_row, 0)
	var icon := _create_item_icon({"itemId": "item.tool.fire-extinguisher"})
	title_row.add_child(icon)
	_recipe_heading = Label.new()
	_recipe_heading.text = "Fire extinguisher"
	_recipe_heading.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	title_row.add_child(_recipe_heading)
	_add_recipe_value("metal", "Metal")
	_add_recipe_value("construction-material", "Building material")
	_workshop_power = Label.new()
	_workshop_power.name = "CraftPowerPreview"
	workshop.add_child(_workshop_power)
	workshop.move_child(craft_button, workshop.get_child_count() - 1)
	workshop.move_child(workshop_status, workshop.get_child_count() - 1)

	var relay_row := HBoxContainer.new()
	relay_row.name = "RelayHeader"
	relay_row.add_theme_constant_override("separation", 10)
	var relay_tex := _load_optional_texture(RELAY_BOOST_ICON)
	if relay_tex != null:
		var relay_icon := TextureRect.new()
		relay_icon.texture = relay_tex
		relay_icon.custom_minimum_size = Vector2(44, 44)
		relay_icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		relay_icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		relay_icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
		relay_row.add_child(relay_icon)
	_relay_heading = Label.new()
	_relay_heading.name = "RelayHeading"
	_relay_heading.text = "Relay boost"
	_relay_heading.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_relay_heading.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	relay_row.add_child(_relay_heading)
	workshop.add_child(relay_row)

	_style_workshop_action_button(craft_button)
	_relay_button = Button.new()
	_relay_button.name = "CraftRelayBoost"
	_relay_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_relay_button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_relay_button.custom_minimum_size = Vector2(48, _mobile_touch_height)
	_relay_button.add_theme_color_override("font_disabled_color", Color(0.56, 0.57, 0.55, 0.85))
	_style_workshop_action_button(_relay_button)
	_relay_button.pressed.connect(_on_craft_relay_pressed)
	Last100PresentationJuice.attach_press_scale(_relay_button)
	workshop.add_child(_relay_button)


func _style_workshop_action_button(button: Button) -> void:
	var tex_paths := {
		"normal": "res://assets/ui/generated/gui/btn_primary_amber.png",
		"hover": "res://assets/ui/generated/gui/btn_primary_amber_hover.png",
		"pressed": "res://assets/ui/generated/gui/btn_primary_amber_pressed.png",
	}
	for state in ["normal", "hover", "pressed"]:
		var tex := _load_optional_texture(tex_paths[state])
		if tex != null:
			var sb := StyleBoxTexture.new()
			sb.texture = tex
			sb.texture_margin_left = 26.0
			sb.texture_margin_top = 16.0
			sb.texture_margin_right = 26.0
			sb.texture_margin_bottom = 16.0
			sb.content_margin_left = 22.0
			sb.content_margin_right = 22.0
			sb.content_margin_top = 8.0
			sb.content_margin_bottom = 8.0
			button.add_theme_stylebox_override(state, sb)
		else:
			var fill := StyleBoxFlat.new()
			fill.bg_color = Color("#d9a854") if state == "normal" else Color("#edbc69") if state == "hover" else Color("#be8c47")
			fill.set_corner_radius_all(4)
			button.add_theme_stylebox_override(state, fill)
	for color_name in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(color_name, Color("#151a1b"))
	button.add_theme_constant_override("outline_size", 0)


func _add_recipe_value(resource: String, description: String) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	workshop.add_child(row)
	var caption := Label.new()
	caption.text = description
	caption.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(caption)
	var value := Label.new()
	row.add_child(value)
	_recipe_values[resource] = value


func _input(event: InputEvent) -> void:
	if _tutorial_help != null and _tutorial_help.is_open():
		return
	if not _offline_workshop_enabled or _mobile_scroll == null or not _mobile_scroll.is_visible_in_tree():
		return
	if event is InputEventScreenTouch:
		var touch := event as InputEventScreenTouch
		if touch.pressed and _scroll_finger < 0 and _mobile_scroll.get_global_rect().has_point(touch.position):
			_scroll_finger = touch.index
			_scroll_start = touch.position
			_scroll_last = touch.position
			_scroll_dragging = false
			_scroll_horizontal = false
			_scroll_filter_dragging = false
		elif not touch.pressed and touch.index == _scroll_finger:
			if _scroll_dragging or _scroll_filter_dragging:
				_mobile_body.propagate_notification(Control.NOTIFICATION_SCROLL_END)
				get_viewport().set_input_as_handled()
			_scroll_finger = -1
	elif event is InputEventScreenDrag:
		var drag := event as InputEventScreenDrag
		if drag.index != _scroll_finger:
			return
		var delta := drag.position - _scroll_start
		if not _scroll_dragging and not _scroll_horizontal and delta.length() >= 12.0:
			if absf(delta.x) > absf(delta.y):
				_scroll_horizontal = true
				var filters := filter_row.get_parent() as ScrollContainer
				if filters.get_global_rect().has_point(_scroll_start):
					_scroll_filter_dragging = true
					_mobile_body.propagate_notification(Control.NOTIFICATION_SCROLL_BEGIN)
			else:
				_scroll_dragging = true
				_mobile_body.propagate_notification(Control.NOTIFICATION_SCROLL_BEGIN)
		if _scroll_dragging:
			_mobile_scroll.scroll_vertical -= int(round(drag.position.y - _scroll_last.y))
			get_viewport().set_input_as_handled()
		elif _scroll_filter_dragging:
			var filters := filter_row.get_parent() as ScrollContainer
			filters.scroll_horizontal -= int(round(drag.position.x - _scroll_last.x))
			get_viewport().set_input_as_handled()
		_scroll_last = drag.position


func _refresh_workshop(message: String = "") -> void:
	if not workshop.visible:
		return
	var reason := Last100RunState._extinguisher_craft_block_reason(_android_inventory)
	craft_button.disabled = reason != ""
	var cost := Last100RunState.EXTINGUISHER_COST
	var metal := Last100RunState.material_amount("metal")
	var building := Last100RunState.material_amount("construction-material")
	for resource in _recipe_values:
		var value := _recipe_values[resource] as Label
		var available := Last100RunState.material_amount(resource)
		var required := int(cost[resource])
		value.text = "%d / %d" % [available, required]
		value.add_theme_color_override("font_color", Color("#b6cba8") if available >= required else Color("#eea477"))
	var show_preview := _android_inventory and not Last100RunState.kernel_materials_synced and not Last100RunState.has_extinguisher_item()
	_workshop_power.visible = show_preview
	if show_preview:
		var power_cost := 0
		for resource in cost:
			if Last100RunState._material_to_survival_chip(str(resource)) == "power":
				power_cost += maxi(0, int(cost[resource]))
		var power := int(Last100RunState.get_survival_chips().get("power", 0))
		_workshop_power.text = "Power %d → %d" % [power, maxi(0, power - power_cost)]
	var next := ""
	if message != "":
		next = message
	elif Last100RunState.kernel_materials_synced:
		next = reason
	elif Last100RunState.has_extinguisher_item():
		next = "Fire active: return to the bunker → Incident to use the extinguisher." if Last100RunState.has_room_fire() else "Extinguisher ready · Keep it in reserve for a fire."
	elif not Last100RunState.has_built_room(Last100RunState.WORKSHOP_ROOM_ID):
		next = "Next: build the Workshop under Expand in the bunker."
	elif _android_inventory and bool(Last100RunState.room_devices.get("devices", {}).get("device.workshop-bench", {}).get("onFire", false)):
		next = reason
	elif reason != "":
		var missing: PackedStringArray = []
		if metal < int(cost["metal"]):
			missing.append("%d metal" % (int(cost["metal"]) - metal))
		if building < int(cost["construction-material"]):
			missing.append("%d building material" % (int(cost["construction-material"]) - building))
		next = "Missing %s. Gather materials in Ruin Crawl." % " and ".join(missing)
	else:
		next = "Fire active: Craft the extinguisher, then return to the bunker → Incident." if Last100RunState.has_room_fire() else "Next: Craft an extinguisher to keep in reserve for a fire."
	workshop_status.text = next
	if not _starter_notice.is_empty():
		workshop_status.text += "\n" + _starter_notice
	workshop_status.visible = true
	if _relay_button:
		var elec := Last100RunState.material_amount("electronics")
		var relay_reason := Last100RunState._relay_boost_block_reason(_android_inventory)
		_relay_button.disabled = relay_reason != ""
		_relay_button.text = "Relay boost · 1 elec (%d) + 1 metal (%d) → +10 power, +6 morale" % [elec, metal]
		_relay_button.tooltip_text = relay_reason if relay_reason != "" else "Convert scavenged electronics and metal into emergency bunker power and morale."


func _on_craft_extinguisher_pressed() -> void:
	var result := Last100RunState.craft_fire_extinguisher()
	if not result.get("ok", false):
		var reason := Last100RunState._extinguisher_craft_block_reason(_android_inventory)
		_refresh_workshop("" if reason != "" else str(result.get("reason", "Crafting failed.")))
		return
	_filter_category = "tools"
	for button in _chip_buttons:
		button.set_pressed_no_signal(button.text == "Tools")
	_refresh_grid()
	_refresh_workshop("Extinguisher crafted. Fire active: return to the bunker → Incident." if Last100RunState.has_room_fire() else "Extinguisher crafted · Keep it in reserve for a fire.")


func _on_craft_relay_pressed() -> void:
	var result := Last100RunState.craft_relay_boost()
	if not result.get("ok", false):
		_refresh_workshop(str(result.get("reason", "Relay boost failed.")))
		return
	_refresh_grid()
	_refresh_workshop("Relay boost online: +%d power and +%d morale." % [
		int(result.get("powerAdded", Last100RunState.RELAY_BOOST_POWER)),
		roundi(float(result.get("moraleAdded", Last100RunState.RELAY_BOOST_MORALE))),
	])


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
		honesty_label.text = "Offline inventory · saved on this device" if _offline_workshop_enabled else text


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
		_offline_workshop_enabled
		or Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if _offline_workshop_enabled:
		item_grid.columns = 1
	elif phone or width < 1100.0:
		item_grid.columns = 2 if width >= 720.0 else 1
	else:
		item_grid.columns = 3
	if _offline_workshop_enabled:
		var physical_height := maxi(1, get_window().size.y)
		var ratio := size.y / float(physical_height)
		var target_height := maxi(64, ceili(48.0 * ratio))
		var font_size := maxi(18, ceili(15.0 * ratio))
		var changed := _mobile_touch_height != target_height or _mobile_font_size != font_size
		_mobile_touch_height = target_height
		_mobile_font_size = font_size
		var workshop_buttons := _chip_buttons + [craft_button, close_button]
		if _relay_button:
			workshop_buttons.append(_relay_button)
		for button in workshop_buttons:
			button.custom_minimum_size = Vector2(target_height, target_height)
			button.add_theme_font_size_override("font_size", font_size)
		for label in [title_label, status_label, workshop_status, _equipment_heading, honesty_label]:
			if label:
				label.add_theme_font_size_override("font_size", font_size)
		_recipe_heading.add_theme_font_size_override("font_size", font_size + 5)
		if _relay_heading:
			_relay_heading.add_theme_font_size_override("font_size", font_size + 2)
		_workshop_power.add_theme_font_size_override("font_size", font_size)
		for value in _recipe_values.values():
			value.add_theme_font_size_override("font_size", font_size)
			var caption: Label = value.get_parent().get_child(0)
			caption.add_theme_font_size_override("font_size", font_size)
		if changed and is_inside_tree():
			_refresh_grid()
	elif close_button:
		close_button.custom_minimum_size = Vector2(48, 64) if phone else Last100ThemeTokens.TOUCH_ACTION_SIZE


func _load_optional_texture(path: String) -> Texture2D:
	if ResourceLoader.exists(path, "Texture2D"):
		var res := load(path)
		if res is Texture2D:
			return res as Texture2D
	if FileAccess.file_exists(path):
		var img := Image.load_from_file(path)
		if img != null and not img.is_empty():
			return ImageTexture.create_from_image(img)
	return null


func _install_backdrop_art() -> void:
	var margin := get_node_or_null("Margin") as Control
	if margin == null:
		return
	var tex := _load_optional_texture(WORKSHOP_BG_ART)
	if tex == null:
		return
	var margin_index := margin.get_index()
	var bg := TextureRect.new()
	bg.name = "WorkshopBgArt"
	bg.texture = tex
	bg.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	bg.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)
	move_child(bg, margin_index)
	var scrim := ColorRect.new()
	scrim.name = "WorkshopBgScrim"
	scrim.color = Color(0.04, 0.06, 0.07, 0.78)
	scrim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(scrim)
	move_child(scrim, margin_index + 1)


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
		item_grid.remove_child(child)
		child.queue_free()
	_refresh_workshop()
	## Prefer camelCase alias (JSON / docs); getter shares the same array.
	var instances: Array = Last100RunState.itemInstances.duplicate()
	if _offline_workshop_enabled:
		# Keep the Incident's fire tool visible before general equipment.
		for index in range(instances.size()):
			if instances[index] is Dictionary and str(instances[index].get("itemId", "")) == Last100RunState.EXTINGUISHER_ITEM_ID:
				instances.push_front(instances.pop_at(index))
				break
	var shown: int = 0
	for entry in instances:
		if typeof(entry) != TYPE_DICTIONARY:
			continue
		var item: Dictionary = entry
		var category := _display_item_category(item)
		if _filter_category != "" and category != _filter_category:
			continue
		item_grid.add_child(_make_card(item))
		shown += 1
	if shown == 0:
		item_grid.add_child(_make_empty_state())
	if _offline_workshop_enabled and _equipment_heading:
		_equipment_heading.text = "Equipment & stored items · %d shown" % shown
	if status_label:
		if _offline_workshop_enabled:
			status_label.text = "Materials · " + _offline_material_summary()
			if _last_use_line != "":
				status_label.text += "\n" + _last_use_line
			return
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


func _offline_material_summary() -> String:
	var names := {"construction-material": "building material", "spare-parts": "spare parts"}
	var bits: PackedStringArray = []
	for key in Last100RunState.MATERIAL_KEYS:
		var amount := Last100RunState.material_amount(str(key))
		if amount > 0:
			bits.append("%s %d" % [str(names.get(key, str(key))), amount])
	return " · ".join(bits) if not bits.is_empty() else "No materials in stock"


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
	label.text = "No items in this filter. Search the ruins for supplies." if _offline_workshop_enabled else "No conditioned loot in this filter. Scavenge ruins to fill the bag."
	label.add_theme_color_override("font_color", Last100ThemeTokens.MUTED)
	label.add_theme_font_size_override("font_size", _mobile_font_size if _offline_workshop_enabled else 13)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	panel.add_child(label)
	return panel


func _make_card(item: Dictionary) -> Control:
	var border_color: Color = CONDITION_BORDERS.get(
		str(item.get("conditionId", "good")),
		CONDITION_BORDERS["good"],
	) as Color

	var panel := PanelContainer.new()
	if _offline_workshop_enabled:
		panel.set_meta("item_id", str(item.get("itemId", "")))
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

	var icon := _create_item_icon(item)
	icon_frame.add_child(icon)

	var col := VBoxContainer.new()
	col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	col.add_theme_constant_override("separation", 3)
	row.add_child(col)

	var name_label := Label.new()
	name_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	name_label.text = str(item.get("name", "Unknown"))
	name_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	name_label.add_theme_font_size_override("font_size", _mobile_font_size if _offline_workshop_enabled else 15)
	name_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	col.add_child(name_label)

	var condition_label := Label.new()
	condition_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	var condition := str(item.get("conditionLabel", item.get("conditionId", "?")))
	var category := _display_item_category(item)
	condition_label.text = "%s · %s" % [condition, category] if not category.is_empty() else condition
	condition_label.add_theme_color_override("font_color", border_color)
	condition_label.add_theme_font_size_override("font_size", _mobile_font_size if _offline_workshop_enabled else 12)
	col.add_child(condition_label)

	var stats_text := _format_stats(item.get("stats", {}))
	if not stats_text.is_empty():
		var stats_label := Label.new()
		stats_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		stats_label.text = stats_text
		stats_label.add_theme_color_override("font_color", Last100ThemeTokens.MUTED)
		stats_label.add_theme_font_size_override("font_size", _mobile_font_size if _offline_workshop_enabled else 12)
		stats_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		col.add_child(stats_label)

	var trade_label := Label.new()
	trade_label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	trade_label.text = "Trade value %s" % str(item.get("tradeValue", 0))
	trade_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD)
	trade_label.add_theme_font_size_override("font_size", _mobile_font_size if _offline_workshop_enabled else 13)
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
		use_button.custom_minimum_size = Vector2(48, _mobile_touch_height if _offline_workshop_enabled else 44)
		if _offline_workshop_enabled:
			use_button.add_theme_font_size_override("font_size", _mobile_font_size)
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
		return ""
	var stats: Dictionary = stats_raw
	var parts: PackedStringArray = []
	for key in stats.keys():
		var key_str := str(key)
		var label: String = str(STAT_LABELS.get(key_str, key_str.capitalize()))
		parts.append("%s %s" % [label, _format_stat_value(stats[key])])
	return " · ".join(parts)


func _format_stat_value(value: Variant) -> String:
	if value is int:
		return str(value)
	if value is float:
		var num := float(value)
		if num == floorf(num):
			return str(int(num))
		return "%.1f" % num
	return str(value)


func _create_item_icon(item: Dictionary, allow_generated: bool = true) -> TextureRect:
	var icon := TextureRect.new()
	icon.custom_minimum_size = Vector2(64, 64)
	icon.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	icon.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	icon.mouse_filter = Control.MOUSE_FILTER_IGNORE
	icon.texture = _load_item_icon(item, allow_generated)
	if icon.texture == null:
		match str(item.get("itemId", "")):
			Last100RunState.EXTINGUISHER_ITEM_ID:
				icon.name = "ExtinguisherFallbackIcon"
				icon.draw.connect(_draw_extinguisher_icon.bind(icon))
			"item.tool.crowbar":
				icon.name = "CrowbarFallbackIcon"
				icon.draw.connect(_draw_crowbar_icon.bind(icon))
			"item.materials.scrap-bundle":
				icon.name = "ScrapFallbackIcon"
				icon.draw.connect(_draw_scrap_icon.bind(icon))
	return icon


# Own vector drawing: red cylinder, white label, dark hose and handle.
func _draw_extinguisher_icon(icon: TextureRect) -> void:
	var scale := minf(icon.size.x, icon.size.y) / 64.0
	var origin := (icon.size - Vector2(64, 64) * scale) * 0.5
	icon.draw_set_transform(origin, 0.0, Vector2(scale, scale))
	icon.draw_rect(Rect2(21, 20, 25, 38), Color("a92424"))
	icon.draw_rect(Rect2(24, 17, 19, 5), Color("d74a37"))
	icon.draw_rect(Rect2(24, 32, 19, 12), Color("f1e6c6"))
	icon.draw_rect(Rect2(27, 35, 13, 3), Color("b02b28"))
	icon.draw_rect(Rect2(29, 11, 9, 7), Color("c4c6b7"))
	icon.draw_line(Vector2(24, 10), Vector2(43, 10), Color("e4be72"), 4.0)
	icon.draw_line(Vector2(42, 13), Vector2(51, 18), Color("d1d6cb"), 3.0)
	icon.draw_line(Vector2(50, 18), Vector2(50, 37), Color("d1d6cb"), 3.0)
	icon.draw_set_transform(Vector2.ZERO)


# Own vector fallback for the missing crowbar sprite: a hooked steel lever.
func _draw_crowbar_icon(icon: TextureRect) -> void:
	var scale := minf(icon.size.x, icon.size.y) / 64.0
	var origin := (icon.size - Vector2(64, 64) * scale) * 0.5
	icon.draw_set_transform(origin, 0.0, Vector2(scale, scale))
	var dark := Color("293638")
	var steel := Color("bac6be")
	icon.draw_polyline(PackedVector2Array([Vector2(12, 19), Vector2(13, 12), Vector2(21, 10), Vector2(27, 16), Vector2(22, 21), Vector2(17, 16)]), dark, 9.0, true)
	icon.draw_polyline(PackedVector2Array([Vector2(12, 19), Vector2(13, 12), Vector2(21, 10), Vector2(27, 16), Vector2(22, 21), Vector2(17, 16)]), steel, 5.0, true)
	icon.draw_line(Vector2(24, 19), Vector2(51, 52), dark, 10.0, true)
	icon.draw_line(Vector2(24, 19), Vector2(51, 52), steel, 6.0, true)
	icon.draw_line(Vector2(48, 49), Vector2(54, 55), Color("ddbe7a"), 4.0, true)
	icon.draw_set_transform(Vector2.ZERO)


# Own vector fallback: overlapping jagged scrap pieces, distinct from tools.
func _draw_scrap_icon(icon: TextureRect) -> void:
	var scale := minf(icon.size.x, icon.size.y) / 64.0
	var origin := (icon.size - Vector2(64, 64) * scale) * 0.5
	icon.draw_set_transform(origin, 0.0, Vector2(scale, scale))
	icon.draw_colored_polygon(PackedVector2Array([Vector2(8, 41), Vector2(14, 24), Vector2(28, 29), Vector2(34, 20), Vector2(52, 26), Vector2(57, 48), Vector2(44, 54), Vector2(24, 51)]), Color("576e6b"))
	icon.draw_colored_polygon(PackedVector2Array([Vector2(17, 38), Vector2(25, 16), Vector2(39, 19), Vector2(36, 36), Vector2(48, 42), Vector2(37, 50)]), Color("b9c9b9"))
	icon.draw_line(Vector2(14, 45), Vector2(48, 34), Color("d0a860"), 4.0, true)
	icon.draw_line(Vector2(18, 50), Vector2(52, 39), Color("d0a860"), 4.0, true)
	icon.draw_set_transform(Vector2.ZERO)


func _load_item_icon(item: Dictionary, allow_generated: bool = true) -> Texture2D:
	var item_id := str(item.get("itemId", ""))
	if allow_generated and GENERATED_ITEM_ICONS.has(item_id):
		var path := GENERATED_ITEM_ICON_ROOT + str(GENERATED_ITEM_ICONS[item_id])
		if ResourceLoader.exists(path, "Texture2D"):
			var icon := load(path) as Texture2D
			if icon:
				return icon
	if item_id == Last100RunState.EXTINGUISHER_ITEM_ID:
		# Its legacy sprite points to a ratchet; use the drawn extinguisher instead.
		return null
	var icon := _load_sprite(str(item.get("sprite", "")), str(item.get("spriteBase", "")))
	if icon == null and item_id == "item.gear.filter-mask":
		# Existing CC0 gas-mask art is a visual stand-in; the item ID stays unchanged.
		icon = _load_sprite("", "gear/gas_mask.png")
	return icon


func _display_item_category(item: Dictionary) -> String:
	var explicit := str(item.get("category", ""))
	if not explicit.is_empty():
		return explicit
	return str(RUIN_REWARD_CATEGORIES.get(str(item.get("itemId", "")), ""))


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
	if _tutorial_help != null:
		_tutorial_help.dismiss()
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "inventory.close")
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
