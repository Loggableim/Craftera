extends Node
## godot-presentation founding-crew accept stub.
## Loads the checked-in intro-flow shape and copies it onto the shell.
## Does not call Node, does not run crew rules, and does not enable buttons.
## Not a playable game.

const STUB_PATH := "res://data/intro_flow_stub.json"
const MISSING := "JS bridge missing. No intro-flow stub. Not a live crew accept."


func _ready() -> void:
	var shell := _find("CrewBuilderShell")
	var label := _find("BridgeLabel") as Label
	var data := _read_json(STUB_PATH)
	if data == null:
		if label:
			label.text = MISSING
		return
	if label:
		label.text = "JS bridge missing. Checked-in intro-flow stub for %s. Not a live accept." % str(data.get("templateId", "—"))
	if shell:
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


func _read_json(path: String):
	if not FileAccess.file_exists(path):
		return null
	var text := FileAccess.get_file_as_string(path)
	var parsed = JSON.parse_string(text)
	if parsed is Dictionary:
		return parsed
	return null
