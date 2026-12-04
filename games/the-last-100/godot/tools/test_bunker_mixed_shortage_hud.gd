extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func refresh(scene: Node) -> Dictionary:
	var host: Variant = scene.get_node("HostReportStub")
	host._using_sidecar = false
	host._awaiting_initial_sidecar = false
	scene._merge_run_state_hud_summary()
	await process_frame
	await process_frame
	var hud: Variant = scene.get_node("HUD")
	var shown: String = hud.find_child("AlertStrip", true, false).get_node("Row/Message").text
	for entry in hud.get_snapshot().get("alerts", []):
		if entry is Dictionary and entry.get("kind") == "offline-daily-shortage":
			return {"alert": entry.duplicate(true), "shown": shown}
	return {"alert": {}, "shown": shown}

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	if not Last100RunState.ensure_sample_inventory(true):
		fail("Starter inventory failed")
		return
	var ration: Dictionary = {}
	for item in Last100RunState.item_instances:
		if item.get("itemId") == "item.food.ration-brick":
			ration = item.duplicate(true)
	if ration.is_empty():
		fail("Starter ration absent")
		return
	# The second real food item is a fixture representing a separately acquired ration.
	var second := ration.duplicate(true)
	second.instanceId = "test-second-ration"
	Last100RunState.add_item_instance(second)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.air = 20
	Last100RunState.survival_chips.water = 0
	Last100RunState.survival_chips.food = 0
	Last100RunState.survival_chips.power = 20
	var scene: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	scene._offline_shortage_projection = true
	root.add_child(scene)
	for i in range(8):
		await process_frame
	var host: Variant = scene.get_node("HostReportStub")
	host._using_sidecar = false
	host._awaiting_initial_sidecar = false
	host._advance_android_presentation_day()
	var day: Dictionary = Last100RunState.ventilation_state().lastDay
	if int(day.get("day", 0)) != 2 or int(day.shortages.food) != 4 or int(day.shortages.water) != 4 or int(day.shortages.air) != 0:
		fail("Expected a real two-resource shortage through the day handler")
		return
	var receipt: Dictionary = day.duplicate(true)
	var initial := await refresh(scene)
	var before_text: String = initial.alert.get("text", "")
	if initial.alert.get("severity") != "critical" or not before_text.contains("Low stock: Water, Food") or not initial.shown.contains("Water 4") or not initial.shown.contains("Food 4"):
		fail("Both shortages must be critical and visible initially")
		return
	if not Last100RunState.use_item_instance(str(ration.instanceId)).ok or not Last100RunState.use_item_instance("test-second-ration").ok:
		fail("The two actual food items must be usable")
		return
	if int(Last100RunState.survival_chips.food) != 4 or int(Last100RunState.survival_chips.water) != 0:
		fail("Food must cover daily demand while water remains empty")
		return
	var partial := await refresh(scene)
	var text: String = partial.alert.get("text", "")
	print("CHECK partially covered alert=", partial.alert, " visible=", partial.shown)
	if partial.alert.get("severity") != "critical" or not text.begins_with("Low stock: Water ·") or not text.contains("Water 4") or not text.contains("Food 4") or partial.shown != text or text.contains("stocks now cover"):
		fail("Remaining water must stay critical while history retains both shortages")
		return
	if Last100RunState.ventilation_state().lastDay != receipt:
		fail("Food use must not alter historical receipt")
		return
	if not Last100RunState.load_from_disk():
		fail("Reload failed")
		return
	var restored: Dictionary = Last100RunState.ventilation_state().lastDay
	if int(Last100RunState.survival_chips.food) != 4 or int(Last100RunState.survival_chips.water) != 0 or int(restored.get("day", 0)) != 2 or int(restored.get("shortages", {}).get("food", 0)) != 4 or int(restored.get("shortages", {}).get("water", 0)) != 4:
		fail("Reload must preserve stock and both historical deficits")
		return
	var reload := await refresh(scene)
	if reload.alert != partial.alert or reload.shown != partial.shown:
		fail("Mixed warning must be unchanged after reload")
		return
	print("PASS real mixed shortage, actual food use, water still critical and receipt after reload")
	quit(0)
