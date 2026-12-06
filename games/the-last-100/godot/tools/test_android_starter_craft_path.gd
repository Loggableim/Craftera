extends SceneTree

const INVENTORY := preload("res://scenes/loot_inventory.tscn")
const EXPAND := preload("res://scenes/expand_bay.tscn")
const RUIN := preload("res://scenes/ruin_crawl.tscn")
const ROUTE := ["EnterButton", "EnterButton", "EnterButton", "SkipButton", "EnterButton", "EnterButton"]

func _initialize() -> void:
	call_deferred("_run")

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func count_extinguishers() -> int:
	var count := 0
	for item in Last100RunState.item_instances:
		if item is Dictionary and item.get("itemId") == Last100RunState.EXTINGUISHER_ITEM_ID:
			count += 1
	return count

func inventory_android() -> Control:
	var inventory = INVENTORY.instantiate()
	inventory._android_inventory = true
	root.add_child(inventory)
	return inventory

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use a fresh isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	var temp := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force initial save error")
		return
	var inventory := inventory_android()
	await process_frame
	if not inventory._starter_notice.contains("could not be saved") or not Last100RunState.item_instances.is_empty() or Last100RunState.flags.has(Last100RunState.OFFLINE_STARTER_ITEMS_FLAG) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Failed starter save must report failure and restore empty inventory and marker")
		return
	inventory.queue_free()
	await process_frame
	DirAccess.remove_absolute(temp)
	inventory = inventory_android()
	await process_frame
	if not inventory._starter_notice.contains("ration brick") or not inventory._starter_notice.contains("ratchet set") or count_extinguishers() != 0 or Last100RunState.item_instances.size() != 2 or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("construction-material") != 0:
		fail("Starter must be named, once saved, and contain no extinguisher or materials")
		return
	if not Last100RunState.load_from_disk() or count_extinguishers() != 0 or not Last100RunState.flags.has(Last100RunState.OFFLINE_STARTER_ITEMS_FLAG):
		fail("Starter and issued marker must survive reload")
		return
	inventory.queue_free()
	await process_frame
	Last100RunState.item_instances = []
	if not Last100RunState.save():
		fail("Could not save an emptied inventory")
		return
	inventory = inventory_android()
	await process_frame
	if not Last100RunState.item_instances.is_empty() or count_extinguishers() != 0:
		fail("An emptied inventory must not be refilled on reopen")
		return
	inventory.queue_free()
	await process_frame
	for run in range(4):
		var ruin = RUIN.instantiate()
		ruin._android_offline = true
		root.add_child(ruin)
		await process_frame
		for button_name in ROUTE:
			(ruin.find_child(button_name, true, false) as Button).pressed.emit()
			await process_frame
		if not ruin._finished or int(ruin._last_result.score) != 80 or count_extinguishers() != 0:
			fail("Each true seed-11 route must produce score 80 without an extinguisher drop")
			return
		ruin.queue_free()
		await process_frame
		if run == 2:
			if Last100RunState.material_amount("metal") != 3 or Last100RunState.material_amount("wood") != 3 or Last100RunState.material_amount("construction-material") != 6:
				fail("Three real runs must yield 3 metal / 3 wood / 6 building material")
				return
			var expand = EXPAND.instantiate()
			expand._android_economy = true
			root.add_child(expand)
			await process_frame
			expand._checking_host = false
			expand._host_required = false
			expand._bootstrap_bag()
			expand._refresh()
			expand._select_room("room.workshop")
			if expand.confirm_button.disabled or not expand.selected_cost.text.contains("3/3") or not expand.selected_cost.text.contains("3/2") or not expand.selected_cost.text.contains("6/4"):
				fail("Workshop must show the affordable price before paid confirmation")
				return
			expand.confirm_button.pressed.emit()
			if not Last100RunState.has_built_room("room.workshop") or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("wood") != 1 or Last100RunState.material_amount("construction-material") != 2:
				fail("Workshop must cost exactly 3 metal / 2 wood / 4 building material")
				return
			expand.queue_free()
			await process_frame
	if Last100RunState.material_amount("metal") != 1 or Last100RunState.material_amount("wood") != 2 or Last100RunState.material_amount("construction-material") != 4:
		fail("Fourth run must earn the craft inputs")
		return
	inventory = inventory_android()
	await process_frame
	var craft := inventory.craft_button as Button
	if craft.disabled:
		fail("Paid workshop and looted ingredients must enable crafting")
		return
	var before := {"items":Last100RunState.item_instances.duplicate(true), "mats":Last100RunState.materials.duplicate(true), "chips":Last100RunState.survival_chips.duplicate(true), "deltas":Last100RunState.last_chip_deltas.duplicate(true)}
	var disk_before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	if DirAccess.make_dir_absolute(temp) != OK:
		fail("Could not force craft save error")
		return
	craft.pressed.emit()
	if Last100RunState.item_instances != before.items or Last100RunState.materials != before.mats or Last100RunState.survival_chips != before.chips or Last100RunState.last_chip_deltas != before.deltas or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != disk_before:
		fail("Failed craft must roll back items, materials, power chip, deltas and disk")
		return
	DirAccess.remove_absolute(temp)
	craft.pressed.emit()
	craft.pressed.emit()
	if count_extinguishers() != 1 or Last100RunState.material_amount("metal") != 0 or Last100RunState.material_amount("construction-material") != 3:
		fail("Craft and duplicate press must spend once and yield exactly one extinguisher")
		return
	inventory.queue_free()
	await process_frame
	if not Last100RunState.load_from_disk() or count_extinguishers() != 1:
		fail("Craft must survive reload")
		return
	Last100RunState.ensure_room_devices()
	Last100RunState.room_devices.devices["device.generator"].onFire = true
	var pending := Last100RunState.pending_fire_or_wear_incident(false)
	if pending.get("eventId") != "event.room-fire":
		fail("Actual Android fire reaction must be available")
		return
	var choice: Dictionary = {}
	for row in pending.get("choices", []):
		if row is Dictionary and row.get("id") == "extinguish-item":
			choice = row
	if choice.is_empty() or not Last100RunState.apply_event_tags(choice.immediateTags, "event.room-fire") or count_extinguishers() != 0 or Last100RunState.has_room_fire():
		fail("Actual fire choice must consume the extinguisher and clear the fire")
		return
	if not Last100RunState.load_from_disk() or count_extinguishers() != 0 or Last100RunState.has_room_fire():
		fail("Fire response must survive reload")
		return
	Last100RunState.reset()
	Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
	if not Last100RunState.ensure_sample_inventory(true) or count_extinguishers() != 1:
		fail("Existing/legacy extinguisher must never be removed")
		return
	Last100RunState.reset()
	if not Last100RunState.ensure_sample_inventory(false) or count_extinguishers() != 1:
		fail("Desktop empty-inventory demo fallback must remain unchanged")
		return
	print("PASS initial save failure, named one-shot starter, four real ruin runs, paid workshop, atomic craft, fire and legacy")
	quit(0)
