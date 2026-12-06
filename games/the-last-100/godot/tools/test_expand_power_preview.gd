extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an isolated profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	Last100RunState.reset()
	Last100RunState.set_materials({"metal": 12, "wood": 12, "construction-material": 20})
	Last100RunState.ensure_survival_chips()
	Last100RunState.survival_chips.power = 76
	if not Last100RunState.save():
		fail("Could not save fixture.")
		return
	var view = load("res://scenes/expand_bay.tscn").instantiate()
	view._android_economy = true
	root.add_child(view)
	for frame in range(5): await process_frame
	view._checking_host = false
	view._host_required = false
	view._refresh()
	view._select_room("room.workshop")
	for frame in range(3): await process_frame
	var plan := view.get_node_or_null("%ConstructionPlan") as Control
	var header := view.get_node_or_null("%ExpandHeader") as Control
	var details := view.get_node_or_null("%ConstructionDetails") as Control
	if plan == null or header == null or details == null:
		fail("The room list, construction plan and price must be distinct panes with a fixed return.")
		return
	var visible := root.get_visible_rect()
	if not header.get_global_rect().encloses(view.continue_button.get_global_rect()) or not details.get_global_rect().encloses(view.confirm_button.get_global_rect()):
		fail("Return belongs in the header and build beside the price.")
		return
	if view.room_scroll.get_global_rect().intersects(plan.get_global_rect()) or plan.get_global_rect().intersects(details.get_global_rect()) or not visible.encloses(plan.get_global_rect()):
		fail("Room list, plan and prices must fit side by side.")
		return
	view.room_preview.texture = null
	view._refresh_construction_plan()
	for frame in range(2): await process_frame
	if not view.bay_map.visible or not plan.get_global_rect().encloses(view.bay_map.get_global_rect()) or view.room_preview.visible or not view.plan_caption.text.contains("Bay 5"):
		fail("The selected bay must have a readable floor plan without optional artwork.")
		return
	if not view.selected_cost.text.contains("Power 76 → 73") or view.confirm_button.disabled:
		fail("Workshop must show actual 76 → 73 before confirmation: " + view.selected_cost.text)
		return
	if view.selected_cost.get_visible_line_count() < view.selected_cost.get_line_count() or not root.get_visible_rect().encloses(view.selected_cost.get_global_rect()) or not root.get_visible_rect().encloses(view.confirm_button.get_global_rect()):
		fail("Power preview and confirmation must be visible at 800×360")
		return
	var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	DirAccess.make_dir_absolute(blocked)
	view.confirm_button.pressed.emit()
	DirAccess.remove_absolute(blocked)
	if int(Last100RunState.get_survival_chips().power) != 76 or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before or not view.selected_cost.text.contains("Power 76 → 73"):
		fail("Failed save must preserve power and still show conditional preview")
		return
	view.confirm_button.pressed.emit()
	if int(Last100RunState.get_survival_chips().power) != 73 or not Last100RunState.has_built_room("room.workshop"):
		fail("Workshop must actually produce previewed 76 → 73")
		return
	Last100RunState.survival_chips.power = 0
	view._refresh()
	view._select_room("room.hydroponics")
	if not view.selected_cost.text.contains("Power 0 → 1") or view.confirm_button.disabled:
		fail("At zero, clamped material charge precedes room +1: " + view.selected_cost.text)
		return
	view.confirm_button.pressed.emit()
	if int(Last100RunState.get_survival_chips().power) != 1:
		fail("Room build at zero must match preview 0 → 1")
		return
	view._refresh()
	view._select_room(view.FLOOR_PROJECT_ID)
	if not view.selected_cost.text.contains("Power 1 → 1"):
		fail("Stairs spend materials directly and must not change power: " + view.selected_cost.text)
		return
	view.confirm_button.pressed.emit()
	if not Last100RunState.floor_unlocked() or int(Last100RunState.get_survival_chips().power) != 1:
		fail("Stair power must stay unchanged")
		return
	var desktop = load("res://scenes/expand_bay.tscn").instantiate()
	desktop._android_economy = false
	root.add_child(desktop)
	await process_frame
	desktop._checking_host = false
	desktop._host_required = false
	desktop._refresh()
	desktop._select_room("room.storage")
	if desktop.selected_cost.text.contains("Power"):
		fail("Desktop must not show Android local projection")
		return
	print("PASS room 76→73 and 0→1, stairs unchanged, failed save and desktop gate at 800×360")
	quit(0)
