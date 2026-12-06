extends Control
## godot-presentation bay expand panel.
## Spend looted materials to light dim expandable bays.
## Costs match content/rooms.json build.materials.
## Desktop uses the live sidecar's materials and built rooms when available.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const RUN_STATE_SCRIPT := "res://scripts/run_state.gd"
const RUN_STATE_PATH := "user://last100_run_state.json"
const CONTINUE_LABEL := "← Bunker"
const CONTINUE_TIP := "Return to the bunker cutaway."
const HONESTY_TIP := "The desktop host verifies build costs and returns the updated bag and rooms. Offline demo builds use presentation state."
const LOCAL_ATTRACTION_BUMP := 1.0
const FLOOR_PROJECT_ID := "infrastructure.floor-expansion"
const FLOOR_PROJECT_COST := {"metal": 2, "wood": 2, "construction-material": 4}
const ANDROID_WORKSHOP_COST := {"metal": 3, "wood": 2, "construction-material": 4}
const ANDROID_HYDROPONICS_COST := {"metal": 3, "wood": 2, "construction-material": 4}

## Expandable bays from content/rooms.json (startingPresent false, Slice A cutaway).
const EXPANDABLE_ROOM_IDS := [
	"room.storage",
	"room.workshop",
	"room.canteen",
	"room.hydroponics",
	"room.clinic",
	"room.security",
]

## Embedded costs mirror content/rooms.json build.materials when the pack path is missing.
const EMBEDDED_ROOMS := [
	{"id": "room.storage", "name": "Storage", "materials": {"wood": 8, "construction-material": 8}},
	{"id": "room.workshop", "name": "Workshop", "materials": {"metal": 16, "wood": 6, "construction-material": 8}},
	{"id": "room.canteen", "name": "Canteen", "materials": {"metal": 6, "wood": 8, "construction-material": 8}},
	{"id": "room.hydroponics", "name": "Hydroponics", "materials": {"metal": 8, "sand": 6, "construction-material": 10}},
	{"id": "room.clinic", "name": "Clinic", "materials": {"metal": 6, "construction-material": 10}},
	{"id": "room.security", "name": "Security", "materials": {"metal": 14, "construction-material": 8}},
]

## Demo bag when no Last100RunState / saved bag yet — enough to build a few bays.
const DEMO_MATERIALS := {
	"metal": 40,
	"wood": 24,
	"sand": 12,
	"construction-material": 40,
	"spare-parts": 8,
	"food": 10,
	"fuel": 8,
	"ammunition": 4,
	"electronics": 4,
}

const LOOT_ICONS := "res://assets/loot/items/"
const FALLBACK_ICON := "res://assets/ui/icons/icon_scrap.png"
const ROOM_ART := {
	"room.dormitory": "res://assets/bunker/rooms/dormitory-base.png",
	"room.generator": "res://assets/bunker/rooms/generator-base.png",
	"room.water-treatment": "res://assets/bunker/rooms/water-treatment-base.png",
	"room.ventilation": "res://assets/bunker/rooms/ventilation-base.png",
	"room.storage": "res://assets/bunker/rooms/storage-base.png",
	"room.workshop": "res://assets/bunker/rooms/workshop-base.png",
	"room.canteen": "res://assets/bunker/rooms/canteen-base.png",
	"room.hydroponics": "res://assets/bunker/rooms/hydroponics-base.png",
	"room.clinic": "res://assets/bunker/rooms/clinic-base.png",
	"room.security": "res://assets/bunker/rooms/security-base.png",
	"room.classroom": "res://assets/bunker/rooms/classroom-base.png",
}
const CATALOG_DETAILS := {
	FLOOR_PROJECT_ID: ["Build stairs to open another bunker level. Existing rooms stay available.", "Infrastructure · stairs", "tools/pipe_wrench.png", "Open another level"],
	"room.dormitory": ["Crew quarters and bed capacity for bunker residents.", "Upper deck · Bay 1 (Starter)", "food/ration_brick.png", "Resident beds"],
	"room.generator": ["Converts fuel into bunker electrical power.", "Lower deck · Bay 1 (Starter)", "electronics/relay_board.png", "Power generation"],
	"room.water-treatment": ["Purifies groundwater for daily bunker supply.", "Lower deck · Bay 2 (Starter)", "tools/pipe_wrench.png", "Water supply"],
	"room.ventilation": ["Scrubs bunker air and maintains oxygen reserves.", "Lower deck · Bay 3 (Starter)", "electronics/relay_board.png", "Air supply"],
	"room.storage": ["Stores bunker supplies for later use.", "Lower deck · Bay 4", "materials/glass_crate.png", "Store supplies"],
	"room.workshop": ["Craft gear and repair equipment.", "Lower deck · Bay 5", "tools/pipe_wrench.png", "Crafting and repairs"],
	"room.canteen": ["A place for the crew to prepare and share meals.", "Upper deck · Bay 2", "food/ration_brick.png", "Crew meals"],
	"room.hydroponics": ["Grow food for the bunker.", "Upper deck · Bay 3", "food/vitamin_paste.png", "Food production"],
	"room.clinic": ["A treatment room for injured residents.", "Upper deck · Bay 4", "medicine/bandage_roll.png", "Medical treatment"],
	"room.security": ["A post for keeping watch and preparing the bunker’s defense.", "Upper deck · Bay 5", "weapons/door_shield_ram.png", "Bunker defense"],
	"room.classroom": ["Train residents in Electrical with an expert instructor.", "Upper deck · East annex", "electronics/relay_board.png", "Electrical training"],
}
# Rows match the fixed slots in the cutaway, left to right on each deck.
const BAY_MAP := [
	["room.dormitory", "Dorm"], ["room.canteen", "Mess"], ["room.hydroponics", "Grow"],
	["room.clinic", "Clinic"], ["room.security", "Guard"], ["room.classroom", "Class"],
	["room.generator", "Power"], ["room.water-treatment", "Water"], ["room.ventilation", "Air"],
	["room.storage", "Store"], ["room.workshop", "Shop"], ["", ""],
]
const STARTER_BAYS := ["room.dormitory", "room.generator", "room.water-treatment", "room.ventilation"]

@onready var title_label: Label = $Center/Panel/Margin/Column/ExpandHeader/Title
@onready var bag_label: Label = $Center/Panel/Margin/Column/ExpandHeader/BagSummary
@onready var room_column: VBoxContainer = %Rooms
@onready var confirm_button: Button = %ConfirmBuild
@onready var selected_icon: TextureRect = %SelectedIcon
@onready var selected_name: Label = %SelectedName
@onready var selected_function: Label = %SelectedFunction
@onready var selected_cost: Label = %SelectedCost
@onready var bay_map: GridContainer = %BayMap
@onready var room_scroll: ScrollContainer = %RoomsScroll
@onready var room_preview: TextureRect = %RoomPreview
@onready var plan_caption: Label = %PlanCaption
@onready var status_label: Label = $Center/Panel/Margin/Column/Status
@onready var continue_button: Button = %ContinueButton
@onready var honesty_label: Label = $Center/Panel/Margin/Column/Honesty
@onready var panel: PanelContainer = $Center/Panel

var _android_economy := OS.has_feature("android")
var _rooms: Array = []
var _local_bag: Dictionary = {}
var _use_run_state: bool = false
var _sidecar: Last100HostSidecarClient
var _checking_host: bool = false
var _host_required: bool = false
var _host_snapshot: Dictionary = {}
var _host_bunker_id := ""
var _host_session_epoch := ""
var _host_identity_changed := false
var _host_unconfirmed := false
var _pending_room_id: String = ""
var _pending_action: String = ""
var _last_applied_to_kernel: bool = false
var _selected_room_id := ""
var _floor_built_this_session := false
var _icons: Dictionary = {}


func _ready() -> void:
	_disable_auto_translate()
	confirm_button.pressed.connect(_confirm_selected)
	Last100PresentationJuice.attach_press_scale(confirm_button)
	if continue_button:
		continue_button.text = CONTINUE_LABEL
		continue_button.tooltip_text = CONTINUE_TIP
		continue_button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE
		if not continue_button.pressed.is_connected(_on_continue_pressed):
			continue_button.pressed.connect(_on_continue_pressed)
		Last100PresentationJuice.attach_press_scale(continue_button)
	if honesty_label:
		honesty_label.text = "Offline construction"
		honesty_label.tooltip_text = HONESTY_TIP
	if title_label:
		title_label.text = "Expand"
		title_label.tooltip_text = HONESTY_TIP
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "ExpandSidecarClient"
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	_rooms = _load_expandable_rooms()
	_use_run_state = _run_state_available()
	_checking_host = true
	add_child(_sidecar)
	if _checking_host and status_label:
		status_label.text = "Checking desktop host materials…"
	_refresh()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_for_viewport):
		viewport.size_changed.connect(_layout_for_viewport)
	bay_map.resized.connect(_layout_bay_map)
	_layout_for_viewport()
	if panel:
		call_deferred("_open_panel_juice")


func _open_panel_juice() -> void:
	if panel:
		Last100PresentationJuice.play_panel_open(panel)


func _layout_for_viewport() -> void:
	var size: Vector2 = get_viewport().get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		size = Vector2(1280.0, 720.0)
	var width := minf(1360.0, size.x - 28.0)
	panel.custom_minimum_size = Vector2(width, minf(660.0, size.y - 28.0))
	room_scroll.custom_minimum_size.x = clampf(width * 0.24, 132.0, 300.0)
	var pixel_ratio := _logical_pixels_per_physical_pixel()
	var touch_height := maxf(48.0, ceilf(48.0 * pixel_ratio))
	for action in [confirm_button, continue_button]:
		action.custom_minimum_size = Vector2(touch_height, touch_height)
		action.add_theme_font_size_override("font_size", maxi(18, ceili(14.0 * pixel_ratio)))
	for room in room_column.get_children():
		if room is Button:
			_size_room_row(room)
	for label in [selected_function, bag_label, status_label, plan_caption]:
		label.add_theme_font_size_override("font_size", maxi(18, ceili(14.0 * pixel_ratio)))
	selected_cost.add_theme_font_size_override("font_size", maxi(18, ceili(12.5 * pixel_ratio)))
	selected_name.add_theme_font_size_override("font_size", maxi(23, ceili(19.0 * pixel_ratio)))
	_layout_bay_map()


func _logical_pixels_per_physical_pixel() -> float:
	var viewport := get_viewport()
	if viewport != get_window():
		return 1.0
	return viewport.get_visible_rect().size.y / maxf(float(get_window().size.y), 1.0)


func _disable_auto_translate() -> void:
	for node in [title_label, bag_label, status_label, continue_button, honesty_label]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _run_state_available() -> bool:
	return ClassDB.class_exists("Last100RunState") or ResourceLoader.exists(RUN_STATE_SCRIPT)


func _bootstrap_bag() -> void:
	if _use_run_state:
		Last100RunState.ensure_loaded()
		if not _android_economy and _bag_total(Last100RunState.materials) <= 0:
			for key in DEMO_MATERIALS.keys():
				Last100RunState.add_material(str(key), int(DEMO_MATERIALS[key]))
			Last100RunState.save()
		return
	_local_bag = _load_local_bag()


func _load_expandable_rooms() -> Array:
	var out: Array = _rooms_from_pack()
	if out.is_empty():
		for entry in EMBEDDED_ROOMS:
			out.append((entry as Dictionary).duplicate(true))
	if _android_economy:
		for room in out:
			match room.get("id"):
				"room.workshop": room["materials"] = ANDROID_WORKSHOP_COST.duplicate()
				"room.hydroponics": room["materials"] = ANDROID_HYDROPONICS_COST.duplicate()
	return out


func _rooms_from_pack() -> Array:
	# Prefer content/rooms.json beside the godot project (desktop). Android uses embedded.
	var candidates: Array[String] = [
		ProjectSettings.globalize_path("res://").path_join("../content/rooms.json"),
	]
	for path in candidates:
		var parsed: Variant = _read_json(path)
		if not (parsed is Dictionary):
			continue
		var raw_rooms: Variant = (parsed as Dictionary).get("rooms", [])
		if not (raw_rooms is Array):
			continue
		var out: Array = []
		for item in raw_rooms:
			if not (item is Dictionary):
				continue
			var room: Dictionary = item as Dictionary
			var room_id: String = str(room.get("id", ""))
			if not EXPANDABLE_ROOM_IDS.has(room_id):
				continue
			var build: Variant = room.get("build", {})
			var materials: Dictionary = {}
			if build is Dictionary:
				var mats: Variant = (build as Dictionary).get("materials", {})
				if mats is Dictionary:
					materials = (mats as Dictionary).duplicate(true)
			out.append({
				"id": room_id,
				"name": str(room.get("name", room_id)),
				"materials": materials,
			})
		if not out.is_empty():
			return out
	return []


func _materials_bag() -> Dictionary:
	if _host_required or _checking_host:
		return _host_snapshot.get("materials", {})
	if _use_run_state:
		Last100RunState.ensure_loaded()
		return Last100RunState.materials.duplicate(true)
	return _local_bag.duplicate(true)


func _built_room_ids() -> Array:
	if _host_required or _checking_host:
		return _host_snapshot.get("builtRoomIds", [])
	if _use_run_state:
		Last100RunState.ensure_loaded()
		return Last100RunState.builtRoomIds.duplicate()
	var saved: Dictionary = _read_run_state_file()
	var built: Variant = saved.get("builtRoomIds", saved.get("built_room_ids", []))
	if built is Array:
		return (built as Array).duplicate()
	return []


func _load_local_bag() -> Dictionary:
	var saved: Dictionary = _read_run_state_file()
	var mats: Variant = saved.get("materials", {})
	if mats is Dictionary and _bag_total(mats as Dictionary) > 0:
		return _normalize_bag(mats as Dictionary)
	return {} if _android_economy else DEMO_MATERIALS.duplicate(true)


func _normalize_bag(raw: Dictionary) -> Dictionary:
	var out: Dictionary = {} if _android_economy else DEMO_MATERIALS.duplicate(true)
	for key in raw.keys():
		out[str(key)] = int(raw[key])
	return out


func _bag_total(bag: Dictionary) -> int:
	var total: int = 0
	for key in bag.keys():
		total += int(bag[key])
	return total


func _read_run_state_file() -> Dictionary:
	var parsed: Variant = _read_json(RUN_STATE_PATH)
	if parsed is Dictionary:
		return parsed as Dictionary
	return {}


func _read_json(path: String) -> Variant:
	if path == "" or not FileAccess.file_exists(path):
		return null
	var file := FileAccess.open(path, FileAccess.READ)
	if file == null:
		return null
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	return parsed


func _refresh() -> void:
	if continue_button:
		continue_button.disabled = _pending_room_id != ""
	_refresh_bag_summary()
	_rebuild_room_rows()
	_refresh_selection()
	_refresh_honesty()


func _refresh_honesty() -> void:
	if honesty_label == null:
		return
	if _pending_room_id != "":
		honesty_label.text = "Waiting for host build confirmation…"
	elif _checking_host:
		honesty_label.text = "Checking desktop host"
	elif _last_applied_to_kernel:
		honesty_label.text = "Confirmed by the desktop host"
	elif _host_required:
		honesty_label.text = "Desktop host" if _sidecar.connected else "Desktop host disconnected"
	else:
		honesty_label.text = "Offline construction"
	honesty_label.tooltip_text = HONESTY_TIP


func _refresh_bag_summary() -> void:
	if bag_label == null:
		return
	var bag: Dictionary = _materials_bag()
	var parts: PackedStringArray = PackedStringArray()
	for key in ["metal", "wood", "sand", "construction-material", "spare-parts"]:
		parts.append("%s %s" % [_material_name(key), int(bag.get(key, 0))])
	bag_label.text = "Stock   %s" % ["   ·   ".join(parts)]
	bag_label.tooltip_text = HONESTY_TIP


func _rebuild_room_rows() -> void:
	var scroll_position := room_scroll.scroll_vertical
	for child in room_column.get_children():
		room_column.remove_child(child)
		child.queue_free()
	var built := _built_room_ids()
	var available_rooms := _rooms.duplicate()
	if _floor_project_available():
		available_rooms.push_front(_floor_project())
	var classroom := _classroom_room()
	if not classroom.is_empty():
		available_rooms.append(classroom)
	for room: Dictionary in available_rooms:
		var rid := str(room["id"])
		if not built.has(rid) or _can_upgrade_support(rid):
			room_column.add_child(_make_room_row(room))
	if room_column.get_child_count() == 0:
		var empty := Label.new()
		empty.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		empty.text = "All available bays have been built."
		room_column.add_child(empty)
	room_scroll.set_deferred("scroll_vertical", scroll_position)


func _make_room_row(room: Dictionary) -> Button:
	var room_id: String = room["id"]
	var button := Button.new()
	_size_room_row(button)
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.text = "%s\n%s" % [str(room.get("name", room_id)), CATALOG_DETAILS[room_id][3]]
	if _can_upgrade_host_room(room_id):
		var host_entry := _host_room_upgrade(room_id)
		button.text = "%s\nUpgrade %d / %d" % [str(room.get("name", room_id)), int(host_entry.get("level", 0)), int(host_entry.get("maxLevel", 3))]
	elif _can_upgrade_support(room_id):
		button.text = "%s\nUpgrade %d / 3" % [str(room.get("name", room_id)), Last100RunState.support_room_level(room_id)]
	button.icon = _room_icon(room_id)
	button.add_theme_constant_override("icon_max_width", 32)
	button.alignment = HORIZONTAL_ALIGNMENT_LEFT
	button.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	button.tooltip_text = CATALOG_DETAILS[room_id][0]
	button.toggle_mode = true
	button.set_meta("room_id", room_id)
	button.pressed.connect(_select_room.bind(room_id))
	return button


func _size_room_row(button: Button) -> void:
	var pixel_ratio := _logical_pixels_per_physical_pixel()
	var touch := ceilf(48.0 * pixel_ratio)
	button.custom_minimum_size = Vector2(maxf(48.0, touch), maxf(58.0, touch))
	button.add_theme_font_size_override("font_size", maxi(18, ceili(13.0 * pixel_ratio)))


func _room_icon(room_id: String) -> Texture2D:
	if _icons.has(room_id):
		return _icons[room_id]
	var icon_path := LOOT_ICONS + str(CATALOG_DETAILS[room_id][2])
	var icon: Texture2D
	if ResourceLoader.exists(icon_path):
		icon = ResourceLoader.load(icon_path) as Texture2D
	if icon == null and ResourceLoader.exists(FALLBACK_ICON):
		icon = ResourceLoader.load(FALLBACK_ICON) as Texture2D
	_icons[room_id] = icon
	return icon


func _host_room_upgrade(room_id: String) -> Dictionary:
	if not _host_required or _checking_host or _host_snapshot.get("live") != true:
		return {}
	var raw_upgrades: Variant = _host_snapshot.get("roomUpgrades", null)
	if not (raw_upgrades is Dictionary):
		return {}
	var by_room: Variant = (raw_upgrades as Dictionary).get("byRoomId", null)
	if not (by_room is Dictionary):
		return {}
	var entry: Variant = (by_room as Dictionary).get(room_id, null)
	return entry as Dictionary if entry is Dictionary else {}


func _can_upgrade_host_room(room_id: String) -> bool:
	var entry := _host_room_upgrade(room_id)
	if entry.is_empty() or entry.get("built") != true:
		return false
	return STARTER_BAYS.has(room_id) or _built_room_ids().has(room_id)


func _can_upgrade_support(room_id: String) -> bool:
	return _android_economy and _use_run_state and not _host_required and not _checking_host and room_id in Last100RunState.SUPPORT_ROOMS and _built_room_ids().has(room_id)


func _can_upgrade_any(room_id: String) -> bool:
	return _can_upgrade_host_room(room_id) or _can_upgrade_support(room_id)


func _host_upgrade_description(entry: Dictionary) -> String:
	var level := int(entry.get("level", 0))
	var max_level := int(entry.get("maxLevel", 3))
	var effect_raw: Variant = entry.get("effect", {})
	var effect: Dictionary = effect_raw as Dictionary if effect_raw is Dictionary else {}
	var kind := str(effect.get("kind", ""))
	var header := "Level %d / %d" % [level, max_level]
	match kind:
		"dormitory-capacity":
			var cap := int(effect.get("capacity", 4))
			if level < max_level and effect.get("nextCapacity") != null:
				return "%s · Beds: %d → %d residents" % [header, cap, int(effect.get("nextCapacity", cap))]
			return "%s · Beds: %d residents (max)" % [header, cap]
		"supply-station":
			var slots := int(effect.get("slots", 1))
			if level < max_level and effect.get("nextSlots") != null:
				return "%s · Worker slots: %d → %d" % [header, slots, int(effect.get("nextSlots", slots))]
			return "%s · Worker slots: %d (max)" % [header, slots]
		"supply-output":
			var out := int(effect.get("output", 8))
			if level < max_level and effect.get("nextOutput") != null:
				return "%s · Output: %d → %d %s" % [header, out, int(effect.get("nextOutput", out)), str(effect.get("resource", "air"))]
			return "%s · Output: %d %s (max)" % [header, out, str(effect.get("resource", "air"))]
		"generator-output":
			var pout := int(effect.get("output", 1))
			if level < max_level and effect.get("nextOutput") != null:
				return "%s · Generator run: +%d → +%d power" % [header, pout, int(effect.get("nextOutput", pout))]
			return "%s · Generator run: +%d power (max)" % [header, pout]
		"support-resource":
			var res_name := _material_name(str(effect.get("resource", "supplies"))).to_lower()
			var cur := int(effect.get("dailyBonus", 0))
			if level < max_level and effect.get("nextDailyBonus") != null:
				return "%s · Daily bonus: +%d → +%d %s" % [header, cur, int(effect.get("nextDailyBonus", cur)), res_name]
			return "%s · Daily bonus: +%d %s (max)" % [header, cur, res_name]
		"support-morale":
			var mcur := float(effect.get("dailyBonus", 0.0))
			if level < max_level and effect.get("nextDailyBonus") != null:
				return "%s · Daily morale: +%s → +%s" % [header, str(mcur), str(effect.get("nextDailyBonus", mcur))]
			return "%s · Daily morale: +%s (max)" % [header, str(mcur)]
	return header


func _select_room(room_id: String) -> void:
	if _pending_room_id != "" or _find_room(room_id).is_empty() or (_project_is_built(room_id) and not _can_upgrade_any(room_id)):
		return
	_selected_room_id = room_id
	_refresh_selection()


func _refresh_selection() -> void:
	var room := _find_room(_selected_room_id)
	var built := _built_room_ids()
	if (_project_is_built(_selected_room_id) and not _can_upgrade_any(_selected_room_id)) or room.is_empty():
		_selected_room_id = ""
		room = {}
	for card in room_column.get_children():
		if card is Button:
			card.set_pressed_no_signal(card.get_meta("room_id", "") == _selected_room_id)
			card.disabled = _pending_room_id != "" or _host_identity_changed
	confirm_button.disabled = true
	var art_path := str(ROOM_ART.get(_selected_room_id, ""))
	room_preview.texture = load(art_path) as Texture2D if not art_path.is_empty() and ResourceLoader.exists(art_path) else null
	_refresh_upgrade_preview(_selected_room_id)
	if room.is_empty():
		selected_icon.texture = null
		selected_icon.hide()
		selected_name.text = "Choose a room"
		selected_function.text = ""
		selected_function.tooltip_text = ""
		plan_caption.text = "Bunker floor plan — click any built room to upgrade (0–3)" if _host_required and _host_snapshot.has("roomUpgrades") else "Bunker floor plan"
		selected_cost.text = ""
		selected_cost.tooltip_text = ""
		confirm_button.text = "Confirm build"
	else:
		var details: Array = CATALOG_DETAILS[_selected_room_id]
		var host_upgrade := _can_upgrade_host_room(_selected_room_id)
		var host_entry := _host_room_upgrade(_selected_room_id) if host_upgrade else {}
		var support_upgrade := _can_upgrade_support(_selected_room_id)
		var is_upgrade := host_upgrade or support_upgrade
		var upgrade_level := int(host_entry.get("level", 0)) if host_upgrade else (Last100RunState.support_room_level(_selected_room_id) if support_upgrade else 0)
		var max_level := int(host_entry.get("maxLevel", 3)) if host_upgrade else 3
		var cost: Dictionary = {}
		if host_upgrade:
			var next_cost_raw: Variant = host_entry.get("nextCost", null)
			cost = next_cost_raw as Dictionary if next_cost_raw is Dictionary else {}
		elif support_upgrade:
			cost = Last100RunState.SUPPLY_UPGRADE_COSTS[upgrade_level] if upgrade_level < 3 else {}
		else:
			cost = room.get("materials", {})
		var affordable := not cost.is_empty() and _can_afford(cost)
		selected_icon.texture = _room_icon(_selected_room_id)
		selected_icon.visible = selected_icon.texture != null
		selected_name.text = str(room["name"])
		selected_function.text = details[0]
		if host_upgrade:
			selected_function.text = _host_upgrade_description(host_entry)
		elif support_upgrade:
			var effects := {"room.storage": "building materials", "room.workshop": "spare parts", "room.canteen": "food", "room.clinic": "morale", "room.security": "morale", "room.classroom": "morale"}
			var amount: int = Last100RunState.SUPPORT_BONUS_AMOUNTS[mini(3, upgrade_level + 1)]
			var shown: float = amount * 2 if _selected_room_id == "room.canteen" else (float(amount) * 0.5 if _selected_room_id in ["room.clinic", "room.security", "room.classroom"] else amount)
			var shown_text := str(int(shown)) if shown == floor(shown) else "%.1f" % shown
			selected_function.text = "Level %d / 3 · Next: +%s %s per day" % [upgrade_level, shown_text, effects[_selected_room_id]] if upgrade_level < 3 else "Level 3 / 3 · +%s %s per day" % [shown_text, effects[_selected_room_id]]
			selected_function.text += " · stops during fire"
		selected_function.tooltip_text = ""
		if _android_economy and _selected_room_id in ["room.workshop", "room.hydroponics"]:
			selected_function.tooltip_text = "A good Ruin Crawl can yield 1 metal, 1 wood and 2 building material."
		if _android_economy and _selected_room_id == "room.classroom" and not is_upgrade:
			selected_function.text = "Build a classroom that can be upgraded to improve morale."
		if _android_economy and _selected_room_id == "room.hydroponics":
			selected_function.text = "Assign a grower to turn water and power into food."
		plan_caption.text = details[1]
		selected_cost.text = "Maximum upgrade level reached." if is_upgrade and upgrade_level >= max_level else _cost_vs_bag(cost)
		if _android_economy and _use_run_state and not _host_required and not _checking_host and not Last100RunState.kernel_materials_synced:
			var power := int(Last100RunState.get_survival_chips().get("power", 0))
			var after := power
			if _selected_room_id != FLOOR_PROJECT_ID:
				var power_cost := 0
				for resource in cost:
					if Last100RunState._material_to_survival_chip(str(resource)) == "power":
						power_cost += maxi(0, int(cost[resource]))
				after = maxi(0, power - power_cost) + (0 if support_upgrade else 1)
			selected_cost.text += "\nOn %s: Power %d → %d." % ["upgrade" if support_upgrade else "build", power, after]
		selected_cost.modulate = Color.WHITE if (affordable or (is_upgrade and upgrade_level >= max_level)) else Color(1.0, 0.68, 0.54)
		confirm_button.text = ("Upgrade %s" % room["name"] if is_upgrade else "Build %s" % room["name"]) if affordable or _checking_host else ("Fully upgraded" if is_upgrade and upgrade_level >= max_level else "Need more materials")
		confirm_button.disabled = not affordable or _checking_host or _pending_room_id != "" or _host_identity_changed or (
			_host_required and not _sidecar.connected
		)
	_refresh_bay_map(built)
	_refresh_construction_plan()


func _refresh_upgrade_preview(room_id: String) -> void:
	for child in room_preview.get_children():
		if child.name.begins_with("UpgradeOverlay"):
			room_preview.remove_child(child)
			child.queue_free()
	if not _can_upgrade_any(room_id):
		return
	var level := int(_host_room_upgrade(room_id).get("level", 0)) if _can_upgrade_host_room(room_id) else Last100RunState.support_room_level(room_id)
	if level <= 0 or not Last100BunkerProps.SUPPORT_UPGRADE_ART.has(room_id):
		return
	for index in level:
		var texture := Last100BunkerProps.support_upgrade_texture(room_id, index + 1)
		if texture == null:
			continue
		var overlay := TextureRect.new()
		overlay.name = "UpgradeOverlay%d" % (index + 1)
		overlay.texture = texture
		overlay.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		overlay.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
		overlay.anchor_left = float(index) / 3.0
		overlay.anchor_right = float(index + 1) / 3.0
		overlay.anchor_top = 0.35
		overlay.anchor_bottom = 0.95
		room_preview.add_child(overlay)


func _refresh_construction_plan() -> void:
	room_preview.visible = room_preview.texture != null
	bay_map.size_flags_vertical = Control.SIZE_SHRINK_BEGIN if room_preview.visible else Control.SIZE_EXPAND_FILL
	_layout_bay_map()


func _refresh_bay_map(built: Array) -> void:
	for child in bay_map.get_children():
		bay_map.remove_child(child)
		child.queue_free()
	var classroom_available := not _classroom_room().is_empty() or built.has(Last100BunkerBayState.CLASSROOM_ROOM_ID)
	for index in range(BAY_MAP.size()):
		if index % 6 == 0:
			var deck := Label.new()
			deck.name = "UpperDeck" if index == 0 else "LowerDeck"
			deck.text = "Upper" if index == 0 else "Lower"
			deck.add_theme_color_override("font_color", Color("#d5dddd"))
			bay_map.add_child(deck)
		var entry: Array = BAY_MAP[index]
		var cell := PanelContainer.new()
		cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		cell.size_flags_vertical = Control.SIZE_EXPAND_FILL
		cell.mouse_filter = Control.MOUSE_FILTER_IGNORE
		var room_id: String = entry[0]
		if not room_id.is_empty():
			cell.name = room_id.trim_prefix("room.").capitalize().replace(" ", "") + "Bay"
			if _can_upgrade_host_room(room_id):
				var u := _host_room_upgrade(room_id)
				cell.mouse_filter = Control.MOUSE_FILTER_STOP
				cell.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
				cell.tooltip_text = "%s · Level %d / %d (click to inspect/upgrade)" % [str(u.get("name", room_id)), int(u.get("level", 0)), int(u.get("maxLevel", 3))]
				cell.gui_input.connect(_on_bay_cell_input.bind(room_id))
		if room_id == "" or (room_id == Last100BunkerBayState.CLASSROOM_ROOM_ID and not classroom_available):
			cell.modulate.a = 0.0
		var selected := room_id != "" and room_id == _selected_room_id
		var occupied := STARTER_BAYS.has(room_id) or built.has(room_id)
		var style := StyleBoxFlat.new()
		style.bg_color = Color(0.34, 0.27, 0.12) if selected else Color(0.19, 0.28, 0.29) if occupied else Color(0.13, 0.16, 0.17)
		style.border_color = Color(0.97, 0.76, 0.35) if selected else Color(0.34, 0.42, 0.43)
		style.set_border_width_all(3 if selected else 1)
		cell.add_theme_stylebox_override("panel", style)
		var caption := Label.new()
		caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		caption.clip_text = true
		caption.add_theme_color_override("font_color", Color(1.0, 0.9, 0.64) if selected else Color(0.72, 0.79, 0.79))
		cell.add_child(caption)
		bay_map.add_child(cell)
	_layout_bay_map()


func _layout_bay_map() -> void:
	if bay_map.get_child_count() != BAY_MAP.size() + 2:
		return
	var pixel_ratio := _logical_pixels_per_physical_pixel()
	var map_width := bay_map.size.x / pixel_ratio
	var font_size := clampi(ceili(11.0 * pixel_ratio), 11, 15) if map_width < 390.0 else maxi(13, ceili(12.0 * pixel_ratio))
	# Reserve space for the deck names and each of the six room captions.
	var show_room_names := map_width >= 240.0
	for deck_name in ["UpperDeck", "LowerDeck"]:
		var deck := bay_map.get_node(deck_name) as Label
		deck.add_theme_font_size_override("font_size", font_size)
	for index in range(BAY_MAP.size()):
		var cell := bay_map.get_child(index + 1 + index / 6) as PanelContainer
		cell.custom_minimum_size = Vector2(0, ceili((18.0 if room_preview.visible else 32.0) * pixel_ratio))
		var caption := cell.get_child(0) as Label
		caption.add_theme_font_size_override("font_size", font_size)
		var entry: Array = BAY_MAP[index]
		var rid: String = entry[0]
		var label_text: String = entry[1]
		if show_room_names and rid != "" and _can_upgrade_host_room(rid):
			var lvl := int(_host_room_upgrade(rid).get("level", 0))
			if lvl > 0:
				label_text = "%s L%d" % [label_text, lvl]
		caption.text = label_text if show_room_names else ""
		if not show_room_names and rid != "" and rid == _selected_room_id:
			caption.text = "◆" if index % 6 == 5 else str(index % 6 + 1)


func _on_bay_cell_input(event: InputEvent, room_id: String) -> void:
	if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
		_select_room(room_id)


func _material_name(key: String) -> String:
	return key.replace("-", " ").capitalize()


func _cost_vs_bag(cost: Dictionary) -> String:
	var bag := _materials_bag()
	var parts := PackedStringArray()
	var missing := PackedStringArray()
	for key in cost.keys():
		var count := int(bag.get(str(key), 0))
		var price := int(cost[key])
		var material := _material_name(str(key))
		parts.append("%s %d/%d" % [material, count, price])
		if count < price:
			missing.append("%d %s" % [price - count, material.to_lower()])
	if parts.is_empty():
		return "Price unavailable"
	var comparison := "On hand / cost\n%s" % "\n".join(parts)
	selected_cost.tooltip_text = ""
	if not missing.is_empty():
		comparison += "\nMissing materials"
		selected_cost.tooltip_text = "Missing %s" % ", ".join(missing)
	return comparison


func _confirm_selected() -> void:
	if not confirm_button.disabled:
		_on_build_pressed(_selected_room_id)


func _can_afford(cost: Dictionary) -> bool:
	var bag: Dictionary = _materials_bag()
	for key in cost.keys():
		if int(bag.get(str(key), 0)) < int(cost[key]):
			return false
	return true


func _on_build_pressed(room_id: String) -> void:
	if _checking_host or _pending_room_id != "" or _host_identity_changed:
		return
	var room: Dictionary = _find_room(room_id)
	if room.is_empty():
		return
	if _can_upgrade_host_room(room_id):
		if not _sidecar.connected:
			return
		var host_entry := _host_room_upgrade(room_id)
		var level := int(host_entry.get("level", 0))
		var max_level := int(host_entry.get("maxLevel", 3))
		var next_cost_raw: Variant = host_entry.get("nextCost", null)
		var next_cost: Dictionary = next_cost_raw as Dictionary if next_cost_raw is Dictionary else {}
		if level >= max_level or next_cost.is_empty() or not _can_afford(next_cost):
			return
		_pending_room_id = room_id
		_pending_action = "upgrade"
		_last_applied_to_kernel = false
		if status_label:
			status_label.text = "Requesting upgrade for %s…" % str(room.get("name", room_id))
		_refresh()
		_try_post_upgrade_room(room_id, level)
		return
	if _can_upgrade_support(room_id):
		if Last100RunState.upgrade_support_room(room_id):
			status_label.text = "%s upgraded to level %d." % [room.get("name", room_id), Last100RunState.support_room_level(room_id)]
			_pending_room_id = room_id
			confirm_button.disabled = true
			await Last100BunkerProps.preload_support_upgrade_art(self)
			if not is_inside_tree():
				return
			_pending_room_id = ""
		else:
			status_label.text = "Upgrade could not be saved or materials are missing."
		_refresh()
		return
	if _project_is_built(room_id):
		return
	var cost: Dictionary = room.get("materials", {})
	if cost.is_empty() or not _can_afford(cost):
		return
	if room_id == FLOOR_PROJECT_ID:
		if not _floor_project_available() or not Last100RunState.try_unlock_floor():
			status_label.text = "Could not complete stairs; no materials spent. Finish any expedition and try again."
			_refresh()
			return
		_floor_built_this_session = true
		_selected_room_id = ""
		status_label.text = "Stairs built. Another bunker level is open."
		_refresh()
		return
	if _host_required:
		if not _sidecar.connected:
			return
		_pending_room_id = room_id
		_pending_action = "build"
		_last_applied_to_kernel = false
		if status_label:
			status_label.text = "Requesting build for %s…" % str(room.get("name", room_id))
		_refresh()
		_try_post_expand_spend(room_id)
		return
	var ok: bool = false
	if _use_run_state:
		## try_build_room re-checks afford + built atomically before spending.
		ok = Last100RunState.try_build_room(room_id, cost)
	else:
		ok = _local_build(room_id, cost)
	if not ok:
		if status_label:
			status_label.text = "Could not complete %s. Try confirming again." % str(room.get("name", room_id))
		_refresh()
		return
	_show_build_success(room_id, false)


func _try_post_expand_spend(room_id: String) -> void:
	var payload := {"roomId": room_id}
	if _host_bunker_id != "":
		payload["expectedBunkerId"] = _host_bunker_id
	if _host_session_epoch != "":
		payload["expectedSessionEpoch"] = _host_session_epoch
	_sidecar.post_command("expand-spend", payload)


func _try_post_upgrade_room(room_id: String, expected_level: int) -> void:
	_sidecar.upgrade_room(room_id, expected_level, _host_bunker_id, _host_session_epoch)


func _show_upgrade_success(room_id: String, level: int) -> void:
	_last_applied_to_kernel = true
	var room_name: String = str(_find_room(room_id).get("name", room_id.trim_prefix("room.").capitalize()))
	if status_label:
		status_label.text = "Upgraded %s to level %d / 3." % [room_name, level]
		Last100PresentationJuice.play_reward_sting(self, status_label)
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "expand.build", -4.0)
	await Last100BunkerProps.preload_support_upgrade_art(self)
	if not is_inside_tree():
		return
	_refresh()


func _show_build_success(room_id: String, applied_to_kernel: bool) -> void:
	Last100PresentationGoals.note_bay_expanded(room_id)
	Last100RunState.note_bay_fanfare(room_id)
	_selected_room_id = ""
	_last_applied_to_kernel = applied_to_kernel
	if status_label:
		var room_name: String = str(_find_room(room_id).get("name", room_id.trim_prefix("room.").capitalize()))
		status_label.text = "Built %s." % room_name
		if _android_economy and _use_run_state and not applied_to_kernel and room_id == Last100RunState.WORKSHOP_ROOM_ID:
			if Last100RunState.has_room_fire():
				status_label.text += " Next: Incident."
			elif Last100RunState.has_extinguisher_item() or Last100RunState.can_afford(Last100RunState.EXTINGUISHER_COST):
				status_label.text += " Next: Inventory / Workshop."
			else:
				status_label.text += " Next: Ruin Crawl for crafting materials."
		Last100PresentationJuice.play_reward_sting(self, status_label)
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		## Louder build cue — bunker return also replays with camera punch + light ramp.
		audio.call("play", "expand.build", -4.0)
	_refresh()


func _local_build(room_id: String, cost: Dictionary) -> bool:
	## Affordance + already-built checks happen before any spend (no race wipe).
	if not _can_afford(cost):
		return false
	var saved: Dictionary = _read_run_state_file()
	var built: Array = []
	var prior: Variant = saved.get("builtRoomIds", saved.get("built_room_ids", []))
	if prior is Array:
		built = (prior as Array).duplicate()
	if built.has(room_id):
		return false
	for key in cost.keys():
		var id: String = str(key)
		_local_bag[id] = int(_local_bag.get(id, 0)) - int(cost[key])
	built.append(room_id)
	var prior_items: Variant = saved.get("itemInstances", saved.get("item_instances", []))
	var items: Array = (prior_items as Array).duplicate(true) if prior_items is Array else []
	var flags_raw: Variant = saved.get("flags", {})
	var goals_raw: Variant = saved.get("goalsCompleted", saved.get("goals_completed", {}))
	## Full schema so a local expand write cannot corrupt / drop run-state keys.
	var payload := {
		"schemaVersion": 1,
		"appliedToKernel": false,
		"materials": _local_bag.duplicate(true),
		"itemInstances": items,
		"builtRoomIds": built,
		"attraction": float(saved.get("attraction", 0)) + LOCAL_ATTRACTION_BUMP,
		"morale": float(saved.get("morale", 50)),
		"day": maxi(1, int(saved.get("day", 1))),
		"flags": (flags_raw as Dictionary).duplicate(true) if flags_raw is Dictionary else {},
		"streak": maxi(0, int(saved.get("streak", 0))),
		"bestStreak": maxi(0, int(saved.get("bestStreak", saved.get("best_streak", 0)))),
		"goalsRotation": maxi(0, int(saved.get("goalsRotation", saved.get("goals_rotation", 0)))),
		"goalsCompleted": (goals_raw as Dictionary).duplicate(true) if goals_raw is Dictionary else {},
	}
	var file := FileAccess.open(RUN_STATE_PATH, FileAccess.WRITE)
	if file == null:
		return false
	file.store_string(JSON.stringify(payload))
	file.close()
	## Session fanfare even when ClassDB run-state path was skipped.
	if _run_state_available():
		Last100RunState.note_bay_fanfare(room_id)
	return true


func _floor_project_available() -> bool:
	return _android_economy and _use_run_state and not _checking_host and not _host_required and not Last100RunState.floor_unlocked()


func _floor_project() -> Dictionary:
	return {"id": FLOOR_PROJECT_ID, "name": "Stairs to a new level", "materials": FLOOR_PROJECT_COST.duplicate()}


func _project_is_built(room_id: String) -> bool:
	if room_id == FLOOR_PROJECT_ID:
		return not _floor_project_available()
	return _built_room_ids().has(room_id)


func _find_room(room_id: String) -> Dictionary:
	if room_id == FLOOR_PROJECT_ID:
		return _floor_project() if _floor_project_available() else {}
	if room_id == Last100BunkerBayState.CLASSROOM_ROOM_ID:
		return _classroom_room()
	for entry in _rooms:
		if entry is Dictionary and str((entry as Dictionary).get("id", "")) == room_id:
			return entry as Dictionary
	if STARTER_BAYS.has(room_id):
		var host_entry := _host_room_upgrade(room_id)
		if not host_entry.is_empty():
			return {"id": room_id, "name": str(host_entry.get("name", room_id)), "materials": {}}
	return {}


func _classroom_room() -> Dictionary:
	if _android_economy and _use_run_state and not _host_required and not _checking_host:
		return {"id": "room.classroom", "name": "Classroom", "materials": {"wood": 8, "construction-material": 6}}
	if not _host_required or not _sidecar.connected or _host_snapshot.get("live") != true:
		return {}
	var offer: Variant = _host_snapshot.get("classroomBuild")
	if not offer is Dictionary or offer.get("roomId") != Last100BunkerBayState.CLASSROOM_ROOM_ID:
		return {}
	var name_value: Variant = offer.get("name")
	var costs: Variant = offer.get("materials")
	if not name_value is String or name_value.strip_edges().is_empty() or not costs is Dictionary or costs.is_empty():
		return {}
	for amount in costs.values():
		if typeof(amount) not in [TYPE_INT, TYPE_FLOAT] or amount < 1 or amount != floor(amount):
			return {}
	return {"id": offer["roomId"], "name": name_value, "materials": costs}


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_checking_host = false
	_host_required = true
	if _host_identity_changed:
		return
	var raw_id: Variant = snapshot.get("bunkerId")
	var incoming_id: String = raw_id if raw_id is String else ""
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var incoming_epoch: String = raw_epoch if raw_epoch is String else ""
	if not _host_snapshot.is_empty() and (incoming_id != _host_bunker_id or incoming_epoch != _host_session_epoch):
		_lock_changed_host(_pending_room_id != "" or _host_unconfirmed)
		return
	var materials: Variant = snapshot.get("materials")
	var built: Variant = snapshot.get("builtRoomIds")
	if not (materials is Dictionary and built is Array):
		_pending_room_id = ""
		if status_label:
			status_label.text = "Desktop host did not return materials and rooms."
		_refresh()
		return
	var first_snapshot: bool = _host_snapshot.is_empty()
	if first_snapshot:
		_host_bunker_id = incoming_id
		_host_session_epoch = incoming_epoch
	_host_snapshot = snapshot
	Last100RunState.set_built_room_ids(built as Array)
	Last100RunState.sync_materials_from_host(snapshot)
	Last100RunState.sync_room_upgrades_from_host(snapshot, false)
	if _pending_room_id == "":
		if first_snapshot and status_label:
			status_label.text = ""
		_refresh()
		return
	var room_id: String = _pending_room_id
	var action_kind: String = _pending_action
	_pending_room_id = ""
	_pending_action = ""
	var command_value: Variant = snapshot.get("command")
	var command: Dictionary = command_value if command_value is Dictionary else {}
	var detail_value: Variant = command.get("detail")
	var detail: Dictionary = detail_value if detail_value is Dictionary else {}
	if action_kind == "upgrade":
		if command.get("type") == "upgrade-room" and command.get("ok") == true and detail.get("appliedToKernel") == true \
				and detail.get("roomId") == room_id:
			_show_upgrade_success(room_id, int(detail.get("level", 0)))
			return
		if status_label:
			status_label.text = "Desktop host did not confirm the upgrade."
		_refresh()
		return
	if command.get("type") == "expand-spend" and command.get("ok") == true and detail.get("appliedToKernel") == true \
			and detail.get("roomId") == room_id and (built as Array).has(room_id):
		_show_build_success(room_id, true)
		return
	if status_label:
		status_label.text = "Desktop host did not confirm the build."
	_refresh()


func _lock_changed_host(was_pending: bool) -> void:
	_pending_room_id = ""
	_pending_action = ""
	_last_applied_to_kernel = false
	_host_identity_changed = true
	_checking_host = false
	status_label.text = "Bunker changed or session changed. Build unconfirmed; return and reopen." if was_pending else "Bunker changed or session changed. Return and reopen construction."
	_refresh()


func _on_sidecar_unavailable(message: String) -> void:
	if _host_identity_changed:
		return
	_checking_host = false
	_host_required = _host_required or (_sidecar.is_desktop() and Last100RunState.kernel_materials_synced)
	if not _host_required:
		_bootstrap_bag()
		if status_label:
			status_label.text = "Gather materials in Ruin Crawl, then choose a room to build." if _android_economy else ""
	elif status_label:
		status_label.text = message
	_refresh()


func _on_sidecar_command_failed(message: String) -> void:
	if _pending_room_id == "":
		if _checking_host:
			_on_sidecar_unavailable(message)
		return
	if message.contains("[session-epoch-mismatch]") or message.contains("[expand-bunker-mismatch]"):
		_lock_changed_host(true)
		return
	_pending_room_id = ""
	_host_unconfirmed = true
	_checking_host = true
	if status_label:
		status_label.text = "Build rejected or unconfirmed. %s" % message
	_refresh()
	_sidecar.refresh_snapshot()


func _on_continue_pressed() -> void:
	if _pending_room_id != "":
		return
	_arm_floor_return_focus()
	## Soft fade back so bay fanfare (punch + warm ramp) reads on cutaway load.
	Last100PresentationJuice.change_scene(BUNKER_SCENE)


func _arm_floor_return_focus() -> void:
	if _floor_built_this_session and _android_economy and Last100RunState.floor_unlocked():
		Last100RunState.note_bay_fanfare(FLOOR_PROJECT_ID)
		_floor_built_this_session = false
