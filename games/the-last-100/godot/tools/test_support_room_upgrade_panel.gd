extends SceneTree
func _initialize() -> void: call_deferred("run")
func run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.ensure_loaded()
	Last100RunState.set_built_room_ids(["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security"])
	Last100RunState.set_materials({"wood": 900, "metal": 900, "construction-material": 900})
	var view = load("res://scenes/expand_bay.tscn").instantiate()
	view._android_economy = true
	root.add_child(view)
	for i in 5: await process_frame
	view._checking_host = false
	view._host_required = false
	view._refresh()
	view._select_room("room.classroom")
	if view.confirm_button.disabled or view.room_preview.texture == null:
		push_error("Classroom construction or base art unavailable")
		quit(1)
		return
	view.confirm_button.pressed.emit()
	if not Last100RunState.has_built_room("room.classroom"):
		push_error("Classroom construction failed")
		quit(1)
		return
	for room in ["room.storage", "room.workshop", "room.canteen", "room.clinic", "room.security", "room.classroom"]:
		view._select_room(room)
		for level in range(1, 4):
			if view.confirm_button.disabled:
				push_error("Upgrade disabled: " + room)
				quit(1)
				return
			var before := Last100RunState.materials.duplicate(true)
			var price: Dictionary = Last100RunState.SUPPLY_UPGRADE_COSTS[level - 1]
			view.confirm_button.pressed.emit()
			while not view._pending_room_id.is_empty():
				await process_frame
			for material in price:
				if Last100RunState.material_amount(material) != int(before[material]) - int(price[material]):
					push_error("Wrong upgrade charge: %s %s" % [room, material])
					quit(1)
					return
			if Last100RunState.support_room_level(room) != level:
				push_error("Upgrade not applied: " + room)
				quit(1)
				return
		if not view.confirm_button.disabled:
			push_error("Maximum upgrade not disabled")
			quit(1)
			return
	print("PASS real expand menu support room upgrades")
	view.queue_free()
	await process_frame
	var audio := root.get_node_or_null("Last100Audio")
	if audio and audio.has_method("stop_music"):
		audio.stop_music()
	await process_frame
	quit()
