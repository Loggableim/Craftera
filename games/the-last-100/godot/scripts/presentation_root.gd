extends Node3D
## Godot presentation root for THE LAST 100.
## Role: godot-presentation (non-authoritative). See ADR-SIM-001.
## Renders snapshots from the JavaScript kernel. Never ticks the world,
## never stores inventories, residents, or other authoritative state.

const DECK_PULSE_LOW := 0.88
const DECK_PULSE_HIGH := 1.08
const DECK_PULSE_SECONDS := 3.6


func _ready() -> void:
	_start_deck_warm_pulse()
	# Sparse starter core vs expandable empty bays (content startingPresent).
	Last100BunkerBayState.apply_starter_bays(self)


func _start_deck_warm_pulse() -> void:
	# Cheap ambient motion only — no simulation. Soft energy sway on deck key lights.
	var lights: Array[OmniLight3D] = []
	for node_name in ["DeckWarmLower", "DeckWarmUpper"]:
		var light := get_node_or_null(node_name) as OmniLight3D
		if light:
			lights.append(light)
	if lights.is_empty():
		return
	for light in lights:
		var base: float = light.light_energy
		var tween := create_tween()
		tween.set_loops()
		tween.tween_property(light, "light_energy", base * DECK_PULSE_HIGH, DECK_PULSE_SECONDS).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
		tween.tween_property(light, "light_energy", base * DECK_PULSE_LOW, DECK_PULSE_SECONDS).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


func apply_snapshot(snapshot: Dictionary) -> void:
	# Forwards a host Dictionary to the HUD binder. Does not invent bunker state.
	var hud := get_node_or_null("HUD")
	if hud and hud.has_method("apply_snapshot"):
		hud.apply_snapshot(snapshot)
	# Optional host field: builtRoomIds / built_room_ids lights completed expansions.
	var built: Variant = snapshot.get("builtRoomIds", snapshot.get("built_room_ids", null))
	if built is Array:
		apply_bay_progress(built)


func apply_bay_progress(built_room_ids: Array) -> void:
	# Presentation-only: light expandable bays the host reports as built.
	Last100BunkerBayState.apply_bay_progress(self, built_room_ids)


func apply_network_overlay(graph: Dictionary) -> void:
	# Draws temporary ghost lines. Does not route networks or invent edges.
	var overlay := get_node_or_null("NetworkOverlay")
	if overlay and overlay.has_method("apply_network_overlay"):
		overlay.apply_network_overlay(graph)


func submit_command(_type: String, _payload: Dictionary) -> void:
	# Command envelopes go to an in-process host. This node must not apply rules.
	pass


func go_next() -> void:
	# Forwards to the flow bar. Opens the attack interstitial. Not combat.
	var flow := get_node_or_null("FlowChrome")
	if flow and flow.has_method("go_next"):
		flow.go_next()


func go_back() -> void:
	# Forwards to the flow bar. Scene change only; does not rewind a host snapshot.
	var flow := get_node_or_null("FlowChrome")
	if flow and flow.has_method("go_back"):
		flow.go_back()
