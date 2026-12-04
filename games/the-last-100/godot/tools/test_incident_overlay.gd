extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(1080, 490)
	root.content_scale_size = Vector2i(1080, 490)
	Last100RunState.ensure_loaded()
	Last100RunState.tick_room_devices(4)
	Last100RunState.item_instances = []
	var incident := (load("res://scenes/event_decision.tscn") as PackedScene).instantiate()
	root.add_child(incident)
	# Desktop scene setup can provision a response kit; model empty stock afterwards.
	Last100RunState.item_instances = []
	incident.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	var header := incident.find_child("IncidentHeader", true, false) as Control
	var picture := incident.find_child("FireIllustration", true, false) as Control
	if header == null or picture == null or incident.continue_button.get_parent() != header or incident.content_scroll.is_ancestor_of(picture):
		_fail("The incident needs a fixed header and an illustration beside the scrolling choices.")
		return
	var test_image := Image.create(4, 4, false, Image.FORMAT_RGBA8)
	test_image.fill(Color.WHITE)
	var test_texture := ImageTexture.create_from_image(test_image)
	if incident.call("_encounter_texture", "res://missing-fire-backdrop.png") != null:
		_fail("A missing incident asset must return null.")
		return
	var fire_backdrop := incident.find_child("FireBackdrop", true, false) as Control
	incident.call("_set_fire_art", null)
	if fire_backdrop == null or fire_backdrop.visible or not (incident.get_node("Backdrop") as Control).visible:
		_fail("Missing fire artwork must fall back to the solid background.")
		return
	if not incident._fire_schematic.visible or incident._fire_schematic.station != "power" or not incident._fire_caption.text.contains("Generator cannot run"):
		_fail("A generator fire without artwork must show the generator schematic and its interruption.")
		return
	incident.call("_set_fire_art", test_texture)
	if not fire_backdrop.visible:
		_fail("A fire must show its backdrop when artwork exists.")
		return
	await process_frame
	await process_frame
	if root.get_visible_rect().size != Vector2(1080, 490):
		_fail("The test must run at exactly 1080x490 logical pixels.")
		return
	var fire_rects: Array[Rect2] = []
	for button in incident.get("_choice_buttons"):
		if not _visible_touch_rect(button):
			_fail("A fire choice must remain visible and at least 72 logical pixels high.")
			return
		fire_rects.append(button.get_global_rect())
	if _overlap(fire_rects):
		_fail("Fire choices must not overlap.")
		return
	print("Fire choice rectangles: ", fire_rects)
	if picture == null or not picture.visible:
		_fail("An active fire must show its illustration.")
		return
	if picture.get_global_rect().intersects(incident.content_scroll.get_global_rect()) or not header.get_global_rect().encloses(incident.continue_button.get_global_rect()):
		_fail("The illustration and choices must be separate, with return fixed in the visible header.")
		return
	var blocked := _choice(incident, "extinguish-item")
	if blocked == null or not blocked.disabled:
		_fail("An absent stored extinguisher must block that choice.")
		return
	incident.call("_on_choice_pressed", "extinguish-item")
	for button in incident.get("_choice_buttons"):
		if bool(button.get_meta("incident_selected", false)):
			_fail("A rejected choice must not become selected.")
			return
	Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
	incident.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
	var chosen := _choice(incident, "extinguish-item")
	if chosen == null or chosen.disabled:
		_fail("A stored extinguisher must enable the choice.")
		return
	if not chosen.text.contains("Spend 1 extinguisher") or chosen.get_theme_stylebox("normal").bg_color != Color("#d8a552"):
		_fail("The available extinguisher must be the primary action and show its cost.")
		return
	chosen.pressed.emit()
	if not bool(chosen.get_meta("incident_selected", false)) or not chosen.disabled or Last100RunState.has_extinguisher_item():
		_fail("A successful selection must remain highlighted and consume the extinguisher.")
		return
	await process_frame
	if not _report_layout(incident, "fire first frame"):
		return
	await process_frame
	if not _report_layout(incident, "fire success"):
		return
	incident.apply_event({
		"eventId": "event.room-fire", "deviceId": "device.vent-heater",
		"roomId": "room.ventilation", "title": "Vent heater on fire",
	})
	incident.call("_set_fire_art", test_texture)
	if fire_backdrop.visible or not incident._fire_schematic.visible or incident._fire_schematic.station != "air" or not incident._fire_caption.text.contains("Ventilation is stopped"):
		_fail("A ventilation fire must use its own schematic even if the generator artwork exists.")
		return
	var arrival := {
		"eventId": "event.arrival", "occurrenceId": "arrival-1", "title": "Arrival",
		"arrival": {"canAdmit": true, "members": [], "upkeepDelta": {}},
		"choices": [{"id": "quarantine", "label": "Quarantine", "hint": "", "immediateTags": []}],
	}
	incident.set("_host_medicine", 0)
	incident.get("_sidecar").connected = true
	incident._apply_event(arrival, true)
	if fire_backdrop.visible:
		_fail("A non-fire incident must not display the fire backdrop.")
		return
	var quarantine := _choice(incident, "quarantine")
	if quarantine == null or not quarantine.disabled:
		_fail("Host quarantine must be blocked without medicine.")
		return
	incident.set("_host_medicine", 1)
	incident._apply_event(arrival, true)
	quarantine = _choice(incident, "quarantine")
	if quarantine.disabled:
		_fail("One medicine must enable host quarantine.")
		return
	quarantine.pressed.emit()
	var result := incident.get("consequence_label") as Label
	var return_button := incident.get("continue_button") as Button
	if not incident.get("_kernel_post_pending") or not return_button.disabled or not result.text.contains("Waiting"):
		_fail("Quarantine must wait for host confirmation before allowing return.")
		return
	await process_frame
	await process_frame
	if not _report_layout(incident, "host pending"):
		return
	incident.call("_on_command_failed", "rejected")
	if return_button.disabled or not result.text.contains("did not confirm") or bool(quarantine.get_meta("incident_selected", false)) or incident.get("_last_applied_to_kernel"):
		_fail("A rejected host decision must clear focus, report nonconfirmation and permit return.")
		return
	await process_frame
	await process_frame
	if not _report_layout(incident, "host failure"):
		return
	var radio_choice := {
		"id": "open-trade", "label": "Open a trade channel",
		"immediateTags": ["diplomacy-open", "clan-contact", "noise"],
		"delayed": [{"afterDays": 4, "tags": ["spare-parts-gain", "loyalty-reveal-risk"]}],
	}
	incident._apply_event({
		"eventId": "event.rival-radio", "occurrenceId": "rival-radio-1", "title": "Rival bunker",
		"arrival": null, "choices": [radio_choice],
	}, true)
	incident.set("_last_choice", radio_choice)
	incident.set("_kernel_post_pending", true)
	return_button.disabled = true
	incident.call("_on_sidecar_snapshot", {"command": {"type": "event-choose", "ok": true, "detail": {
		"appliedToKernel": true, "choiceId": "open-trade",
		"resolved": {"eventId": "event.rival-radio", "occurrenceId": "rival-radio-1"},
	}}})
	if return_button.disabled or not result.text.contains("Chose: Open a trade channel") \
			or not result.text.contains("Your transmission makes the bunker easier to detect.") \
			or not result.text.contains("In 4 days: The trading window opens.") \
			or result.text.contains("diplomacy-open") or result.text.contains("appliedToKernel"):
		_fail("A confirmed radio incident must show the choice, its cost in exposure and the scheduled trading window.")
		return
	incident.set("_kernel_post_pending", true)
	incident.call("_on_command_failed", "rejected")
	if return_button.disabled or not result.text.contains("The bunker did not confirm the radio decision.") \
			or result.text.contains("trading window") or result.text.contains("Sidecar"):
		_fail("A rejected radio incident must allow return and must not present projected consequences as confirmed.")
		return
	var attack := (load("res://scenes/attack_interstitial.tscn") as PackedScene).instantiate()
	root.add_child(attack)
	if attack.call("_encounter_texture", "res://missing-attack-backdrop.png") != null:
		_fail("A missing attack asset must return null.")
		return
	attack.call("_set_attack_art", test_texture)
	var attack_backdrop := attack.find_child("AttackBackdrop", true, false) as Control
	if attack_backdrop == null or not attack_backdrop.visible:
		_fail("The attack backdrop must be visible when artwork exists.")
		return
	attack.call("_set_attack_art", null)
	if attack_backdrop.visible or not (attack.get_node("Still") as Control).visible:
		_fail("Missing attack artwork must fall back to the solid background.")
		return
	await process_frame
	await process_frame
	var attack_rects: Array[Rect2] = []
	for pair in [["BackButton", "return_to_bunker"], ["RaidHoldButton", "open_raid_hold"], ["SkipButton", "skip_to_bunker"]]:
		var button := attack.get_node("Bar/" + pair[0]) as Button
		if not _visible_touch_rect(button):
			_fail("An attack action must remain visible and at least 72 logical pixels high: " + pair[0])
			return
		attack_rects.append(button.get_global_rect())
		if not button.pressed.is_connected(Callable(attack, pair[1])):
			_fail("Attack control is missing its original signal: " + pair[0])
			return
	if _overlap(attack_rects):
		_fail("Attack actions must not overlap.")
		return
	print("Attack action rectangles: ", attack_rects)
	if not OS.has_feature("android") and not (attack.get_node("Bar/SkipButton") as Button).disabled:
		_fail("Desktop abandon must stay disabled.")
		return
	incident.queue_free()
	attack.queue_free()
	await process_frame
	print("PASS: fire illustration, blocked and accepted choices, attack signals and desktop lock.")
	quit(0)

func _choice(incident: Control, id: String) -> Button:
	for button in incident.get("_choice_buttons"):
		if str(button.get_meta("incident_choice_id", "")) == id:
			return button as Button
	return null

func _visible_touch_rect(control: Control) -> bool:
	var rect := control.get_global_rect()
	var viewport := root.get_visible_rect()
	return control.is_visible_in_tree() and rect.size.y >= 72.0 and viewport.encloses(rect)

func _overlap(rects: Array[Rect2]) -> bool:
	for i in rects.size():
		for j in range(i + 1, rects.size()):
			if rects[i].intersects(rects[j]):
				return true
	return false

func _report_layout(incident: Control, state: String) -> bool:
	for key in ["consequence_label", "continue_button"]:
		var control := incident.get(key) as Control
		var rect := control.get_global_rect()
		print(state, " ", key, " rect=", rect, " visible=", control.is_visible_in_tree(), " in_view=", root.get_visible_rect().encloses(rect))
		if not control.is_visible_in_tree() or not root.get_visible_rect().encloses(rect):
			_fail("Incident %s %s must remain visible in the viewport." % [state,key])
			return false
	var result: Control = incident.get("consequence_label")
	var back: Control = incident.get("continue_button")
	if result.get_global_rect().intersects(back.get_global_rect()):
		_fail("Incident result must not overlap return: " + state)
		return false
	return true

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
