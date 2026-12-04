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
	Last100RunState.survival_chips.water = 20
	Last100RunState.survival_chips.food = 0
	Last100RunState.survival_chips.power = 20
	var day := Last100RunState.advance_android_day(1)
	if not day.ok or int(day.shortages.food) != 4 or int(day.shortages.air) != 0 or int(day.shortages.water) != 0:
		fail("Expected a real food-only shortage")
		return
	var receipt: Dictionary = Last100RunState.ventilation_state().lastDay.duplicate(true)
	var scene: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	scene._offline_shortage_projection = true
	root.add_child(scene)
	for i in range(8):
		await process_frame
	var initial := await refresh(scene)
	if initial.alert.get("severity") != "critical" or not str(initial.alert.get("text", "")).contains("Low stock: Food") or not initial.shown.contains("Food 4"):
		fail("The current shortage must be critical and visible")
		return
	if not Last100RunState.set_ventilation_operator("p0"):
		fail("Could not assign a ventilation worker")
		return
	var assigned := await refresh(scene)
	if assigned.alert != initial.alert or Last100RunState.survival_chips.food != 0:
		fail("An assignment without a production day cannot fix stock")
		return
	if not Last100RunState.use_item_instance(str(ration.instanceId)).ok or Last100RunState.survival_chips.food != 2:
		fail("First ration must really add two food")
		return
	var partial := await refresh(scene)
	if partial.alert.get("severity") != "critical" or not str(partial.alert.get("text", "")).contains("Low stock: Food"):
		fail("Two food for four residents is still critical")
		return
	if not Last100RunState.use_item_instance("test-second-ration").ok or Last100RunState.survival_chips.food != 4:
		fail("Second food item must actually cover four-person demand")
		return
	var covered := await refresh(scene)
	var text: String = covered.alert.get("text", "")
	print("CHECK covered alert=", covered.alert, " visible=", covered.shown)
	if covered.alert.get("severity") != "info" or not text.contains("Day 2 shortage") or not text.contains("Food 4") or not text.contains("Affected stocks now cover daily need") or text.contains("Low stock"):
		fail("Covered stock must keep historical receipt but downgrade it to info")
		return
	if Last100RunState.ventilation_state().lastDay != receipt:
		fail("Use and assignment must preserve historical receipt")
		return
	var loaded := Last100RunState.load_from_disk()
	var loaded_receipt: Dictionary = Last100RunState.ventilation_state().lastDay
	if not loaded or Last100RunState.survival_chips.food != 4 or int(loaded_receipt.get("day", 0)) != 2 or int(loaded_receipt.get("shortages", {}).get("food", 0)) != 4 or int(loaded_receipt.get("shortages", {}).get("air", -1)) != 0 or int(loaded_receipt.get("shortages", {}).get("water", -1)) != 0:
		fail("Reload must preserve stock and historical shortage receipt")
		return
	var reload := await refresh(scene)
	if reload.alert != covered.alert:
		fail("Reload must preserve the covered-state projection")
		return
	Last100RunState.room_devices.devices["device.vent-heater"].onFire = true
	Last100RunState.flags["flag.room-fire"] = true
	var fire := await refresh(scene)
	if not fire.shown.to_lower().contains("fire"):
		fail("Fire must take visual priority")
		return
	scene._offline_shortage_projection = false
	var desktop := await refresh(scene)
	if not desktop.alert.is_empty():
		fail("Desktop authority must not get Android shortage projection")
		return
	print("PASS real food use, shortage and covered projection, assignment, reload, fire and desktop gate")
	quit(0)
