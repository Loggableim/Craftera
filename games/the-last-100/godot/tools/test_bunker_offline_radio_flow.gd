extends SceneTree


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		push_error("Use an isolated Godot profile.")
		quit(1)
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(1080, 490)
	Last100RunState.set_crew_roster([
		{"id": "ash", "displayName": "Ash"}, {"id": "mira", "displayName": "Mira"},
		{"id": "holt", "displayName": "Holt"}, {"id": "rook", "displayName": "Rook"},
	])
	Last100RunState.day = 4
	Last100RunState.get_survival_chips()
	Last100RunState.survival_chips.merge({"food": 6, "water": 28, "air": 12, "power": 53}, true)
	Last100RunState.survival_chips_seeded = true
	var bunker: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var demo := bunker.get_node("ScavengeDemo")
	demo.set("_offline_workshop", true)
	demo.call("_layout_column")
	var view: CanvasLayer = bunker.call("_attach_offline_radio")
	await process_frame
	# The headless desktop boot can seed a desktop device view. On Android
	# that projection is absent, so clear it before checking the local footer.
	demo.apply_desktop_device_snapshot({})
	_button(demo, "MoreActionsButton").pressed.emit()
	var radio := _button(demo, "RadioButton")
	(demo.get("_extra_scroll") as ScrollContainer).ensure_control_visible(radio)
	await process_frame
	var hud := bunker.get_node("HUD") as CanvasLayer
	var inhabitants := bunker.get_node(Last100BunkerInhabitants.STRIP_NAME) as CanvasLayer
	var network_toggles := bunker.get_node("NetworkOverlay/OverlayToggles") as CanvasLayer
	network_toggles.hide()
	radio.pressed.emit()
	if not _expect((view.find_child("Screen", true, false) as Control).visible, "Radio action did not open the view."):
		return
	if not _expect(not hud.visible and not inhabitants.visible and not (demo as CanvasLayer).visible, "The radio must not show the bunker HUD and actions through its transcript."):
		return
	var camera_rig := bunker.get_node("CameraRig")
	var zoom_before: float = camera_rig.get("_zoom_target")
	var wheel := InputEventMouseButton.new()
	wheel.position = Vector2(805, 450)
	wheel.button_index = MOUSE_BUTTON_WHEEL_UP
	wheel.pressed = true
	root.push_input(wheel, true)
	if not _expect(is_equal_approx(camera_rig.get("_zoom_target"), zoom_before), "Scrolling the radio must not zoom the bunker camera."):
		return
	if "--decline" in OS.get_cmdline_user_args():
		await _decline_trade(bunker, demo, view, hud, radio)
		return
	var morale_before := Last100RunState.morale
	_button(view, "ChoiceOpenCall").pressed.emit()
	var state := Last100RunState.offline_radio_state()
	if not _expect(state.phase == "deal" and state.power == 51 and Last100RunState.morale == minf(100.0, morale_before + 2.0), "Open call did not record its actual cost and morale: %s (%s → %s)." % [state, morale_before, Last100RunState.morale]):
		return
	_button(view, "ChoiceTrade").pressed.emit()
	state = Last100RunState.offline_radio_state()
	if not _expect(state.phase == "waiting" and state.water == 24 and state.food == 6 and state.dueDay == 5, "Trade must take water now and wait for day 5."):
		return
	_button(view, "BackButton").pressed.emit()
	if not _expect(hud.visible and inhabitants.visible and not network_toggles.visible and root.gui_get_focus_owner() == radio, "Back must restore the prior overlays and focus."):
		return
	var pan_before: Vector3 = camera_rig.get("_pan_target")
	var position := Vector2(990, 550)
	var swipe := InputEventScreenDrag.new()
	swipe.position = position
	swipe.relative = Vector2(150, 100)
	root.push_input(swipe, true)
	if not _expect(camera_rig.get("_pan_target") == pan_before, "The camera must ignore a drag with no preceding press on the world."):
		return
	var held_touch := InputEventScreenTouch.new()
	held_touch.position = position
	held_touch.pressed = true
	root.push_input(held_touch, true)
	swipe.position += swipe.relative
	root.push_input(swipe, true)
	var released_touch := InputEventScreenTouch.new()
	released_touch.position = swipe.position
	root.push_input(released_touch, true)
	if not _expect(camera_rig.get("_pan_target") != pan_before, "A new gesture starting on the world must still move the camera."):
		return
	bunker.get_node("HostReportStub").call("_advance_android_presentation_day")
	state = Last100RunState.offline_radio_state()
	var status := demo.get_node("DeviceStatusLabel") as Label
	if not _expect(state.phase == "delivered" and state.deliveredDay == 5 and state.food == 6 and status.text.contains("Radio delivery +4 food"), "Next day must report the delivery before the four mouths consume it."):
		return
	if not _expect(Last100RunState.load_from_disk() and Last100RunState.offline_radio_state().phase == "delivered", "The receipt must survive reloading the bunker."):
		return
	radio.pressed.emit()
	var receipt := view.find_child("DeliveryReceipt", true, false) as Control
	var day_value := view.find_child("ReceiptDayValue", true, false) as Label
	if not _expect(receipt.visible and day_value.text == "5", "Reopening Radio must display the recorded delivery."):
		return
	_button(view, "BackButton").pressed.emit()
	await process_frame
	bunker.get_node("HostReportStub").call("_advance_android_presentation_day")
	if not _expect(Last100RunState.offline_radio_state().food == 2 and not status.text.contains("Radio delivery"), "The next day must not deliver the food again."):
		return
	bunker.queue_free()
	await process_frame
	print("PASS: bunker radio, saved trade, documented delivery, reload and no duplicate.")
	quit(0)


func _decline_trade(bunker: Node, demo: Node, view: CanvasLayer, hud: CanvasLayer, radio: Button) -> void:
	var before := Last100RunState.offline_radio_state()
	var morale := Last100RunState.morale
	_button(view, "ChoiceQuietCall").pressed.emit()
	var contact := Last100RunState.offline_radio_state()
	if not _expect(contact.phase == "deal" and contact.callChoice == "quiet-call" and contact.power == before.power - 1 and Last100RunState.morale == morale, "Quiet contact must cost one power and preserve morale."):
		return
	_button(view, "ChoiceDecline").pressed.emit()
	var decision := Last100RunState.offline_radio_state()
	if not _expect(decision.phase == "closed" and decision.dealChoice == "decline" and decision.water == before.water and decision.food == before.food, "Decline must close the channel without spending water or granting food."):
		return
	_button(view, "BackButton").pressed.emit()
	if not _expect(hud.visible and root.gui_get_focus_owner() == radio, "Closing the declined contact must restore the bunker and focus."):
		return
	if not _expect(Last100RunState.load_from_disk() and Last100RunState.offline_radio_state() == decision, "Declined contact must survive save/reload."):
		return
	radio.pressed.emit()
	var status := view.get("_status") as Label
	var message := view.get("_message") as Label
	var receipt := view.find_child("DeliveryReceipt", true, false) as Control
	if not _expect(status.text == "CHANNEL CLOSED" and message.text.contains("Trade declined. No water was spent.") and not receipt.visible, "A declined reload must show the closed transcript instead of a delivery receipt."):
		return
	for name in ["ChoiceOpenCall", "ChoiceQuietCall", "ChoiceTrade", "ChoiceDecline"]:
		if not _expect(not _button(view, name).visible, "The closed channel must not offer another decision."):
			return
	_button(view, "BackButton").pressed.emit()
	var host := bunker.get_node("HostReportStub")
	host.call("_advance_android_presentation_day")
	var next_day := Last100RunState.offline_radio_state()
	var footer := demo.get_node("DeviceStatusLabel") as Label
	if not _expect(Last100RunState.day == 5 and next_day.phase == "closed" and next_day.food == before.food - 4 and not footer.text.contains("Radio delivery"), "The next day must consume food without delivering a declined trade."):
		return
	bunker.queue_free()
	await process_frame
	print("PASS: quiet contact, declined trade, reload, closed transcript and next-day consumption without delivery.")
	quit(0)


func _button(owner: Node, name: String) -> Button:
	return owner.find_child(name, true, false) as Button


func _expect(condition: bool, message: String) -> bool:
	if not condition:
		push_error(message)
		quit(1)
	return condition
