extends Node
## godot-presentation founding-crew screen.
## File/stub by default. On desktop, Accept crew hits the localhost sidecar.
## Android cannot run the sidecar. Incomplete demo.

const DEFAULT_TEMPLATE := "crew.shape.mixed"

@onready var _accept_button: Button = get_parent().find_child("AcceptCrewButton", true, false) if get_parent() else null

var _sidecar: Last100HostSidecarClient
var _label: Label
var _shell: Node


func _ready() -> void:
	_shell = _find("CrewBuilderShell")
	_label = _find("BridgeLabel") as Label
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CrewSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	if _accept_button:
		_accept_button.disabled = true
		if not _accept_button.pressed.is_connected(_on_accept_pressed):
			_accept_button.pressed.connect(_on_accept_pressed)
	_apply_file_crew()


func _apply_file_crew() -> void:
	var loaded: Dictionary = Last100HostFileBridge.load_crew()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	if _label:
		_label.text = str(loaded.get("label", ""))
	var ok: bool = bool(loaded.get("ok", false))
	if _shell != null and ok:
		Last100CrewBinder.apply_crew_snapshot(_shell, {
			"pointsRemaining": data.get("pointsRemaining", null),
			"crewSize": data.get("crewSize", null),
			"members": data.get("members", []),
		})


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	if _accept_button:
		_accept_button.disabled = false
	var crew_raw: Variant = snapshot.get("crew", {})
	var crew: Dictionary = crew_raw if crew_raw is Dictionary else {}
	if _shell != null and not crew.is_empty():
		Last100CrewBinder.apply_crew_snapshot(_shell, {
			"pointsRemaining": crew.get("pointsRemaining", null),
			"crewSize": crew.get("crewSize", null),
			"members": crew.get("members", []),
		})
	if _label:
		var cmd := snapshot.get("command", {})
		var accepted := cmd is Dictionary and str(cmd.get("type", "")) == "accept-crew"
		var size := crew.get("crewSize", "—")
		if accepted:
			_label.text = "Desktop sidecar accepted crew size %s. Next opens the bunker. Android cannot run this." % str(size)
		else:
			_label.text = "Desktop sidecar connected. Accept crew talks to Node. size %s." % str(size)


func _on_sidecar_unavailable(message: String) -> void:
	if _accept_button:
		_accept_button.disabled = true
	_apply_file_crew()
	if _label and message != "":
		_label.text = "%s | %s" % [_label.text, message]


func _on_command_failed(message: String) -> void:
	if _label:
		_label.text = "Sidecar crew command failed: %s" % message


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.is_desktop():
		return
	_sidecar.accept_crew(DEFAULT_TEMPLATE)


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)
