extends Node
## godot-presentation founding-crew screen.
## File/stub by default. On desktop, Accept crew hits the localhost sidecar.
## Add generalist / Add expert are presentation-only counters (honest labels).
## Android cannot run the sidecar. Incomplete demo.

const DEFAULT_TEMPLATE := "crew.shape.mixed"
const TIP_LIVE := "Desktop sidecar: accept founding crew via Node. Android cannot run the sidecar."
const TIP_OFF := "Accept crew needs the desktop sidecar. File/stub bridge cannot accept crew."

var _sidecar: Last100HostSidecarClient
var _label: Label
var _shell: Node
var _accept_button: Button
var _points_remaining: int = 0
var _crew_size: int = 0
var _members: Array = []
var _generalist_button: Button
var _expert_button: Button


func _ready() -> void:
	_shell = _find("CrewBuilderShell")
	_label = _find("BridgeLabel") as Label
	_accept_button = _find("AcceptCrewButton") as Button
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
	_apply_file_crew()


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


func _apply_file_crew() -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_crew()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	if _label:
		_label.text = "%s | Add generalist/expert are presentation-only counters." % str(loaded.get("label", ""))
	var ok: bool = bool(loaded.get("ok", false))
	if ok:
		_ingest_crew_dict(data)
	_paint_crew()
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)


func _ingest_crew_dict(data: Dictionary) -> void:
	var points_raw: Variant = data.get("pointsRemaining", 0)
	if points_raw is int:
		_points_remaining = points_raw
	elif points_raw is float:
		_points_remaining = int(points_raw)
	else:
		_points_remaining = 0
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


func _paint_crew() -> void:
	if _shell == null:
		return
	Last100CrewBinder.apply_crew_snapshot(_shell, {
		"pointsRemaining": _points_remaining,
		"crewSize": _crew_size,
		"members": _members,
	})
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)


func _member_count(archetype: String) -> int:
	for entry in _members:
		if entry is Dictionary and str(entry.get("archetype", "")) == archetype:
			return int(entry.get("count", 0))
	return 0


func _set_member_count(archetype: String, count: int) -> void:
	for i in range(_members.size()):
		var entry: Variant = _members[i]
		if entry is Dictionary and str((entry as Dictionary).get("archetype", "")) == archetype:
			(entry as Dictionary)["count"] = count
			_members[i] = entry
			return
	_members.append({"archetype": archetype, "count": count})


func _add_presentation_member(archetype: String, cost: int) -> void:
	if _points_remaining < cost:
		if _label:
			_label.text = "Presentation counter: need %s creation point(s). Remaining %s. Not founding-crew rules." % [str(cost), str(_points_remaining)]
		return
	_points_remaining -= cost
	_crew_size += 1
	_set_member_count(archetype, _member_count(archetype) + 1)
	_paint_crew()
	if _label:
		_label.text = "Presentation-only add %s. size %s, points %s. Not founding-crew rules / not kernel." % [
			archetype,
			str(_crew_size),
			str(_points_remaining),
		]


func _on_add_generalist() -> void:
	_add_presentation_member("generalist", 1)


func _on_add_expert() -> void:
	_add_presentation_member("expert", 1)


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_set_accept_enabled(true)
	var crew_raw: Variant = snapshot.get("crew", {})
	var crew: Dictionary = crew_raw if crew_raw is Dictionary else {}
	if not crew.is_empty():
		_ingest_crew_dict(crew)
		_paint_crew()
	if _label:
		var cmd_raw: Variant = snapshot.get("command", {})
		var accepted: bool = cmd_raw is Dictionary and str((cmd_raw as Dictionary).get("type", "")) == "accept-crew"
		var size: Variant = crew.get("crewSize", _crew_size)
		if accepted:
			_label.text = "Desktop sidecar accepted crew size %s. Next opens the bunker. Android cannot run this." % str(size)
		else:
			_label.text = "Desktop sidecar connected. Accept crew talks to Node. size %s. Add buttons stay presentation-only." % str(size)


func _on_sidecar_unavailable(message: String) -> void:
	_set_accept_enabled(false)
	_apply_file_crew()
	if _label and message != "":
		_label.text = "%s | %s" % [_label.text, message]


func _on_command_failed(message: String) -> void:
	# Keep Accept honest: a failed command may have dropped the sidecar link.
	if _sidecar == null or not _sidecar.connected:
		_set_accept_enabled(false)
	if _label:
		_label.text = "Sidecar crew command failed: %s" % message


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.is_desktop() or not _sidecar.connected:
		_set_accept_enabled(false)
		if _label:
			_label.text = "Accept crew needs a live desktop sidecar. File/stub bridge only."
		return
	_sidecar.accept_crew(DEFAULT_TEMPLATE)


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)
