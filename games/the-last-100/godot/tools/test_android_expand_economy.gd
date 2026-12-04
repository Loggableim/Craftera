extends SceneTree

const EXPAND := preload("res://scenes/expand_bay.tscn")
const RUIN := preload("res://scenes/ruin_crawl.tscn")
const ROUTE := ["EnterButton", "EnterButton", "EnterButton", "SkipButton", "EnterButton", "EnterButton"]

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated user profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	var expand = EXPAND.instantiate()
	expand._android_economy = true
	root.add_child(expand)
	await process_frame
	expand._checking_host = false
	expand._host_required = false
	expand._bootstrap_bag()
	expand._refresh()
	if Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 0 or Last100RunState.material_amount("construction-material") != 0:
		fail("Opening build must not grant materials")
		return
	expand._select_room("room.workshop")
	if not expand.confirm_button.disabled or not expand.selected_cost.text.contains("0/3") or not expand.selected_cost.text.contains("0/2") or not expand.selected_cost.text.contains("0/4"):
		fail("Empty bag must display the actual starter price and prevent building")
		return
	expand._confirm_selected()
	if Last100RunState.has_built_room("room.workshop"):
		fail("Cannot build without materials")
		return
	for run in range(3):
		var ruin = RUIN.instantiate()
		ruin._android_offline = true
		root.add_child(ruin)
		await process_frame
		for button_name in ROUTE:
			(ruin.find_child(button_name, true, false) as Button).pressed.emit()
			await process_frame
		if not ruin._finished or int(ruin._last_result.score) != 80:
			fail("Six real choices must finish the proven seed-11 route")
			return
		ruin.queue_free()
		await process_frame
	if Last100RunState.material_amount("metal") != 3 or Last100RunState.material_amount("wood") != 3 or Last100RunState.material_amount("construction-material") != 6:
		fail("Three runs must earn exactly 3 metal, 3 wood, 6 construction material")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.material_amount("metal") != 3:
		fail("Ruin haul must survive reload")
		return
	expand._refresh()
	expand._select_room("room.workshop")
	if expand.confirm_button.disabled or not expand.selected_cost.text.contains("3/3") or not expand.selected_cost.text.contains("3/2") or not expand.selected_cost.text.contains("6/4"):
		fail("The affordable price must be shown before confirmation")
		return
	var saved_bytes := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var before_materials := Last100RunState.materials.duplicate(true)
	var before_chips := Last100RunState.get_survival_chips()
	var before_devices := Last100RunState.room_devices.duplicate(true)
	var before_attraction := Last100RunState.attraction
	var temp_path := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp_path) != OK:
		fail("Could not block the temporary save file in the isolated profile")
		return
	expand.confirm_button.pressed.emit()
	DirAccess.remove_absolute(temp_path)
	if Last100RunState.has_built_room("room.workshop") or Last100RunState.materials != before_materials \
			or Last100RunState.get_survival_chips() != before_chips or Last100RunState.room_devices != before_devices \
			or Last100RunState.attraction != before_attraction or Last100RunState.pending_bay_fanfare_id != "" \
			or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != saved_bytes or expand.confirm_button.disabled:
		fail("Failed build must preserve the save, revert local effects and leave confirmation available")
		return
	expand.confirm_button.pressed.emit()
	if not Last100RunState.has_built_room("room.workshop") or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 1 or Last100RunState.material_amount("construction-material") != 2:
		fail("Confirm must build once and spend exactly the shown price")
		return
	if not Last100RunState.load_from_disk() or not Last100RunState.has_built_room("room.workshop"):
		fail("Built room must survive reload")
		return
	var saved_bag := Last100RunState.materials.duplicate(true)
	expand._bootstrap_bag()
	expand._on_build_pressed("room.workshop")
	if Last100RunState.materials != saved_bag or not Last100RunState.has_built_room("room.workshop"):
		fail("Reopening and duplicate build must preserve an existing save")
		return
	var desktop = EXPAND.instantiate()
	desktop._android_economy = false
	root.add_child(desktop)
	await process_frame
	var desktop_price: Dictionary = desktop._find_room("room.workshop").materials
	if desktop_price.size() != 3 or float(desktop_price.get("metal", -1)) != 16.0 \
			or float(desktop_price.get("wood", -1)) != 6.0 or float(desktop_price.get("construction-material", -1)) != 8.0:
		fail("Desktop workshop price changed")
		return
	print("PASS empty bag → three seed-11 ruin routes → 3/3/6 → workshop costs 3/2/4 → 0/1/2; reload and desktop price")
	expand.queue_free()
	desktop.queue_free()
	await process_frame
	quit(0)
