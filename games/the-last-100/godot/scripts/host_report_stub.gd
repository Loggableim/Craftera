extends CanvasLayer
## godot-presentation Slice A shell.
## Loads a checked-in host report and forwards hud and overlay dictionaries.
## call_node_stub() does not spawn Node. The JS bridge is missing.
## Not a playable game.

const STUB_PATH := "res://data/slice_a_host_report.json"
const MISSING := "JS bridge missing. No host report JSON. Not a playable game."
const LOADED := "JS bridge missing. Checked-in Slice A host report. Not a live simulation."
const NODE_STUB := "JS bridge missing. Node was not called. Showing the checked-in report only."

@onready var bridge_label: Label = $BridgeLabel


func _ready() -> void:
	_apply_file(LOADED)


func call_node_stub() -> void:
	# A future bridge would ask Node for runSliceAScenario. This build does not.
	_apply_file(NODE_STUB)


func _apply_file(loaded_text: String) -> void:
	var data = _read_json(STUB_PATH)
	if not data is Dictionary:
		if bridge_label:
			bridge_label.text = MISSING
		return
	var root := get_parent()
	if root and root.has_method("apply_snapshot") and data.get("hud") is Dictionary:
		root.apply_snapshot(data["hud"])
	if root and root.has_method("apply_network_overlay") and data.get("overlay") is Dictionary:
		root.apply_network_overlay(data["overlay"])
	if bridge_label:
		bridge_label.text = loaded_text


func _read_json(path: String):
	if not FileAccess.file_exists(path):
		return null
	var parsed = JSON.parse_string(FileAccess.get_file_as_string(path))
	if parsed is Dictionary:
		return parsed
	return null
