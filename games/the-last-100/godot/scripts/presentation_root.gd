extends Node3D
## Godot presentation root for THE LAST 100.
## Role: godot-presentation (non-authoritative). See ADR-SIM-001.
## Renders snapshots from the JavaScript kernel. Never ticks the world,
## never stores inventories, residents, or other authoritative state.

func apply_snapshot(_snapshot: Dictionary) -> void:
	# SIM-10 will bind this to an authoritative host. Do not invent bunker state.
	pass


func submit_command(_type: String, _payload: Dictionary) -> void:
	# Command envelopes go to an in-process host. This node must not apply rules.
	pass
