extends Node
## godot-presentation founding-crew accept stub.
## Prefers a Node-written intro file, then the checked-in stub.
## Does not call Node, does not run crew rules, and does not enable buttons.
## Not a playable game.

func _ready() -> void:
	var shell := _find("CrewBuilderShell")
	var label := _find("BridgeLabel") as Label
	var loaded := Last100HostFileBridge.load_crew()
	var data: Dictionary = loaded.get("data", {})
	if label:
		label.text = str(loaded.get("label", ""))
	if shell and loaded.get("ok", false):
		Last100CrewBinder.apply_crew_snapshot(shell, {
			"pointsRemaining": data.get("pointsRemaining", null),
			"crewSize": data.get("crewSize", null),
			"members": data.get("members", []),
		})


func _find(node_name: String) -> Node:
	var root := get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)

