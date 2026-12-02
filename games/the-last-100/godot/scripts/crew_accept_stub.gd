extends Node
## godot-presentation founding-crew accept stub.
## Prefers a Node-written intro file, then the checked-in stub.
## Does not call Node, does not run crew rules, and does not enable buttons.
## Not a playable game.

func _ready() -> void:
	var shell: Node = _find("CrewBuilderShell")
	var label: Label = _find("BridgeLabel") as Label
	var loaded: Dictionary = Last100HostFileBridge.load_crew()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	if label:
		label.text = str(loaded.get("label", ""))
	var ok: bool = bool(loaded.get("ok", false))
	if shell != null and ok:
		var snapshot: Dictionary = {
			"pointsRemaining": data.get("pointsRemaining", null),
			"crewSize": data.get("crewSize", null),
			"members": data.get("members", []),
		}
		Last100CrewBinder.apply_crew_snapshot(shell, snapshot)


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)

