extends Node3D
## Godot presentation root for THE LAST 100.
## Role: godot-presentation (non-authoritative). See ADR-SIM-001.
## Renders snapshots from the JavaScript kernel. Never ticks the world,
## never stores inventories, residents, or other authoritative state.

func apply_snapshot(snapshot: Dictionary) -> void:
	# Forwards a host Dictionary to the HUD binder. Does not invent bunker state.
	var hud := get_node_or_null("HUD")
	if hud and hud.has_method("apply_snapshot"):
		hud.apply_snapshot(snapshot)


func apply_network_overlay(graph: Dictionary) -> void:
	# Draws temporary ghost lines. Does not route networks or invent edges.
	var overlay := get_node_or_null("NetworkOverlay")
	if overlay and overlay.has_method("apply_network_overlay"):
		overlay.apply_network_overlay(graph)


func submit_command(_type: String, _payload: Dictionary) -> void:
	# Command envelopes go to an in-process host. This node must not apply rules.
	pass
