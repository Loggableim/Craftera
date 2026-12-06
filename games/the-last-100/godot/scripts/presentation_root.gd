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
const DORMITORY_VIEW_PATH := "res://scripts/dormitory_view.gd"
const SUPPLY_SHIFT_VIEW_PATH := "res://scenes/ventilation_view.tscn"
const RADIO_SCENE_PATH := "res://scenes/offline_radio.tscn"
var _offline_shortage_projection := OS.has_feature("android")
var _dormitory_view_script: Script
var _supply_shift_scene: PackedScene
var _radio_scene: PackedScene


func _ready() -> void:
	_start_deck_warm_pulse()
	# Continuous loop return path: load run bag → light built bays → merge HUD summary.
	# refresh_from_run_state() applies starter + built bay visibility in a single pass.
	refresh_from_run_state()
	# Stage backdrops and incremental props starting after Frame 1 so initial CSG
	# builds and HUD bind do not contend with worker-thread asset decoding.
	call_deferred("_begin_deferred_bunker_dressing")
	if OS.has_feature("android"):
		_attach_dormitory_view()
		_attach_ventilation_view()
		_attach_water_treatment_view()
		_attach_hydroponics_view()
		_attach_generator_view()
		_attach_offline_radio()


func _load_dormitory_view_script() -> Script:
	if _dormitory_view_script == null:
		_dormitory_view_script = load(DORMITORY_VIEW_PATH) as Script
	return _dormitory_view_script


func _load_supply_shift_scene() -> PackedScene:
	if _supply_shift_scene == null:
		_supply_shift_scene = load(SUPPLY_SHIFT_VIEW_PATH) as PackedScene
	return _supply_shift_scene


func _load_radio_scene() -> PackedScene:
	if _radio_scene == null:
		_radio_scene = load(RADIO_SCENE_PATH) as PackedScene
	return _radio_scene


func _attach_offline_radio() -> CanvasLayer:
	var view := _load_radio_scene().instantiate() as CanvasLayer
	add_child(view)
	var actions := $ScavengeDemo
	var hidden_layers: Array[CanvasLayer] = []
	actions.radio_requested.connect(func() -> void:
		for path in ["HUD", "ScavengeDemo", "FlowChrome", "HostReportStub", "NetworkOverlay/OverlayToggles", Last100BunkerInhabitants.STRIP_NAME]:
			var overlay := get_node_or_null(path) as CanvasLayer
			if overlay and overlay.visible:
				hidden_layers.append(overlay)
				overlay.hide()
		view.open(Last100RunState.offline_radio_state())
	)
	view.choice_requested.connect(_choose_offline_radio.bind(view))
	view.closed.connect(func() -> void:
		for overlay in hidden_layers:
			overlay.show()
		hidden_layers.clear()
		actions.restore_radio_focus()
	)
	return view


func _choose_offline_radio(choice_id: String, view: CanvasLayer) -> void:
	var result := Last100RunState.choose_offline_radio(choice_id)
	if result.ok:
		view.apply_state(Last100RunState.offline_radio_state())
		_refresh_device_status_ui()
		_merge_run_state_hud_summary()
	else:
		view.apply_state(Last100RunState.offline_radio_state(), _radio_choice_rejection(str(result.reason)))


func _radio_choice_rejection(reason: String) -> String:
	match reason:
		"too-early": return "Listen again on day 4."
		"fire": return "Put out the fire before returning to the radio."
		"power": return "There isn't enough power for that call."
		"water": return "The trade needs four water in reserve."
		"busy": return "Finish the current operation before using the radio."
		"save-failed": return "The choice couldn't be saved. Try again."
		_: return "That radio choice is unavailable."


func _attach_dormitory_view() -> CanvasLayer:
	var view := _load_dormitory_view_script().new() as CanvasLayer
	view.name = "DormitoryView"
	add_child(view)
	var rig := $CameraRig
	var camera: Camera3D = $CameraRig/Camera3D
	var room: Node3D = $"BunkerShell/Rooms/room.dormitory"
	rig.room_tap.connect(func(screen_position: Vector2) -> void:
		view.try_open_at(screen_position, camera, room)
	)
	var actions := get_node_or_null("ScavengeDemo")
	if actions and actions.has_signal("dormitory_requested"):
		actions.connect("dormitory_requested", view.open)
	view.bunks_built.connect(refresh_from_run_state)
	return view


func _attach_ventilation_view() -> CanvasLayer:
	return _attach_supply_shift_view("air", $"BunkerShell/Rooms/room.ventilation", $ScavengeDemo.ventilation_requested)


func _attach_water_treatment_view() -> CanvasLayer:
	return _attach_supply_shift_view("water", $"BunkerShell/Rooms/room.water-treatment", $ScavengeDemo.water_treatment_requested)


func _attach_hydroponics_view() -> CanvasLayer:
	return _attach_supply_shift_view("food", $"BunkerShell/Rooms/room.hydroponics", $ScavengeDemo.hydroponics_requested)


func _attach_generator_view() -> CanvasLayer:
	return _attach_supply_shift_view("power", $"BunkerShell/Rooms/room.generator", $ScavengeDemo.generator_requested)


func _attach_supply_shift_view(resource: String, room: Node3D, action: Signal) -> CanvasLayer:
	var view := _load_supply_shift_scene().instantiate() as CanvasLayer
	view.configure_station(resource)
	add_child(view)
	if resource == "power":
		view.generation_requested.connect(_run_offline_generator.bind(view))
		view.fuel_requested.connect($ScavengeDemo._on_power_pressed)
		view.upgrade_requested.connect(_upgrade_supply_room.bind(resource, view))
	else:
		view.operator_requested.connect(_assign_supply_operator.bind(resource, view))
		view.upgrade_requested.connect(_upgrade_supply_room.bind(resource, view))
	var open_view := func() -> void: view.open(_supply_shift_snapshot(resource))
	var rig := $CameraRig
	var camera: Camera3D = $CameraRig/Camera3D
	rig.room_tap.connect(func(screen_position: Vector2) -> void:
		if resource == "food" and not Last100RunState.has_built_room(Last100RunState.HYDROPONICS_ROOM_ID):
			return
		if _tap_hits_supply_room(screen_position, camera, room):
			open_view.call()
	)
	action.connect(open_view)
	return view


func _tap_hits_supply_room(screen_position: Vector2, camera: Camera3D, room: Node3D) -> bool:
	if not room.is_visible_in_tree():
		return false
	var origin := camera.project_ray_origin(screen_position)
	var start := room.to_local(origin)
	var end := room.to_local(origin + camera.project_ray_normal(screen_position))
	var direction := end - start
	if is_zero_approx(direction.z):
		return false
	var distance := (2.9 - start.z) / direction.z
	var point := start + direction * distance
	return distance > 0.0 and absf(point.x) <= 3.42 and absf(point.y) <= 1.94


func _assign_supply_operator(id: String, resource: String, view: CanvasLayer) -> void:
	var saved: bool
	match resource:
		"food": saved = Last100RunState.set_hydroponics_operator(id)
		"water": saved = Last100RunState.set_water_treatment_operator(id)
		_: saved = Last100RunState.set_ventilation_operator(id)
	var snapshot := _supply_shift_snapshot(resource)
	if not saved:
		snapshot["assignmentError"] = "Could not save the assignment. Try again."
		if not id.is_empty():
			var assignments := {
				"air": [Last100RunState.ventilation_state().operatorId, "ventilation"],
				"water": [Last100RunState.water_treatment_state().operatorId, "water treatment"],
				"food": [Last100RunState.hydroponics_state().operatorId, "hydroponics"],
			}
			for station in assignments:
				if station != resource and assignments[station][0] == id:
					snapshot["assignmentError"] = "This crew member is assigned to %s. Free that post first." % assignments[station][1]
					break
	view.apply_snapshot(snapshot)
	if saved:
		_refresh_device_status_ui()
		_merge_run_state_hud_summary()


func _upgrade_supply_room(resource: String, view: CanvasLayer) -> void:
	var rooms := {"air": "room.ventilation", "water": "room.water-treatment", "food": "room.hydroponics", "power": "room.generator"}
	if not rooms.has(resource):
		return
	if Last100RunState.upgrade_supply_room(rooms[resource]):
		await Last100BunkerProps.preload_support_upgrade_art(self)
		if not is_inside_tree() or not is_instance_valid(view):
			return
		Last100BunkerProps.apply_support_upgrades(self)
	view.apply_snapshot(_supply_shift_snapshot(resource))
	_refresh_device_status_ui()
	_merge_run_state_hud_summary()


func _attach_shift_history(last_day: Dictionary, snapshot: Dictionary) -> void:
	var name: Variant = last_day.get("operatorNameAtShift")
	if name is String and not name.strip_edges().is_empty():
		snapshot["operatorNameAtShift"] = name
	var past_day: Variant = last_day.get("day")
	if (past_day is int or past_day is float) and int(past_day) > 0:
		snapshot["day"] = int(past_day)


func _supply_shift_snapshot(resource: String) -> Dictionary:
	if resource == "power":
		var generator := _generator_snapshot()
		generator["upgradeLevel"] = Last100RunState.supply_room_level("room.generator")
		return generator
	if resource == "food":
		var food_snapshot := _hydroponics_snapshot()
		food_snapshot["built"] = Last100RunState.has_built_room("room.hydroponics")
		food_snapshot["upgradeLevel"] = Last100RunState.supply_room_level("room.hydroponics")
		food_snapshot["ratedOutput"] = Last100RunState.supply_room_output("room.hydroponics", Last100RunState.HYDROPONICS_FOOD_OUTPUT)
		return food_snapshot
	var water := resource == "water"
	var shift := Last100RunState.water_treatment_state() if water else Last100RunState.ventilation_state()
	var chips := Last100RunState.get_survival_chips()
	var projected: Dictionary = shift.projected
	var last_day: Dictionary = shift.lastDay
	var device: Dictionary = Last100RunState.room_devices.get("devices", {}).get("device.water-pumps" if water else "device.vent-heater", {})
	var snapshot := {
		"crew": Last100RunState.get_crew_roster(), "operatorId": shift.operatorId,
		"resourceStock": chips.get(resource, 0), "powerStock": chips.get("power", 0),
		"resourceDemand": projected["waterNeeded" if water else "airNeeded"], "active": shift.active,
		"upgradeLevel": Last100RunState.supply_room_level("room.water-treatment" if water else "room.ventilation"),
		"ratedOutput": Last100RunState.supply_room_output("room.water-treatment" if water else "room.ventilation", Last100RunState.WATER_TREATMENT_OUTPUT if water else Last100RunState.VENTILATION_AIR_OUTPUT),
		"ratedPowerCost": Last100RunState.WATER_TREATMENT_POWER_COST if water else Last100RunState.VENTILATION_POWER_COST,
		"ratedWear": Last100RunState.WATER_TREATMENT_SHIFT_WEAR if water else Last100RunState.VENTILATION_SHIFT_WEAR,
		"condition": device.get("maintenance"),
		"blockerText": _supply_shift_blocker(str(shift.blocker), water, int(projected.get("ventPowerReserved", 0))),
	}
	if not last_day.is_empty():
		var last_shift := {
			"ran": bool(last_day.get("active", false)),
			"resourceProduced": last_day.get("waterProduced" if water else "airProduced"),
			"powerSpent": last_day.get("powerSpent"),
			"blockerText": _supply_shift_blocker(str(last_day.get("blocker", "")), water),
		}
		_attach_shift_history(last_day, last_shift)
		snapshot["lastShift"] = last_shift
	return snapshot


func _run_offline_generator(revision: int, view: CanvasLayer) -> void:
	var result := Last100RunState.run_android_generator(revision)
	view.apply_snapshot.call_deferred(_generator_snapshot(str(result.get("reason", ""))))
	if result.get("ok", false):
		_refresh_device_status_ui()
		_merge_run_state_hud_summary()
		_apply_room_fire_fx()


func _generator_snapshot(rejection: String = "") -> Dictionary:
	var state := Last100RunState.android_generator_state()
	var message := "Ready to charge the power reserve."
	match rejection if not rejection.is_empty() else str(state.blocker):
		"fuel": message = "No fuel. Play Power Balance to earn some."
		"reserve": message = "Reserve too full for a complete run."
		"fire": message = "Generator on fire. Open Incident."
		"condition": message = "Service the generator in Incident."
		"unavailable": message = "The offline generator is unavailable."
		"save-failed": message = "Couldn't save the generator run. Try again."
		"stale-run": message = "Reserve updated. Check the latest reading."
	if message == "Ready to charge the power reserve." and state.condition < Last100RoomDevices.FAILING_MAINTENANCE:
		message = "Low condition. Service in Incident to reduce fire risk."
	state["message"] = message
	state["upgradeLevel"] = Last100RunState.supply_room_level("room.generator")
	return state


func _hydroponics_snapshot() -> Dictionary:
	var shift := Last100RunState.hydroponics_state()
	var chips := Last100RunState.get_survival_chips()
	var last_day: Dictionary = shift.lastDay
	var projected: Dictionary = shift.projected
	var snapshot := {
		"crew": Last100RunState.get_crew_roster(), "operatorId": shift.operatorId,
		"resourceStock": chips.get("food", 0), "powerStock": chips.get("power", 0),
		"waterStock": chips.get("water", 0), "resourceDemand": projected.foodNeeded,
		"active": shift.active, "assignmentEnabled": shift.blocker != "not-built",
		"ratedOutput": Last100RunState.HYDROPONICS_FOOD_OUTPUT,
		"ratedPowerCost": Last100RunState.HYDROPONICS_POWER_COST,
		"ratedWaterCost": Last100RunState.HYDROPONICS_WATER_COST,
		"blockerText": _hydroponics_blocker(str(shift.blocker), projected),
	}
	if not last_day.is_empty():
		var last_shift := {
			"ran": last_day.active, "resourceProduced": last_day.foodProduced,
			"powerSpent": last_day.powerSpent, "waterSpent": last_day.waterSpent,
			"blockerText": _hydroponics_blocker(str(last_day.blocker)),
		}
		_attach_shift_history(last_day, last_shift)
		snapshot["lastShift"] = last_shift
	return snapshot


func _hydroponics_blocker(reason: String, projected: Dictionary = {}) -> String:
	match reason:
		"not-built": return "Use Expand to build Hydroponics before assigning a grower."
		"vacant": return "Assign a crew member to tend the grow beds."
		"operator-conflict": return "This crew member is already working another shift."
		"water": return "Too little water for the grow beds after the pump shift."
		"power":
			if projected.is_empty():
				return "Not enough power after upkeep and other shifts."
			var required := int(projected.basePowerNeeded) + int(projected.ventPowerReserved) + int(projected.pumpPowerReserved) + Last100RunState.HYDROPONICS_POWER_COST
			return "Needs %d power including upkeep and other shifts." % required
		_: return ""


func _supply_shift_blocker(reason: String, water: bool, reserved_power: int = -1) -> String:
	var equipment := "water pumps" if water else "vent"
	match reason:
		"vacant": return "Assign a crew member to run the shift."
		"operator-conflict": return "This crew member is already working another shift."
		"fire": return "Fire in the %s. Open Incident to put it out." % equipment
		"device-unavailable": return "Service the %s before starting the shift." % equipment
		"power":
			if not water: return "The shift needs 5 power including daily upkeep."
			if reserved_power >= 0:
				return "The water shift needs %d power including upkeep and ventilation." % (4 + reserved_power)
			return "Power ran short after reserving daily upkeep and ventilation."
		_: return ""


func _begin_deferred_bunker_dressing() -> void:
	if not is_inside_tree():
		return
	# Yield past Frame 1 so initial CSG builds and HUD bind do not stack with prop dressing.
	await get_tree().process_frame
	if not is_inside_tree():
		return
	await _apply_room_backdrops()
	if not is_inside_tree():
		return
	await get_tree().process_frame
	if not is_inside_tree():
		return
	await _apply_looted_props()


func _apply_room_backdrops() -> void:
	await Last100BunkerProps.apply_room_backdrops(self)


func _apply_looted_props() -> void:
	if not is_inside_tree():
		return
	await Last100BunkerProps.apply_incremental(self)
	if not is_inside_tree():
		return
	await get_tree().process_frame
	if not is_inside_tree():
		return
	Last100BunkerProps.attach_ambient_spark(self)
	Last100BunkerProps.attach_ambient_vent_haze(self)
	# Deferred meshes land under Props after the first bay pass — re-sync so
	# unbuilt expandable bays stay prop-dark and built bays show looted dressing.
	_apply_run_state_bay_progress()
	_apply_room_fire_fx()
	_apply_raid_scar_fx()


func _apply_room_fire_fx() -> void:
	if not is_inside_tree():
		return
	var host := get_node_or_null("HostReportStub")
	var burning: Array = []
	if host == null or not host.uses_live_desktop_state():
		burning = Last100RunState.burning_room_ids()
	Last100BunkerProps.attach_room_fire(self, burning)
	## Fire-maintenance hook: loop alarm while any bay burns (stub-silent if asset missing).
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("set_fire_alarm"):
		audio.call("set_fire_alarm", not burning.is_empty())


func _apply_raid_scar_fx() -> void:
	## Persistent cutaway scars from Attack Skip / Raid Hold.
	Last100RunState.ensure_loaded()
	Last100BunkerProps.attach_raid_scars(self, Last100RunState.bunker_scar_level)


## Called on bunker _ready and after Expand / Inventory / Raid / Incident returns (full reload).
## Loads Last100RunState, lights builtRoomIds, merges Day/mats/attraction into the HUD.
func refresh_from_run_state() -> void:
	_apply_run_state_bay_progress()
	Last100BunkerBayState.apply_floor_expansion(self, OS.has_feature("android") and Last100RunState.floor_unlocked())
	# HostReportStub children finish _ready first; defer so merge lands on the live HUD.
	call_deferred("_merge_run_state_hud_summary")
	call_deferred("_apply_room_fire_fx")
	call_deferred("_apply_raid_scar_fx")
	call_deferred("_refresh_device_status_ui")
	call_deferred("_apply_sealed_inhabitants")
	if OS.has_feature("android"):
		call_deferred("_apply_support_upgrade_art")


func _refresh_device_status_ui() -> void:
	var demo := get_node_or_null("ScavengeDemo")
	if demo and demo.has_method("refresh_device_status"):
		demo.call("refresh_device_status", false)


func _apply_support_upgrade_art() -> void:
	await Last100BunkerProps.preload_support_upgrade_art(self)
	if is_inside_tree():
		Last100BunkerProps.apply_support_upgrades(self)


func _apply_sealed_inhabitants() -> void:
	## Kenney CC0 strip + Sprite3D dormitory stand-ins (idle + post-Seal job beat).
	Last100BunkerInhabitants.apply(self)


## Scavenge/loot return: floating +mats toast, loot burst, Food/Power chip pulse.
## Expand return: camera punch to new bay + warm light ramp + build SFX.
## Attack Skip / Raid return: scar toast + camera punch at the blast lip.
func _play_return_juice() -> void:
	Last100RunState.ensure_loaded()
	var hud := get_node_or_null("HUD")
	var mats: Dictionary = Last100RunState.consume_last_mats_gained()
	if not mats.is_empty():
		Last100PresentationJuice.play_bunker_return_loot(hud, mats)
	var bay_id: String = Last100RunState.consume_pending_bay_fanfare()
	if bay_id != "":
		_play_bay_expand_fanfare(bay_id)
	var attack_toast: String = Last100RunState.consume_pending_attack_toast()
	var scar_focus: bool = Last100RunState.consume_pending_attack_scar_focus()
	if attack_toast != "" or scar_focus:
		_play_attack_return_juice(attack_toast, scar_focus)


func _play_attack_return_juice(toast: String, scar_focus: bool) -> void:
	var hud := get_node_or_null("HUD")
	Last100PresentationJuice.play_bunker_return_attack(
		hud,
		toast,
		Last100RunState.bunker_scar_level
	)
	if not scar_focus:
		return
	var cam := get_node_or_null("CameraRig")
	if cam == null or not cam.has_method("focus_world_xy"):
		return
	var focus := Vector2(0.0, 3.6)
	var security := get_node_or_null("BunkerShell/Rooms/room.security") as Node3D
	if security:
		focus = Vector2(security.global_position.x, security.global_position.y + 0.8)
	else:
		var surface := get_node_or_null("BunkerShell/SurfaceLandscape") as Node3D
		if surface:
			focus = Vector2(surface.global_position.x, surface.global_position.y)
	cam.call("focus_world_xy", focus, 2.2)


func _play_bay_expand_fanfare(room_id: String) -> void:
	if room_id == "infrastructure.floor-expansion":
		var floor := get_node_or_null("BunkerShell/FloorExpansion") as Node3D
		var camera_rig := get_node_or_null("CameraRig")
		if Last100RunState.floor_unlocked() and floor and floor.is_visible_in_tree() and camera_rig and camera_rig.has_method("focus_floor_expansion"):
			camera_rig.call("focus_floor_expansion")
		return
	var room := get_node_or_null("BunkerShell/Rooms/%s" % room_id) as Node3D
	if room == null:
		return
	var cam := get_node_or_null("CameraRig")
	if cam and cam.has_method("focus_world_xy"):
		var world := Vector2(room.global_position.x, room.global_position.y)
		cam.call("focus_world_xy", world, 2.6)
	Last100PresentationJuice.ramp_bay_warm_lights(room)
	var audio := get_node_or_null("/root/Last100Audio")
	if audio and audio.has_method("play"):
		audio.call("play", "expand.build", -4.0)
	var hud := get_node_or_null("HUD")
	if hud:
		Last100PresentationJuice.pulse_alert_strip(hud)
		Last100PresentationJuice.spawn_floating_label(
			hud,
			"Bay online — %s" % room_id.trim_prefix("room."),
			Last100ThemeTokens.GOLD_TEXT
		)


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
	else:
		## Preserve any chips already painted — merge_into_hud({}) would wipe them.
		Last100RunState.ensure_loaded()
		var base: Dictionary = {}
		var hud := get_node_or_null("HUD")
		if hud and hud.has_method("get_snapshot"):
			base = hud.call("get_snapshot") as Dictionary
		apply_snapshot(Last100RunState.merge_into_hud(base))
	## After chips reflect bag scrap/food: toast/burst + Expand bay fanfare.
	call_deferred("_play_return_juice")
	call_deferred("_check_offline_outcome")


func _check_offline_outcome() -> void:
	if not is_inside_tree():
		return
	var host := get_node_or_null("HostReportStub")
	if host != null and host.uses_live_desktop_state():
		return
	Last100RunState.ensure_loaded()
	if Last100RunState.run_outcome == "game_over":
		get_tree().change_scene_to_file("res://scenes/game_over.tscn")
	elif Last100RunState.run_outcome == "victory":
		get_tree().change_scene_to_file("res://scenes/victory.tscn")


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
		hud.apply_snapshot(_with_offline_shortage_alert(snapshot) if _offline_shortage_projection else snapshot)
	# Optional host field: builtRoomIds / built_room_ids lights completed expansions.
	var built: Variant = snapshot.get("builtRoomIds", snapshot.get("built_room_ids", null))
	if built is Array:
		apply_bay_progress(built)


func _with_offline_shortage_alert(snapshot: Dictionary) -> Dictionary:
	var projected := snapshot.duplicate(true)
	var alerts: Array = []
	var original: Variant = projected.get("alerts", projected.get("hud.strip.mini-alerts", []))
	if original is Array:
		for alert in original:
			if not (alert is Dictionary and alert.get("kind") == "offline-daily-shortage"):
				alerts.append(alert)
	elif original is String or original is Dictionary:
		alerts.append(original)
	var receipt: Dictionary = Last100RunState.ventilation_state().lastDay
	var shortages: Variant = receipt.get("shortages", {})
	if int(receipt.get("day", 0)) == Last100RunState.day and shortages is Dictionary:
		var parts := PackedStringArray()
		var low := PackedStringArray()
		var stock := Last100RunState.get_survival_chips()
		var daily_need := Last100RunState.presentation_mouths()
		for entry in [["air", "Air"], ["water", "Water"], ["food", "Food"]]:
			var amount := maxi(0, int(shortages.get(entry[0], 0)))
			if amount > 0:
				parts.append("%s %d" % [entry[1], amount])
				if int(stock.get(entry[0], 0)) < daily_need:
					low.append(entry[1])
		if not parts.is_empty():
			var history := "Day %d shortage · %s" % [Last100RunState.day, " · ".join(parts)]
			var text := history + " · Affected stocks now cover daily need"
			var severity := "info"
			if not low.is_empty():
				text = "Low stock: %s · %s" % [", ".join(low), history]
				severity = "caution" if Last100RunState.has_room_fire() else "critical"
			alerts.push_front({"kind": "offline-daily-shortage", "text": text, "severity": severity})
	projected["alerts"] = alerts
	return projected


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
