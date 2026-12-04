extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated fresh profile.")
		return
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var view = load("res://scripts/offline_radio.gd").new()
	root.add_child(view)
	for call in ["open-call", "quiet-call"]:
		Last100RunState.reset()
		Last100RunState.day = 4
		Last100RunState.ensure_survival_chips()
		Last100RunState.survival_chips.merge({"food": 20, "water": 20, "air": 20, "power": 40}, true)
		Last100RunState.survival_chips_seeded = true
		if not Last100RunState.choose_offline_radio(call).ok or not Last100RunState.choose_offline_radio("trade").ok:
			fail("Could not save radio choices")
			return
		var water := int(Last100RunState.survival_chips.water)
		var advanced := Last100RunState.advance_android_day(4)
		if not advanced.ok or advanced.radioDelivery.get("food", 0) != 4:
			fail("A confirmed day must deliver food")
			return
		Last100RunState.reset()
		if not Last100RunState.load_from_disk():
			fail("Could not reload delivery")
			return
		var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
		var chips := Last100RunState.survival_chips.duplicate(true)
		var state := Last100RunState.offline_radio_state()
		view.open(state)
		for frame in range(3): await process_frame
		var receipt := view.find_child("DeliveryReceipt", true, false) as Control
		if receipt == null or not receipt.is_visible_in_tree() or view._message.visible:
			fail("A completed delivery must show a ledger in place of its transcript.")
			return
		var labels := {"Day": "5", "Received": "+4 food", "Payment": "−4 water", "Contact": "Open call" if call == "open-call" else "Quiet call"}
		for key in labels:
			var value := receipt.find_child("Receipt" + key + "Value", true, false) as Label
			if value == null or not value.is_visible_in_tree() or value.text != labels[key]:
				fail("Receipt must show the recorded %s: %s" % [key, labels[key]])
				return
		if not view._scroll.get_global_rect().grow(0.5).encloses(receipt.get_global_rect()) or not root.get_visible_rect().encloses(view._back.get_global_rect()):
			fail("Receipt and return must fit at 800×360")
			return
		if Last100RunState.survival_chips != chips or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before or water != 16:
			fail("Opening receipt must not pay or deliver again")
			return
		view.close()
	var unknown := {"phase":"delivered", "deliveredDay":5}
	view.open(unknown)
	if (view.find_child("ReceiptPaymentValue", true, false) as Label).is_visible_in_tree() or (view.find_child("ReceiptContactValue", true, false) as Label).is_visible_in_tree():
		fail("Missing choices must not invent contact or price")
		return
	view.apply_state({"phase":"closed", "dealChoice":"decline", "callChoice":"quiet-call"})
	if not view._message.text.to_lower().contains("declin") or view._message.text.contains("4 water"):
		fail("Declined trade must never claim a water payment")
		return
	print("PASS real open/quiet trades, delivery/reload, legacy and decline at 800×360")
	quit(0)
