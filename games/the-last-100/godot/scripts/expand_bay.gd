extends Control
## godot-presentation bay expand panel.
## Spend looted materials to light dim expandable bays.
## Costs match content/rooms.json build.materials.
## Desktop: posts expand-spend to the Node sidecar so host consume + builtRooms
## land in the live kernel (appliedToKernel true). Android / sidecar-down stay local.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const RUN_STATE_SCRIPT := "res://scripts/run_state.gd"
const RUN_STATE_PATH := "user://last100_run_state.json"
const CONTINUE_LABEL := "Continue — Bunker"
const CONTINUE_TIP := "Returns to the bunker cutaway and applies bay progress. Desktop may have posted expand-spend to the sidecar."
const HONESTY_TIP := "Bay expand. Desktop sidecar expand-spend writes builtRooms into the live kernel (appliedToKernel true). Android / sidecar-down stay local."
const LOCAL_ATTRACTION_BUMP := 1.0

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

@onready var title_label: Label = $Center/Panel/Margin/Column/Title
@onready var bag_label: Label = $Center/Panel/Margin/Column/BagSummary
@onready var room_column: VBoxContainer = $Center/Panel/Margin/Column/Rooms
@onready var status_label: Label = $Center/Panel/Margin/Column/Status
@onready var continue_button: Button = $Center/Panel/Margin/Column/ContinueButton
@onready var honesty_label: Label = $Center/Panel/Margin/Column/Honesty
@onready var panel: PanelContainer = $Center/Panel

var _rooms: Array = []
var _local_bag: Dictionary = {}
var _use_run_state: bool = false
var _room_buttons: Array[Button] = []
var _sidecar: Last100HostSidecarClient
var _kernel_post_pending: bool = false
var _last_built_room_id: String = ""
var _last_applied_to_kernel: bool = false


func _ready() -> void:
	_disable_auto_translate()
	if continue_button:
		continue_button.text = CONTINUE_LABEL
		continue_button.tooltip_text = CONTINUE_TIP
		continue_button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE
		if not continue_button.pressed.is_connected(_on_continue_pressed):
			continue_button.pressed.connect(_on_continue_pressed)
		Last100PresentationJuice.attach_press_scale(continue_button)
	if honesty_label:
		honesty_label.text = "appliedToKernel false — display only"
		honesty_label.tooltip_text = HONESTY_TIP
	if title_label:
		title_label.text = "Expand bay"
		title_label.tooltip_text = HONESTY_TIP
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "ExpandSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_sidecar_command_failed)
	_rooms = _load_expandable_rooms()
	_use_run_state = _run_state_available()
	_bootstrap_bag()
	_refresh()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_for_viewport):
		viewport.size_changed.connect(_layout_for_viewport)
	_layout_for_viewport()
	if panel:
		call_deferred("_open_panel_juice")


func _open_panel_juice() -> void:
	if panel:
		Last100PresentationJuice.play_panel_open(panel)


func _layout_for_viewport() -> void:
	## Phone landscape: widen the panel and grow Continue so mid-bottom taps land.
	var viewport := get_viewport()
	if viewport == null or panel == null:
		return
	var size: Vector2 = viewport.get_visible_rect().size
	if size.x <= 0.0 or size.y <= 0.0:
		size = Vector2(1280.0, 720.0)
	var phone := (
		Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if phone:
		panel.custom_minimum_size = Vector2(minf(720.0, size.x - 48.0), minf(size.y - 36.0, 640.0))
		if continue_button:
			continue_button.custom_minimum_size = Vector2(48, 64)
	else:
		panel.custom_minimum_size = Vector2(560, 480)
		if continue_button:
			continue_button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE


func _disable_auto_translate() -> void:
	for node in [title_label, bag_label, status_label, continue_button, honesty_label]:
		if node:
			node.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _run_state_available() -> bool:
	return ClassDB.class_exists("Last100RunState") or ResourceLoader.exists(RUN_STATE_SCRIPT)


func _bootstrap_bag() -> void:
	if _use_run_state:
		Last100RunState.ensure_loaded()
		if _bag_total(Last100RunState.materials) <= 0:
			for key in DEMO_MATERIALS.keys():
				Last100RunState.add_material(str(key), int(DEMO_MATERIALS[key]))
			Last100RunState.save()
		return
	_local_bag = _load_local_bag()


func _load_expandable_rooms() -> Array:
	var from_pack: Array = _rooms_from_pack()
	if not from_pack.is_empty():
		return from_pack
	var out: Array = []
	for entry in EMBEDDED_ROOMS:
		out.append((entry as Dictionary).duplicate(true))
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
	if _use_run_state:
		Last100RunState.ensure_loaded()
		return Last100RunState.materials.duplicate(true)
	return _local_bag.duplicate(true)


func _built_room_ids() -> Array:
	if _use_run_state:
		Last100RunState.ensure_loaded()
		return Last100RunState.builtRoomIds.duplicate()
	var saved: Dictionary = _read_run_state_file()
	var built: Variant = saved.get("builtRoomIds", saved.get("built_room_ids", []))
	if built is Array:
		return (built as Array).duplicate()
	return []


func _current_attraction() -> float:
	if _use_run_state:
		Last100RunState.ensure_loaded()
		return float(Last100RunState.attraction)
	return float(_read_run_state_file().get("attraction", 0))


func _load_local_bag() -> Dictionary:
	var saved: Dictionary = _read_run_state_file()
	var mats: Variant = saved.get("materials", {})
	if mats is Dictionary and _bag_total(mats as Dictionary) > 0:
		return _normalize_bag(mats as Dictionary)
	return DEMO_MATERIALS.duplicate(true)


func _normalize_bag(raw: Dictionary) -> Dictionary:
	var out: Dictionary = DEMO_MATERIALS.duplicate(true)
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
	_refresh_bag_summary()
	_rebuild_room_rows()
	_refresh_honesty()
	if status_label and status_label.text == "":
		status_label.text = (
			"Pick a bay. Desktop posts expand-spend to the sidecar when connected."
			if _sidecar != null and _sidecar.is_desktop()
			else "Pick a bay. Spend is presentation-only — appliedToKernel false."
		)


func _refresh_honesty() -> void:
	if honesty_label == null:
		return
	if _last_applied_to_kernel:
		honesty_label.text = "appliedToKernel true — desktop sidecar"
	elif _kernel_post_pending:
		honesty_label.text = "posting expand-spend…"
	elif _sidecar != null and _sidecar.connected and _sidecar.is_desktop():
		honesty_label.text = "sidecar ready · expand-spend → kernel"
	else:
		honesty_label.text = "appliedToKernel false — display only"
	honesty_label.tooltip_text = HONESTY_TIP


func _refresh_bag_summary() -> void:
	if bag_label == null:
		return
	var bag: Dictionary = _materials_bag()
	var parts: PackedStringArray = PackedStringArray()
	for key in ["metal", "wood", "sand", "construction-material", "spare-parts"]:
		parts.append("%s %s" % [key, int(bag.get(key, 0))])
	bag_label.text = "Bag: %s · attraction %s" % [", ".join(parts), snappedf(_current_attraction(), 0.01)]
	bag_label.tooltip_text = HONESTY_TIP


func _rebuild_room_rows() -> void:
	_room_buttons.clear()
	if room_column == null:
		return
	for child in room_column.get_children():
		room_column.remove_child(child)
		child.queue_free()
	var built: Dictionary = {}
	for room_id in _built_room_ids():
		built[str(room_id)] = true
	var listed: int = 0
	for entry in _rooms:
		if not (entry is Dictionary):
			continue
		var room: Dictionary = entry as Dictionary
		var room_id: String = str(room.get("id", ""))
		if room_id == "" or built.has(room_id):
			continue
		room_column.add_child(_make_room_row(room))
		listed += 1
	if listed == 0:
		var empty := Label.new()
		empty.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		empty.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		empty.text = (
			"All expandable bays are built."
			+ (" appliedToKernel true." if _last_applied_to_kernel else " appliedToKernel false.")
		)
		room_column.add_child(empty)


func _make_room_row(room: Dictionary) -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	var cost: Dictionary = {}
	var mats: Variant = room.get("materials", {})
	if mats is Dictionary:
		cost = mats as Dictionary
	var can_afford: bool = _can_afford(cost)
	var info := Label.new()
	info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	info.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	info.text = "%s\n%s" % [str(room.get("name", room.get("id", "Bay"))), _cost_vs_bag(cost)]
	info.tooltip_text = HONESTY_TIP
	row.add_child(info)
	var build := Button.new()
	build.custom_minimum_size = Vector2(112, 52)
	build.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	build.text = "Build"
	build.disabled = not can_afford
	build.tooltip_text = (
		"Spend materials and mark this bay built. Desktop posts expand-spend (appliedToKernel true)."
		if can_afford
		else "Need more materials. Loot missions stock the bag — appliedToKernel false until funded."
	)
	var room_id: String = str(room.get("id", ""))
	build.pressed.connect(_on_build_pressed.bind(room_id))
	Last100PresentationJuice.attach_press_scale(build)
	row.add_child(build)
	_room_buttons.append(build)
	return row


func _cost_vs_bag(cost: Dictionary) -> String:
	var bag: Dictionary = _materials_bag()
	var parts: PackedStringArray = PackedStringArray()
	for key in cost.keys():
		var need: int = int(cost[key])
		var have: int = int(bag.get(str(key), 0))
		parts.append("%s %s/%s" % [str(key), have, need])
	if parts.is_empty():
		return "no materials"
	return " · ".join(parts)


func _can_afford(cost: Dictionary) -> bool:
	if _use_run_state:
		return Last100RunState.can_afford(cost)
	var bag: Dictionary = _local_bag
	for key in cost.keys():
		if int(bag.get(str(key), 0)) < int(cost[key]):
			return false
	return true


func _on_build_pressed(room_id: String) -> void:
	## Disable build buttons immediately so a double-tap cannot race spend.
	for button in _room_buttons:
		if button:
			button.disabled = true
	var room: Dictionary = _find_room(room_id)
	if room.is_empty():
		_refresh()
		return
	var cost: Dictionary = {}
	var mats: Variant = room.get("materials", {})
	if mats is Dictionary:
		cost = mats as Dictionary
	if not _can_afford(cost):
		if status_label:
			status_label.text = "Not enough materials for %s — appliedToKernel false." % str(room.get("name", room_id))
		_refresh()
		return
	var ok: bool = false
	if _use_run_state:
		## try_build_room re-checks afford + built atomically before spending.
		ok = Last100RunState.try_build_room(room_id, cost)
	else:
		ok = _local_build(room_id, cost)
	if not ok:
		if status_label:
			status_label.text = "Could not build %s — appliedToKernel false." % str(room.get("name", room_id))
		_refresh()
		return
	Last100PresentationGoals.note_bay_expanded(room_id)
	Last100RunState.note_bay_fanfare(room_id)
	_last_built_room_id = room_id
	_last_applied_to_kernel = false
	if status_label:
		status_label.text = "Built %s. Attraction bumped. appliedToKernel false." % str(room.get("name", room_id))
		Last100PresentationJuice.play_reward_sting(self, status_label, {
			"rewards": [{"kind": "resource", "resource": "construction-material", "amount": 1}],
		})
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		## Louder build cue — bunker return also replays with camera punch + light ramp.
		audio.call("play", "expand.build", -4.0)
	_refresh()
	_try_post_expand_spend(room_id)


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


func _find_room(room_id: String) -> Dictionary:
	for entry in _rooms:
		if entry is Dictionary and str((entry as Dictionary).get("id", "")) == room_id:
			return entry as Dictionary
	return {}


func _try_post_expand_spend(room_id: String) -> void:
	## Desktop vertical slice: local spend → sidecar expand-spend → kernel builtRooms.
	if _sidecar == null or not _sidecar.is_desktop():
		return
	_kernel_post_pending = true
	if honesty_label:
		honesty_label.text = "Posting expand-spend to desktop sidecar…"
	if status_label:
		status_label.text = (
			"Built %s. Posting host expand-spend to desktop sidecar…"
			% str(_find_room(room_id).get("name", room_id))
		)
	_sidecar.expand_spend(room_id)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if not _kernel_post_pending:
		return
	var cmd_raw: Variant = snapshot.get("command", {})
	if not (cmd_raw is Dictionary):
		return
	var cmd: Dictionary = cmd_raw as Dictionary
	var cmd_type: String = str(cmd.get("type", ""))
	if cmd_type != "expand-spend" and cmd_type != "expand_spend" and cmd_type != "bay-expand":
		return
	_kernel_post_pending = false
	var detail_raw: Variant = cmd.get("detail", {})
	var detail: Dictionary = detail_raw if detail_raw is Dictionary else {}
	if bool(detail.get("appliedToKernel", snapshot.get("appliedToKernel", false))):
		_last_applied_to_kernel = true
		if honesty_label:
			honesty_label.text = "appliedToKernel true — desktop sidecar"
		if status_label and _last_built_room_id != "":
			var room: Dictionary = _find_room(_last_built_room_id)
			status_label.text = (
				"Built %s. Attraction bumped. appliedToKernel true — desktop sidecar."
				% str(room.get("name", _last_built_room_id))
			)


func _on_sidecar_unavailable(_message: String) -> void:
	_kernel_post_pending = false


func _on_sidecar_command_failed(message: String) -> void:
	if not _kernel_post_pending:
		return
	_kernel_post_pending = false
	_last_applied_to_kernel = false
	if honesty_label:
		honesty_label.text = "appliedToKernel false — sidecar expand failed"
	if status_label:
		status_label.text = (
			"Built %s locally. Sidecar expand-spend failed: %s"
			% [str(_find_room(_last_built_room_id).get("name", _last_built_room_id)), message]
		)


func _on_continue_pressed() -> void:
	## Soft fade back so bay fanfare (punch + warm ramp) reads on cutaway load.
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
