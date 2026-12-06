extends SceneTree

var requested: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _require(condition: bool, message: String) -> bool:
	if not condition:
		printerr("FAIL: ", message)
		quit(1)
	return condition

func _run() -> void:
	var scene := load("res://scenes/ventilation_view.tscn") as PackedScene
	if not _require(scene != null, "Ventilation room scene is missing."):
		return
	var view: Variant = scene.instantiate()
	root.add_child(view)
	view.operator_requested.connect(func(id: String): requested.append(id))
	var state := {
		"crew": [{"id": "ash", "displayName": "Ash"}, {"id": "mira", "displayName": "Mira"}],
		"operatorId": "", "active": false, "blockerText": "Assign a crew member.",
		"airStock": 10, "powerStock": 2, "airDemand": 4, "airProduced": 8, "powerSpent": 3,
	}
	view.open(state)
	await process_frame
	if not _require(view._art.texture != null and view._screen.visible, "The native room art did not load."):
		return
	if not _require(not view._result.visible and view._readiness.text.contains("Assign"), "No daily result may be inferred from readiness."):
		return
	if not _require(view._stock.text.contains("10") and view._stock.text.contains("2") and view._need.text.contains("4")
			and view._cost.text.contains("+8") and view._cost.text.contains("−3"), "Stocks, daily need and shift exchange are all required."):
		return
	view._operator.select(2)
	view._operator.item_selected.emit(2)
	if not _require(requested == ["mira"] and view._operator.selected == 0, "Request must use the real ID and wait for confirmation."):
		return
	state["operatorId"] = "mira"
	state["blockerText"] = "The vent is burning. Open Incident to put out the fire."
	state["airProduced"] = 0
	state["powerSpent"] = 0
	state["lastShift"] = {"ran": false, "blockerText": "Not enough power."}
	view.apply_snapshot(state)
	var console := view.get_node("Screen/Console") as PanelContainer
	if not _require(view._operator.get_item_text(view._operator.selected) == "Mira" and view._operator_art.is_visible_in_tree()
			and console.is_ancestor_of(view._operator_art), "Confirmed assignee should have a named portrait inside the console."):
		return
	if not _require(view._cost.text.contains("+8") and view._cost.text.contains("−3")
			and view._readiness.text.contains("burning") and view._indicator.color == view.BLOCKED_LED, "Fire can block the shift without erasing its rated cost or output."):
		return
	if not _require(view._result.visible and view._result.text.contains("Not enough power") and not view._result.text.contains("−3"), "Blocked shift must not claim power expenditure."):
		return
	view._operator.select(0)
	view._operator.item_selected.emit(0)
	if not _require(requested == ["mira", ""], "Unstaffed is an explicit accepted selection."):
		return
	state["powerStock"] = 12
	state["active"] = true
	state["ratedAirOutput"] = 9
	state["ratedPowerCost"] = 4
	state["lastShift"] = {"ran": true, "airProduced": 8, "powerSpent": 3}
	view.apply_snapshot(state)
	if not _require(view._readiness.text.contains("Ready") and view._indicator.color == view.READY_LED and view._cost.text.contains("+9") and view._cost.text.contains("−4")
			and view._result.text.contains("+8") and view._result.text.contains("−3"), "Current rating and executed shift outcome must be separate."):
		return
	if not await _verify_layout(view):
		return
	view._back.pressed.emit()
	if not _require(not view._screen.visible, "Back should return to the bunker."):
		return
	view.open(state)
	if not _require(view._result.visible and view._result.text.contains("+8"), "Reopening must show the supplied persisted shift."):
		return
	var water: Variant = scene.instantiate()
	if not _require(water.has_method("configure_station") and water.configure_station("water"), "Shared scene must accept the requested water station before add_child."):
		water.free()
		return
	root.add_child(water)
	water.operator_requested.connect(func(id: String): requested.append(id))
	view.close()
	water.open({
		"crew": state["crew"], "operatorId": "mira", "active": false,
		"blockerText": "The pump is burning.", "resourceStock": 22, "powerStock": 10, "resourceDemand": 4,
		"condition": 36, "ratedWear": 16,
		"lastShift": {"ran": true, "resourceProduced": 8, "powerSpent": 2},
	})
	await process_frame
	if not _require(water._title.text == "Water treatment" and water._art.texture != null and water._art.texture.get_width() == 1536, "Water should have its own title and room art."):
		return
	if not _require(water._stock.text.contains("Water 22") and water._need.text.contains("water demand 4")
			and water._cost.text.contains("+8 water / −2 power") and water._result.text.contains("+8 water / −2 power")
			and water._need.text.contains("Condition 36%") and water._cost.text.contains("Wear 16")
			and water._readiness.text.contains("burning"), "Water rating, current blocker and completed result must agree without using air labels."):
		return
	if not _require(water._operator.get_item_text(water._operator.selected) == "Mira" and water._operator_art.is_visible_in_tree()
			and water._indicator.color == water.BLOCKED_LED, "Water selection and blocked indicator must use existing crew identity."):
		return
	water._operator.item_selected.emit(1)
	if not _require(requested[-1] == "ash" and water._operator.get_item_text(water._operator.selected) == "Mira", "Water uses the same authoritative selection behavior."):
		return
	if not await _verify_layout(water):
		return
	var fallback := water.get_node_or_null("Screen/RoomFallback") as Control
	if not _require(fallback != null, "Station fallback is missing."):
		return
	for station: String in ["air", "water", "food", "power"]:
		water.configure_station(station)
		water._set_room_art(null)
		water.open({"revision": 1, "power": 1, "fuel": 1, "condition": 76})
		await process_frame
		var art_area := fallback.get_global_rect()
		var console_area: Rect2 = water.get_node("Screen/Console").get_global_rect()
		if not _require(fallback.is_visible_in_tree() and fallback.get("station") == station
				and fallback.mouse_filter == Control.MOUSE_FILTER_IGNORE and not art_area.intersects(console_area),
				"Missing review art must show a distinct station illustration outside the control area: " + station):
			return
		if not _require(water._back.is_visible_in_tree(), "Fallback art must not hide the way back."):
			return
	if not _require(water._run_button.is_visible_in_tree() and not water._run_button.disabled,
			"The generator controls must remain reachable with fallback art."):
		return
	water._set_room_art(ImageTexture.create_from_image(Image.create(8, 8, false, Image.FORMAT_RGBA8)))
	if not _require(not fallback.is_visible_in_tree(), "Available review art must hide the fallback."):
		return
	print("PASS shared air/water shift view, conditions, crew IDs and 48 px targets at 800×360, 960×540 and 1080×490")
	quit(0)


func _verify_layout(view: Variant) -> bool:
	for extent: Vector2i in [Vector2i(800, 360), Vector2i(960, 540), Vector2i(1080, 490)]:
		root.size = extent
		await process_frame
		await process_frame
		var bounds := root.get_visible_rect()
		var factors := Vector2(extent) / bounds.size
		var scale_factor := minf(factors.x, factors.y)
		if not _require(view._operator_art.size.y * scale_factor <= 50.0, "Operator portrait should stay small at " + str(extent)):
			return false
		view._snapshot["upgradeLevel"] = 0
		view.apply_snapshot(view._snapshot)
		for control: Control in [view._back, view._operator, view._upgrade]:
			var box := control.get_global_rect()
			if not _require(bounds.encloses(box) and minf(box.size.x, box.size.y) * scale_factor >= 48.0, "Touch control clipped or under 48px at " + str(extent)):
				return false
		for label: Label in [view._stock, view._need, view._cost, view._readiness, view._result]:
			if not _require(bounds.encloses(label.get_global_rect()), "Required ventilation text clipped at " + str(extent)):
				return false
		if not _require(not view._upgrade.get_global_rect().intersects((view.get_node("Screen/Console") as Control).get_global_rect()), "Upgrade control overlaps console at " + str(extent)):
			return false
		if not _require(not view._back.get_global_rect().intersects(view._operator.get_global_rect()), "Touch controls overlap at " + str(extent)):
			return false
	return true
