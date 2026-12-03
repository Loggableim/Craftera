extends Control
## godot-presentation bay expand panel.
## Spend looted materials to light dim expandable bays.
## Costs match content/rooms.json build.materials.
## Desktop uses the live sidecar's materials and built rooms when available.

const BUNKER_SCENE := "res://scenes/bunker_cutaway.tscn"
const RUN_STATE_SCRIPT := "res://scripts/run_state.gd"
const RUN_STATE_PATH := "user://last100_run_state.json"
const CONTINUE_LABEL := "Continue — Bunker"
const CONTINUE_TIP := "Return to the bunker cutaway."
const HONESTY_TIP := "The desktop host verifies build costs and returns the updated bag and rooms. Offline demo builds use presentation state."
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
var _sidecar: Last100HostSidecarClient
var _checking_host: bool = false
var _host_required: bool = false
var _host_snapshot: Dictionary = {}
var _pending_room_id: String = ""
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
	if continue_button:
		continue_button.disabled = _pending_room_id != ""
	_refresh_bag_summary()
	_rebuild_room_rows()
	_refresh_honesty()
	if status_label and status_label.text == "":
		status_label.text = "Pick a bay to build."


func _refresh_honesty() -> void:
	if honesty_label == null:
		return
	if _pending_room_id != "":
		honesty_label.text = "Waiting for host build confirmation…"
	elif _checking_host:
		honesty_label.text = "Checking desktop host"
	elif _last_applied_to_kernel:
		honesty_label.text = "appliedToKernel true — desktop sidecar"
	elif _host_required:
		honesty_label.text = "Desktop sidecar"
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
	build.disabled = _checking_host or _pending_room_id != "" or not can_afford
	build.tooltip_text = (
		"Spend materials and build this bay."
		if can_afford
		else "Need more materials. Loot missions stock the bag."
	)
	var room_id: String = str(room.get("id", ""))
	build.pressed.connect(_on_build_pressed.bind(room_id))
	Last100PresentationJuice.attach_press_scale(build)
	row.add_child(build)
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
	var bag: Dictionary = _materials_bag()
	for key in cost.keys():
		if int(bag.get(str(key), 0)) < int(cost[key]):
			return false
	return true


func _on_build_pressed(room_id: String) -> void:
	if _checking_host or _pending_room_id != "":
		return
	var room: Dictionary = _find_room(room_id)
	if room.is_empty():
		return
	if _host_required:
		_pending_room_id = room_id
		_last_applied_to_kernel = false
		if status_label:
			status_label.text = "Requesting build for %s…" % str(room.get("name", room_id))
		_refresh()
		_sidecar.expand_spend(room_id)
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
	_show_build_success(room_id, false)


func _show_build_success(room_id: String, applied_to_kernel: bool) -> void:
	Last100PresentationGoals.note_bay_expanded(room_id)
	Last100RunState.note_bay_fanfare(room_id)
	_last_applied_to_kernel = applied_to_kernel
	if status_label:
		var room_name: String = str(_find_room(room_id).get("name", room_id))
		status_label.text = "Built %s." % room_name
		if not applied_to_kernel:
			status_label.text += " Attraction bumped."
		Last100PresentationJuice.play_reward_sting(self, status_label, {
			"rewards": [{"kind": "resource", "resource": "construction-material", "amount": 1}],
		})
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


func _find_room(room_id: String) -> Dictionary:
	for entry in _rooms:
		if entry is Dictionary and str((entry as Dictionary).get("id", "")) == room_id:
			return entry as Dictionary
	return {}


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_checking_host = false
	_host_required = true
	var materials: Variant = snapshot.get("materials")
	var built: Variant = snapshot.get("builtRoomIds")
	if not (materials is Dictionary and built is Array):
		_pending_room_id = ""
		if status_label:
			status_label.text = "Desktop host did not return materials and rooms."
		_refresh()
		return
	var first_snapshot: bool = _host_snapshot.is_empty()
	_host_snapshot = snapshot
	Last100RunState.set_built_room_ids(built as Array)
	Last100RunState.sync_materials_from_host(snapshot)
	if _pending_room_id == "":
		if first_snapshot and status_label:
			status_label.text = "Pick a bay to build."
		_refresh()
		return
	var room_id: String = _pending_room_id
	_pending_room_id = ""
	var command: Dictionary = snapshot.get("command", {})
	var detail: Dictionary = command.get("detail", {})
	if command.get("type") == "expand-spend" and bool(detail.get("appliedToKernel", false)) \
			and detail.get("roomId") == room_id and (built as Array).has(room_id):
		_show_build_success(room_id, true)
		return
	if status_label:
		status_label.text = "Desktop host did not confirm the build."
	_refresh()


func _on_sidecar_unavailable(message: String) -> void:
	_checking_host = false
	_host_required = _host_required or (_sidecar.is_desktop() and Last100RunState.kernel_materials_synced)
	if not _host_required:
		_bootstrap_bag()
		if status_label:
			status_label.text = "Pick a bay. Builds apply to the offline demo."
	elif _host_snapshot.is_empty() and status_label:
		status_label.text = message
	_refresh()


func _on_sidecar_command_failed(message: String) -> void:
	if _pending_room_id == "":
		if _checking_host:
			_on_sidecar_unavailable(message)
		return
	_pending_room_id = ""
	_checking_host = true
	if status_label:
		status_label.text = "Build rejected or unconfirmed. %s" % message
	_refresh()
	_sidecar.refresh_snapshot()


func _on_continue_pressed() -> void:
	if _pending_room_id != "":
		return
	## Soft fade back so bay fanfare (punch + warm ramp) reads on cutaway load.
	Last100PresentationJuice.change_scene(BUNKER_SCENE)
