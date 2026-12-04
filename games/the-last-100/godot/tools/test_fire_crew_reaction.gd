extends SceneTree

const INCIDENT := preload("res://scenes/event_decision.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.ensure_loaded()
	Last100RunState.set_crew_roster([{"id": "r", "displayName": "Rook", "roleTag": "repair"}])
	Last100RunState.tick_room_devices(4)
	var incident := INCIDENT.instantiate()
	root.add_child(incident)
	var choices := incident.find_child("Choices", true, false)
	var result := incident.find_child("Consequence", true, false) as Label
	Last100RunState.item_instances = []
	var pending := Last100RunState.pending_fire_or_wear_incident(false)
	incident.apply_event(pending)
	if result.visible or not choices.get_child(0).disabled:
		_fail("Active fire must show no reaction and block a missing extinguisher")
		return
	incident.call("_on_choice_pressed", "extinguish-item")
	if result.visible:
		_fail("Blocked extinguisher must not show a reaction")
		return
	incident.call("_on_choice_pressed", "let-burn")
	if result.text.contains("Rook:") or not result.text.contains("fire still burns"):
		_fail("Ignoring fire must keep the warning without a joke")
		return
	incident.queue_free()
	await process_frame
	Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
	pending = Last100RunState.pending_fire_or_wear_incident(false)
	var before := Last100RoomDevices.list_burning(Last100RunState.room_devices).size()
	incident = INCIDENT.instantiate()
	root.add_child(incident)
	incident.apply_event(pending)
	result = incident.find_child("Consequence", true, false) as Label
	incident.call("_on_choice_pressed", "extinguish-item")
	if not result.text.contains("Rook:") or not result.text.contains("FIRE OUT") \
			or not result.text.contains("Used one fire extinguisher.") \
			or result.text.contains("appliedToKernel") or result.text.contains("extinguisher-spend") \
			or Last100RunState.has_extinguisher_item() \
			or Last100RoomDevices.list_burning(Last100RunState.room_devices).size() != before - 1:
		_fail("Successful fire response must show crew reaction after spending the item and extinguishing")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.has_extinguisher_item() \
			or Last100RoomDevices.list_burning(Last100RunState.room_devices).size() != before - 1:
		_fail("Extinguisher consumption and cleared fire must survive reload")
		return
	Last100RunState.set_crew_roster([{"id": "g", "displayName": "Mira", "roleTag": "grow"}])
	var grow_line: String = incident.call("_fire_crew_remark")
	Last100RunState.set_crew_roster([])
	var empty_line: String = incident.call("_fire_crew_remark")
	if not grow_line.begins_with("Mira:") or not empty_line.begins_with("Crew:") or grow_line.contains("temperature policy"):
		_fail("Non-repair and empty crews need an appropriate fallback voice")
		return
	incident.apply_event({"eventId": "event.room-fire", "choices": [{"id": "fake", "immediateTags": ["fire-extinguished"]}]})
	# A tagged choice without an actual burning device must not produce a remark.
	Last100RunState.room_devices = Last100RoomDevices.create_state([])
	incident.call("_on_choice_pressed", "fake")
	if result.text.contains("Crew:"):
		_fail("A fire tag without an extinguished device must not show a reaction")
		return
	Last100RunState.room_devices = Last100RoomDevices.create_state([])
	Last100RunState.tick_room_devices(4)
	Last100RunState.set_materials({"spare-parts": 1})
	Last100RunState.survival_chips["power"] = 1
	var foam_choice := {"id": "extinguish-parts", "hint": "Spend 1 spare-parts. Clears the fire.", "immediateTags": ["fire-extinguished", "spare-parts-spend"]}
	var hint: String = incident.call("_choice_hint", foam_choice, true)
	if not hint.contains("1 spare-part") or not hint.contains("1 power"):
		_fail("Android foam hint must show the actual part and power cost")
		return
	Last100RunState.survival_chips["power"] = 70
	hint = incident.call("_choice_hint", foam_choice, true)
	if not hint.contains("1 power") or incident.call("_choice_hint", foam_choice, false) != foam_choice["hint"]:
		_fail("High power must still cost one; non-Android text must stay unchanged")
		return
	var extinguisher_choice := {"id": "extinguish-item", "hint": "Spend one extinguisher item. Clears the fire.", "immediateTags": ["extinguisher-spend"]}
	Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
	if incident.call("_choice_hint", extinguisher_choice, true) != extinguisher_choice["hint"]:
		_fail("Extinguisher hint must remain unchanged")
		return
	Last100RunState.survival_chips["power"] = 0
	hint = incident.call("_choice_hint", foam_choice, true)
	if not hint.contains("0 power"):
		_fail("Android foam hint must show zero power cost when power is empty")
		return
	Last100RunState.survival_chips["power"] = 1
	Last100RunState.set_materials({})
	hint = incident.call("_choice_hint", foam_choice, true)
	if not hint.contains("No spare parts") or not hint.contains("1 power"):
		_fail("Missing parts must retain the blocker and show the foam cost")
		return
	Last100RunState.set_materials({"spare-parts": 1})
	Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
	pending = Last100RunState.pending_fire_or_wear_incident(false)
	before = Last100RoomDevices.list_burning(Last100RunState.room_devices).size()
	incident.apply_event(pending)
	incident.call("_on_choice_pressed", "extinguish-parts")
	if Last100RunState.get_survival_chips()["power"] != 0:
		_fail("Foam must deduct the power stated in its hint")
		return
	if Last100RunState.material_amount("spare-parts") != 0 or not Last100RunState.has_extinguisher_item() 			or Last100RoomDevices.list_burning(Last100RunState.room_devices).size() != before - 1 			or not result.text.contains("Crew:"):
		_fail("Foam must spend one part, preserve stored extinguisher and show the reaction")
		return
	Last100RunState.room_devices = Last100RoomDevices.create_state([])
	Last100RunState.tick_room_devices(4)
	Last100RunState.set_materials({"spare-parts": 1})
	Last100RunState.survival_chips["power"] = 0
	pending = Last100RunState.pending_fire_or_wear_incident(false)
	incident.apply_event(pending)
	incident.call("_on_choice_pressed", "extinguish-parts")
	if Last100RunState.get_survival_chips()["power"] != 0 or Last100RunState.material_amount("spare-parts") != 0 or not Last100RunState.has_extinguisher_item():
		_fail("At zero power foam must spend only the part and preserve the extinguisher")
		return
	incident.queue_free()
	var audio := root.get_node_or_null("Last100Audio")
	if audio:
		audio.queue_free()
	await process_frame
	print("PASS: fire warning, blocked and ignored choices, successful reaction and persistence")
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
