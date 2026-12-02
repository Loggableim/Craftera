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
	var loaded: Dictionary = Last100HostFileBridge.load_host_report()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	var root: Node = get_parent()
	var ok: bool = bool(loaded.get("ok", false))
	if ok and root != null:
		var hud_raw: Variant = data.get("hud", null)
		if root.has_method("apply_snapshot") and hud_raw is Dictionary:
			# Local scavenge food bonus is presentation-only. Kernel stocks stay untouched.
			var hud: Dictionary = hud_raw as Dictionary
			root.apply_snapshot(Last100ScavengeDemoState.apply_presentation_bonus(hud))
		var overlay_raw: Variant = data.get("overlay", null)
		if root.has_method("apply_network_overlay") and overlay_raw is Dictionary:
			root.apply_network_overlay(overlay_raw as Dictionary)
	if bridge_label:
		var label: String = ""
		if from_stub_button and not bool(loaded.get("live", false)):
			label = NODE_STUB
		else:
			label = str(loaded.get("label", ""))
		if Last100ScavengeDemoState.has_result:
			label = "%s | %s" % [label, Last100ScavengeDemoState.reward_summary()]
		bridge_label.text = label
