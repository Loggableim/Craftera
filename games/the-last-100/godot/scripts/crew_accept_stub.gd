extends Node
## godot-presentation founding-crew screen.
## Compose a starting Bewohner roster with creation-point costs (not gold).
## Costs mirror content/founding-crew.json: generalist 8, expert 25, budget 100, min 4.
## Presentation-only — does not call JS founding-crew rules unless Accept uses sidecar.
## File/stub by default. Desktop Accept hits the localhost sidecar.
## Android cannot run the sidecar.

signal roster_selection_changed(person: Dictionary)

const DEFAULT_TEMPLATE := "crew.shape.mixed"
const TIP_LIVE := "Desktop sidecar: accept founding crew via Node. Android cannot run the sidecar."
const TIP_OFF := "Accept crew needs the desktop sidecar. File/stub bridge cannot accept crew."

## Presentation name pool (no third-party art).
const NAME_POOL := [
	"Ash", "Rook", "Mira", "Holt", "Sable", "Quin", "Ivy", "Moss",
	"Reed", "Nyx", "Bram", "Vera", "Joss", "Kite", "Lumen", "Pike",
]

var _sidecar: Last100HostSidecarClient
var _label: Label
var _shell: Node
var _accept_button: Button
var _roster_list: VBoxContainer
var _points_remaining: int = Last100RunState.FOUNDING_BUDGET
var _crew_size: int = 0
var _members: Array = []
var _roster: Array = []
var _selected_id: String = ""
var _generalist_button: Button
var _expert_button: Button
var _name_index: int = 0


func _ready() -> void:
	_shell = _find("CrewBuilderShell")
	_label = _find("BridgeLabel") as Label
	_accept_button = _find("AcceptCrewButton") as Button
	if _shell:
		_roster_list = _shell.find_child("RosterList", true, false) as VBoxContainer
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CrewSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	_set_accept_enabled(false)
	if _accept_button and not _accept_button.pressed.is_connected(_on_accept_pressed):
		_accept_button.pressed.connect(_on_accept_pressed)
	_wire_presentation_adds()
	_wire_roster_actions()
	_load_or_seed_roster()
	_paint_crew()


func _set_accept_enabled(enabled: bool) -> void:
	if _accept_button == null:
		return
	_accept_button.disabled = not enabled
	_accept_button.tooltip_text = TIP_LIVE if enabled else TIP_OFF
	_accept_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _wire_presentation_adds() -> void:
	if _shell == null:
		return
	_generalist_button = _shell.find_child("GeneralistButton", true, false) as Button
	_expert_button = _shell.find_child("ExpertButton", true, false) as Button
	if _generalist_button and not _generalist_button.pressed.is_connected(_on_add_generalist):
		_generalist_button.pressed.connect(_on_add_generalist)
	if _expert_button and not _expert_button.pressed.is_connected(_on_add_expert):
		_expert_button.pressed.connect(_on_add_expert)
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)


func _wire_roster_actions() -> void:
	if _shell == null:
		return
	Last100CrewBinder.set_roster_action_buttons(_shell, true)
	_connect_shell_button("RemoveLastButton", _on_remove_last)
	_connect_shell_button("SealRosterButton", _on_seal_roster)
	_connect_shell_button("TemplateScavengerButton", _on_preset_scavenger)
	_connect_shell_button("TemplateMixedButton", _on_preset_mixed)


func _connect_shell_button(node_name: String, callable: Callable) -> void:
	var button := _shell.find_child(node_name, true, false) as Button
	if button and not button.pressed.is_connected(callable):
		button.pressed.connect(callable)


func _load_or_seed_roster() -> void:
	Last100RunState.ensure_loaded()
	var saved: Array = Last100RunState.get_crew_roster()
	if not saved.is_empty():
		_roster = []
		for row in saved:
			if row is Dictionary:
				_roster.append((row as Dictionary).duplicate(true))
		_rebuild_aggregates_from_roster()
		if _label:
			_label.text = "Loaded local founding roster (%s). Creation points are not gold. Not kernel." % str(_roster.size())
		return
	## Seed recommended scavenger team (4× generalist = 32 pts).
	_apply_file_crew_seed()
	if _roster.is_empty():
		_apply_preset_counts({"generalist": 4})
		if _label:
			_label.text = "Seeded scavenger seal team (4× generalist = 32 pts). Edit looks below. Not founding-crew rules."


func _apply_file_crew_seed() -> void:
	## Prefer live intro-flow for aggregate display; still expand into individuals when empty.
	var loaded: Dictionary = Last100HostFileBridge.load_crew()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	if _label:
		_label.text = "%s | Hire with creation points (not gold). Presentation roster." % str(loaded.get("label", ""))
	if bool(loaded.get("ok", false)) and _roster.is_empty():
		_ingest_crew_dict(data)
		## Expand aggregate members into individuals when roster empty.
		if _roster.is_empty() and not _members.is_empty():
			var counts := {}
			for entry in _members:
				if entry is Dictionary:
					counts[str(entry.get("archetype", ""))] = int(entry.get("count", 0))
			_apply_preset_counts(counts)


func _ingest_crew_dict(data: Dictionary) -> void:
	var points_raw: Variant = data.get("pointsRemaining", Last100RunState.FOUNDING_BUDGET)
	if points_raw is int:
		_points_remaining = points_raw
	elif points_raw is float:
		_points_remaining = int(points_raw)
	else:
		_points_remaining = Last100RunState.FOUNDING_BUDGET
	var size_raw: Variant = data.get("crewSize", 0)
	if size_raw is int:
		_crew_size = size_raw
	elif size_raw is float:
		_crew_size = int(size_raw)
	else:
		_crew_size = 0
	var members_raw: Variant = data.get("members", [])
	_members = []
	if members_raw is Array:
		for entry in members_raw:
			if entry is Dictionary:
				_members.append({
					"archetype": str(entry.get("archetype", "")),
					"count": int(entry.get("count", 0)),
				})


func _rebuild_aggregates_from_roster() -> void:
	var counts := {"generalist": 0, "expert": 0}
	for row in _roster:
		if not row is Dictionary:
			continue
		var arch := str((row as Dictionary).get("archetype", "generalist"))
		counts[arch] = int(counts.get(arch, 0)) + 1
	_members = []
	for arch in ["generalist", "expert"]:
		if int(counts.get(arch, 0)) > 0:
			_members.append({"archetype": arch, "count": int(counts[arch])})
	_crew_size = _roster.size()
	_points_remaining = Last100RunState.FOUNDING_BUDGET - _spent()


func _spent() -> int:
	var total := 0
	for row in _roster:
		if row is Dictionary:
			total += Last100RunState.archetype_cost(str((row as Dictionary).get("archetype", "generalist")))
	return total


func _paint_crew() -> void:
	_rebuild_aggregates_from_roster()
	if _shell == null:
		return
	Last100CrewBinder.apply_crew_snapshot(_shell, {
		"pointsRemaining": _points_remaining,
		"spent": _spent(),
		"budget": Last100RunState.FOUNDING_BUDGET,
		"crewSize": _crew_size,
		"members": _members,
	})
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)
	Last100CrewBinder.set_roster_action_buttons(_shell, true)
	_paint_roster_list()
	_emit_selection()


func _paint_roster_list() -> void:
	if _roster_list == null:
		return
	for child in _roster_list.get_children():
		child.queue_free()
	for row in _roster:
		if not row is Dictionary:
			continue
		var person: Dictionary = row as Dictionary
		var row_btn := Button.new()
		row_btn.custom_minimum_size = Vector2(48, 40)
		row_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row_btn.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		var arch := str(person.get("archetype", "generalist"))
		var cost := Last100RunState.archetype_cost(arch)
		row_btn.text = "%s · %s · %s · %spts" % [
			str(person.get("displayName", "Bewohner")),
			arch,
			str(person.get("roleTag", "scavenge")),
			str(cost),
		]
		row_btn.tooltip_text = "Select to edit look. Presentation only."
		var person_id := str(person.get("id", ""))
		if person_id == _selected_id:
			row_btn.modulate = Color(1.0, 0.92, 0.7, 1.0)
		row_btn.pressed.connect(_on_select_person.bind(person_id))
		## Mini portrait strip as ColorRect children via HBox.
		var wrap := HBoxContainer.new()
		wrap.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		wrap.add_theme_constant_override("separation", 6)
		var portrait := _make_portrait(person)
		wrap.add_child(portrait)
		wrap.add_child(row_btn)
		_roster_list.add_child(wrap)


func _make_portrait(person: Dictionary) -> Control:
	var box := Control.new()
	box.custom_minimum_size = Vector2(36, 40)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var skin := ColorRect.new()
	skin.position = Vector2(6, 12)
	skin.size = Vector2(24, 26)
	skin.color = Last100RunState.skin_tone_color(int(person.get("skinTone", 2)))
	skin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var hair := ColorRect.new()
	hair.position = Vector2(7, 4)
	hair.size = Vector2(22, 12)
	hair.color = Last100RunState.hair_tone_color(int(person.get("hairTone", 1)))
	hair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var eye := ColorRect.new()
	eye.position = Vector2(14, 18)
	eye.size = Vector2(8, 6)
	eye.color = Last100RunState.eye_tone_color(int(person.get("eyeTone", 3)))
	eye.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(skin)
	box.add_child(hair)
	box.add_child(eye)
	return box


func _emit_selection() -> void:
	if _roster.is_empty():
		_selected_id = ""
		roster_selection_changed.emit({})
		return
	var selected: Dictionary = {}
	for row in _roster:
		if row is Dictionary and str((row as Dictionary).get("id", "")) == _selected_id:
			selected = (row as Dictionary).duplicate(true)
			break
	if selected.is_empty():
		selected = (_roster[0] as Dictionary).duplicate(true)
		_selected_id = str(selected.get("id", ""))
	roster_selection_changed.emit(selected)


func _on_select_person(person_id: String) -> void:
	_selected_id = person_id
	_paint_roster_list()
	_emit_selection()


func _next_name() -> String:
	var name := NAME_POOL[_name_index % NAME_POOL.size()]
	_name_index += 1
	return name


func _add_presentation_member(archetype: String, cost: int) -> void:
	if _points_remaining < cost:
		if _label:
			_label.text = "Need %s creation points (have %s). Points are not gold. Not founding-crew rules." % [str(cost), str(_points_remaining)]
		return
	var person := {
		"id": "bewohner.%s" % str(_roster.size() + 1 + Time.get_ticks_msec() % 1000),
		"displayName": _next_name(),
		"archetype": archetype,
		"roleTag": "scavenge" if archetype == "generalist" else "repair",
		"skinTone": (_roster.size() * 2) % Last100RunState.SKIN_TONES.size(),
		"hairTone": (_roster.size() * 3) % Last100RunState.HAIR_TONES.size(),
		"eyeTone": (_roster.size() + 3) % Last100RunState.EYE_TONES.size(),
		"creationPointCost": cost,
	}
	_roster.append(person)
	_selected_id = str(person["id"])
	_persist_roster(false)
	_paint_crew()
	if _label:
		_label.text = "Hired %s (%s, %s pts). Remaining %s. Presentation-only — not founding-crew rules / not kernel." % [
			str(person["displayName"]),
			archetype,
			str(cost),
			str(_points_remaining),
		]


func _on_add_generalist() -> void:
	_add_presentation_member("generalist", Last100RunState.GENERALIST_COST)


func _on_add_expert() -> void:
	_add_presentation_member("expert", Last100RunState.EXPERT_COST)


func _on_remove_last() -> void:
	if _roster.is_empty():
		if _label:
			_label.text = "Roster empty — nothing to remove."
		return
	var removed: Dictionary = _roster.pop_back()
	if str(removed.get("id", "")) == _selected_id:
		_selected_id = ""
	_persist_roster(false)
	_paint_crew()
	if _label:
		_label.text = "Removed %s. Refunded creation points. Remaining %s." % [
			str(removed.get("displayName", "Bewohner")),
			str(_points_remaining),
		]


func _on_seal_roster() -> void:
	if _roster.size() < Last100RunState.FOUNDING_MIN_SIZE:
		if _label:
			_label.text = "Need at least %s Bewohner (have %s). Seal blocked." % [
				str(Last100RunState.FOUNDING_MIN_SIZE),
				str(_roster.size()),
			]
		return
	_persist_roster(true)
	_paint_crew()
	if _label:
		_label.text = "Sealed local roster size %s · spent %s / %s. Next → bunker. Sidecar Accept still optional on desktop." % [
			str(_roster.size()),
			str(_spent()),
			str(Last100RunState.FOUNDING_BUDGET),
		]


func _on_preset_scavenger() -> void:
	_apply_preset_counts({"generalist": 4})
	if _label:
		_label.text = "Preset scavenger seal team (4×8 = 32 pts). Presentation only."


func _on_preset_mixed() -> void:
	_apply_preset_counts({"expert": 2, "generalist": 6})
	if _label:
		_label.text = "Preset mixed crew (2×25 + 6×8 = 98 pts). Presentation only."


func _apply_preset_counts(counts: Dictionary) -> void:
	_roster = []
	_name_index = 0
	for arch in ["expert", "generalist"]:
		var n: int = int(counts.get(arch, 0))
		for _i in range(n):
			var cost := Last100RunState.archetype_cost(arch)
			_roster.append({
				"id": "bewohner.%s" % str(_roster.size() + 1),
				"displayName": _next_name(),
				"archetype": arch,
				"roleTag": "repair" if arch == "expert" else "scavenge",
				"skinTone": (_roster.size() * 2) % Last100RunState.SKIN_TONES.size(),
				"hairTone": (_roster.size() * 3) % Last100RunState.HAIR_TONES.size(),
				"eyeTone": (_roster.size() + 3) % Last100RunState.EYE_TONES.size(),
				"creationPointCost": cost,
			})
	if not _roster.is_empty():
		_selected_id = str((_roster[0] as Dictionary).get("id", ""))
	_persist_roster(false)
	_paint_crew()


func _persist_roster(force_save_message: bool) -> void:
	Last100RunState.set_crew_roster(_roster)
	_rebuild_aggregates_from_roster()
	if force_save_message:
		pass


func apply_look_update(person: Dictionary) -> void:
	## Called by Bewohner look editor when the selected hire is customized.
	if person.is_empty():
		return
	var id := str(person.get("id", ""))
	if id == "":
		return
	## Keep hire archetype (and cost) stable — look panel may not reclass for free.
	for i in range(_roster.size()):
		var row: Variant = _roster[i]
		if row is Dictionary and str((row as Dictionary).get("id", "")) == id:
			var kept_arch := str((row as Dictionary).get("archetype", "generalist"))
			var next: Dictionary = person.duplicate(true)
			next["id"] = id
			next["archetype"] = kept_arch
			next["creationPointCost"] = Last100RunState.archetype_cost(kept_arch)
			_roster[i] = Last100RunState.upsert_bewohner(next)
			_selected_id = id
			## upsert already saved; keep in-memory roster aligned
			_persist_roster(false)
			_paint_crew()
			return


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_set_accept_enabled(true)
	var crew_raw: Variant = snapshot.get("crew", {})
	var crew: Dictionary = crew_raw if crew_raw is Dictionary else {}
	## Keep local roster as the presentation source of truth; only refresh labels from sidecar notes.
	if _label:
		var cmd_raw: Variant = snapshot.get("command", {})
		var accepted: bool = cmd_raw is Dictionary and str((cmd_raw as Dictionary).get("type", "")) == "accept-crew"
		var size: Variant = crew.get("crewSize", _crew_size)
		if accepted:
			_label.text = "Desktop sidecar accepted crew size %s. Local roster still in run state. Android cannot run this." % str(size)
		else:
			_label.text = "Desktop sidecar connected. Local roster spent %s / %s. Accept posts sealed roster (or template) to Node." % [
				str(_spent()),
				str(Last100RunState.FOUNDING_BUDGET),
			]
	_paint_crew()


func _on_sidecar_unavailable(message: String) -> void:
	_set_accept_enabled(false)
	if _label and message != "":
		_label.text = "Local roster active (presentation). %s" % message


func _on_command_failed(message: String) -> void:
	if _sidecar == null or not _sidecar.connected:
		_set_accept_enabled(false)
	if _label:
		_label.text = "Sidecar crew command failed: %s" % message


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.is_desktop() or not _sidecar.connected:
		_set_accept_enabled(false)
		if _label:
			_label.text = "Accept crew needs a live desktop sidecar. Local Seal roster still works."
		return
	_persist_roster(true)
	var payload: Dictionary = Last100RunState.founding_accept_payload(DEFAULT_TEMPLATE)
	var template := str(payload.get("templateId", DEFAULT_TEMPLATE))
	var residents_raw: Variant = payload.get("residents", [])
	var resident_count := 0
	if residents_raw is Array:
		resident_count = (residents_raw as Array).size()
	if _label:
		if resident_count > 0:
			_label.text = "Posting sealed roster (%s) to desktop sidecar (%s)…" % [str(resident_count), template]
		else:
			_label.text = "Posting founding template %s (no sealed roster)…" % template
	_sidecar.accept_crew(template, payload)


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)
