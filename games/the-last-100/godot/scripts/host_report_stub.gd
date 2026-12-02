extends CanvasLayer
## godot-presentation Slice A shell.
## Loads a checked-in host report and forwards hud and overlay dictionaries.
## call_node_stub() does not spawn Node. The JS bridge is missing.
## Not a playable game.

const NODE_STUB := "JS bridge missing. Node was not called. Showing the checked-in report only."

@onready var bridge_label: Label = $BridgeLabel


func _ready() -> void:
	_apply_loaded(false)


func call_node_stub() -> void:
	# Reloads a file if the Node helper already wrote one. Does not spawn Node.
	_apply_loaded(true)


func _apply_loaded(from_stub_button: bool) -> void:
	var loaded := Last100HostFileBridge.load_host_report()
	var data: Dictionary = loaded.get("data", {})
	var root := get_parent()
	if loaded.get("ok", false):
		if root and root.has_method("apply_snapshot") and data.get("hud") is Dictionary:
			root.apply_snapshot(data["hud"])
		if root and root.has_method("apply_network_overlay") and data.get("overlay") is Dictionary:
			root.apply_network_overlay(data["overlay"])
	if bridge_label:
		if from_stub_button and not loaded.get("live", false):
			bridge_label.text = NODE_STUB
		else:
			bridge_label.text = str(loaded.get("label", ""))
