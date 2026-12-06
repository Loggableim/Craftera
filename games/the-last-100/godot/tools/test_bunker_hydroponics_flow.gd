extends SceneTree

const RUIN := preload("res://scenes/ruin_crawl.tscn")
const EXPAND := preload("res://scenes/expand_bay.tscn")
const HYDROPONICS := "room.hydroponics"
const ROUTE := ["EnterButton", "EnterButton", "EnterButton", "SkipButton", "EnterButton", "EnterButton"]


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if not _expect(not FileAccess.file_exists(Last100RunState.SAVE_PATH), "Use an isolated Godot profile."):
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(1080, 490)
	Last100RunState.set_crew_roster([
		{"id": "ash", "displayName": "Ash"}, {"id": "mira", "displayName": "Mira"},
		{"id": "holt", "displayName": "Holt"}, {"id": "rook", "displayName": "Rook"},
	])
	var expand := EXPAND.instantiate()
	expand._android_economy = true
	root.add_child(expand)
	await process_frame
	expand._checking_host = false
	expand._host_required = false
	expand._bootstrap_bag()
	expand._refresh()
	expand._select_room(HYDROPONICS)
	if not _expect(expand.confirm_button.disabled and expand.selected_cost.text.contains("0/3") and expand.selected_cost.text.contains("0/2") and expand.selected_cost.text.contains("0/4"), "Hydroponics must show the affordable-by-loot Android tariff, with no free materials."):
		return
	for _run_index in range(3):
		var ruin := RUIN.instantiate()
		root.add_child(ruin)
		ruin._sidecar._desktop = false
		ruin._reward_initial_pending = false
		for button_name in ROUTE:
			(ruin.find_child(button_name, true, false) as Button).pressed.emit()
			await process_frame
		if not _expect(ruin._finished and int(ruin._last_result.score) == 80, "Three actual Ruin routes must earn the build price."):
			return
		ruin.queue_free()
		await process_frame
	expand._refresh()
	expand._select_room(HYDROPONICS)
	if not _expect(not expand.confirm_button.disabled, "The earned resources must unlock the confirmed build."):
		return
	expand.confirm_button.pressed.emit()
	if not _expect(Last100RunState.has_built_room(HYDROPONICS) and Last100RunState.material_amount("metal") == 0 and Last100RunState.material_amount("wood") == 1 and Last100RunState.material_amount("construction-material") == 2, "Build must consume exactly 3 metal, 2 wood, 4 building material."):
		return
	expand.queue_free()
	await process_frame
	var bunker: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	var demo := bunker.get_node("ScavengeDemo")
	demo.set("_offline_workshop", true)
	demo.call("_layout_column")
	var hydro: CanvasLayer = bunker.call("_attach_hydroponics_view")
	var air: CanvasLayer = bunker.call("_attach_ventilation_view")
	var water: CanvasLayer = bunker.call("_attach_water_treatment_view")
	(_button(demo, "MoreActionsButton") as Button).pressed.emit()
	await process_frame
	var hydro_button := _button(demo, "HydroponicsButton")
	(demo.get("_extra_scroll") as ScrollContainer).ensure_control_visible(hydro_button)
	await process_frame
	hydro_button.pressed.emit()
	if not _expect(hydro._screen.visible and hydro._title.text == "Hydroponics" and hydro._cost.text.contains("+6 food / −2 power / −2 water"), "The bunker shortcut must expose the food shift and both inputs."):
		return
	hydro.close()
	demo.ventilation_requested.emit()
	air._operator.item_selected.emit(1)
	air.close()
	demo.water_treatment_requested.emit()
	water._operator.item_selected.emit(2)
	water.close()
	hydro_button.pressed.emit()
	hydro._operator.item_selected.emit(1)
	if not _expect(hydro._readiness.text.contains("assigned to ventilation"), "A second assignment for Ash must be rejected in the room UI."):
		return
	hydro._operator.item_selected.emit(3)
	if not _expect(Last100RunState.hydroponics_state().operatorId == "holt" and hydro._readiness.text.contains("Ready"), "A free grower must be saved and shown as ready."):
		return
	hydro.close()
	var before := Last100RunState.get_survival_chips()
	bunker.get_node("HostReportStub").call("_advance_android_presentation_day")
	var after := Last100RunState.get_survival_chips()
	if not _expect(int(after.food) == int(before.food) + 2 and int(after.water) == int(before.water) + 2 and int(after.air) == int(before.air) + 4 and int(after.power) == int(before.power) - 9, "Three shifts must book the actual food, air, water and power deltas."):
		return
	if not _expect(Last100RunState.load_from_disk(), "The daily effects must survive loading."):
		return
	hydro_button.pressed.emit()
	if not _expect(hydro._result.visible and hydro._result.text.contains("+6 food / −2 power / −2 water"), "The loaded save must display the recorded harvest. Visible: %s. Text: %s. Saved receipt: %s" % [hydro._result.visible, hydro._result.text, Last100RunState.hydroponics_state().lastDay]):
		return
	bunker.queue_free()
	await process_frame
	print("PASS: earned Hydroponics, three distinct operators, confirmed harvest and loaded receipt.")
	quit(0)


func _button(owner: Node, name: String) -> Button:
	return owner.find_child(name, true, false) as Button


func _expect(condition: bool, message: String) -> bool:
	if not condition:
		push_error(message)
		quit(1)
	return condition
