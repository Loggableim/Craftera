extends SceneTree

const EXPAND := preload("res://scenes/expand_bay.tscn")
const PROJECT := "infrastructure.floor-expansion"

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use an empty isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	var menu = EXPAND.instantiate()
	menu._android_economy = true
	root.add_child(menu)
	await process_frame
	menu._checking_host = false
	menu._host_required = false
	menu._bootstrap_bag()
	menu._refresh()
	var row: Button
	for candidate in menu.room_column.get_children():
		if candidate is Button and candidate.get_meta("room_id", "") == PROJECT:
			row = candidate
	if row == null:
		fail("The infrastructure project must be offered independently")
		return
	row.pressed.emit()
	if not menu.confirm_button.disabled or not menu.selected_cost.text.contains("0/2") or not menu.selected_cost.text.contains("0/4"):
		fail("Show exact costs and prevent an unfunded build")
		return
	Last100RunState.set_materials({"metal":2,"wood":2,"construction-material":4})
	Last100RunState.save()
	menu._refresh()
	if menu.confirm_button.disabled or not menu.selected_cost.text.contains("2/2") or not menu.selected_cost.text.contains("4/4"):
		fail("Show affordable costs before explicit confirmation")
		return
	menu.confirm_button.pressed.emit()
	if not Last100RunState.floor_unlocked() or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 0 or Last100RunState.material_amount("construction-material") != 0:
		fail("Confirmation must unlock and spend exactly once")
		return
	if Last100RunState.has_built_room("room.workshop") or not menu._find_room("room.workshop").materials == {"metal":3,"wood":2,"construction-material":4}:
		fail("Workshop state and Android starter price must remain independent")
		return
	menu._on_build_pressed(PROJECT)
	if not Last100RunState.load_from_disk() or not Last100RunState.floor_unlocked():
		fail("Completion must persist after a duplicate press and reload")
		return
	var desktop = EXPAND.instantiate()
	desktop._android_economy = false
	root.add_child(desktop)
	await process_frame
	desktop._checking_host = false
	desktop._host_required = false
	if desktop._floor_project_available() or not desktop._find_room(PROJECT).is_empty():
		fail("Desktop must not offer Android floor construction")
		return
	print("PASS stairs UI: desktop gate, visible costs, insufficient funds, confirmation, workshop independence, duplicate and reload")
	menu.queue_free()
	desktop.queue_free()
	await process_frame
	quit(0)
