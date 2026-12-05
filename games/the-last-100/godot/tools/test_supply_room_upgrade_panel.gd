extends SceneTree

func _initialize() -> void: call_deferred("run")
func run() -> void:
	Last100RunState.ensure_loaded()
	Last100RunState.set_materials({"wood": 500, "metal": 500, "construction-material": 500})
	Last100RunState.set_built_room_ids(["room.hydroponics"])
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	await process_frame
	for spec in [["air", "room.ventilation"], ["water", "room.water-treatment"], ["food", "room.hydroponics"], ["power", "room.generator"]]:
		var view = scene._attach_supply_shift_view(spec[0], scene.get_node("BunkerShell/Rooms/" + spec[1]), scene.get_node("ScavengeDemo").ventilation_requested)
		view.open(scene._supply_shift_snapshot(spec[0]))
		for level in range(1, 4):
			if not view._upgrade.visible or view._upgrade.disabled:
				push_error("Upgrade button unavailable")
				quit(1)
				return
			view._upgrade.pressed.emit()
			var deadline := Time.get_ticks_msec() + 30000
			while view._upgrade.disabled and Last100RunState.supply_room_level(spec[1]) < 3 and Time.get_ticks_msec() < deadline:
				await process_frame
			if Last100RunState.supply_room_level(spec[1]) != level:
				push_error("Panel did not purchase upgrade")
				quit(1)
				return
		var finish_deadline := Time.get_ticks_msec() + 30000
		while view._upgrade.visible and Time.get_ticks_msec() < finish_deadline:
			await process_frame
		var distinct := {}
		for overlay in view._upgrade_art:
			if overlay.visible and overlay.texture:
				distinct[overlay.texture.get_instance_id()] = true
		if distinct.size() < 3:
			push_error("Station stage graphics not displayed: " + spec[0])
			quit(1)
			return
		if view._upgrade.visible:
			push_error("Maxed room still offers upgrade")
			quit(1)
			return
		view.queue_free()
	print("PASS real supply panels purchase all levels")
	scene.queue_free()
	quit()
