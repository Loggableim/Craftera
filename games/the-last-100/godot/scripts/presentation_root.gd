extends Node3D
## Godot presentation root for THE LAST 100.
## Role: godot-presentation (non-authoritative). See ADR-SIM-001.
## Renders snapshots from the JavaScript kernel. Never ticks the world,
## never stores inventories, residents, or other authoritative state.

const DECK_PULSE_LOW := 0.84
const DECK_PULSE_HIGH := 1.12
const DECK_PULSE_SECONDS := 4.2

const RUN_STATE_PATH := "user://last100_run_state.json"
const RUN_STATE_SCRIPT := "res://scripts/run_state.gd"


func _ready() -> void:
	_start_deck_warm_pulse()
	# Continuous loop return path: load run bag → light built bays → merge HUD summary.
	# Sparse starter core vs expandable empty bays (content startingPresent).
	Last100BunkerBayState.apply_starter_bays(self)
	refresh_from_run_state()
	# Curated CC0 Kenney/KayKit meshes + CSG albedo retints (presentation only).
	call_deferred("_apply_looted_props")


func _apply_looted_props() -> void:
	Last100BunkerProps.apply(self)
	Last100BunkerProps.attach_ambient_spark(self)
	Last100BunkerProps.attach_ambient_vent_haze(self)
	# Deferred meshes land under Props after the first bay pass — re-sync so
	# unbuilt expandable bays stay prop-dark and built bays show looted dressing.
	_apply_run_state_bay_progress()
	_apply_room_fire_fx()


func _apply_room_fire_fx() -> void:
	## Smoke/flame juice when Last100RunState reports a burning device bay.
	Last100RunState.ensure_loaded()
	Last100RunState.ensure_room_devices()
	var burning: Array = Last100RunState.burning_room_ids()
	Last100BunkerProps.attach_room_fire(self, burning)
	## Fire-maintenance hook: loop alarm while any bay burns (stub-silent if asset missing).
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("set_fire_alarm"):
		audio.call("set_fire_alarm", not burning.is_empty())


## Called on bunker _ready and after Expand / Inventory / Raid / Incident returns (full reload).
## Loads Last100RunState, lights builtRoomIds, merges Day/mats/attraction into the HUD.
func refresh_from_run_state() -> void:
	_apply_run_state_bay_progress()
	# HostReportStub children finish _ready first; defer so merge lands on the live HUD.
	call_deferred("_merge_run_state_hud_summary")
	call_deferred("_apply_room_fire_fx")
	call_deferred("_apply_sealed_inhabitants")


func _apply_sealed_inhabitants() -> void:
	## ColorRect strip + dormitory stand-ins from sealed Last100RunState.crewRoster.
	Last100BunkerInhabitants.apply(self)


func _apply_run_state_bay_progress() -> void:
	var built: Array = _load_built_room_ids()
	apply_bay_progress(built)


func _load_built_room_ids() -> Array:
	if ClassDB.class_exists("Last100RunState") or ResourceLoader.exists(RUN_STATE_SCRIPT):
		Last100RunState.ensure_loaded()
		return Last100RunState.built_room_ids.duplicate()
	if not FileAccess.file_exists(RUN_STATE_PATH):
		return []
	var file := FileAccess.open(RUN_STATE_PATH, FileAccess.READ)
	if file == null:
		return []
	var parsed: Variant = JSON.parse_string(file.get_as_text())
	file.close()
	if parsed is Dictionary:
		var built: Variant = (parsed as Dictionary).get("builtRoomIds", [])
		if built is Array:
			return built as Array
	return []


func _merge_run_state_hud_summary() -> void:
	## Day N · mats · attract (+ Expand/Attack hints). Presentation only.
	var host := get_node_or_null("HostReportStub")
	if host and host.has_method("reapply_run_state_hud"):
		host.call("reapply_run_state_hud")
		return
	## Preserve any chips already painted — merge_into_hud({}) would wipe them.
	Last100RunState.ensure_loaded()
	var base: Dictionary = {}
	var hud := get_node_or_null("HUD")
	if hud and hud.has_method("get_snapshot"):
		base = hud.call("get_snapshot") as Dictionary
	apply_snapshot(Last100RunState.merge_into_hud(base))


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
