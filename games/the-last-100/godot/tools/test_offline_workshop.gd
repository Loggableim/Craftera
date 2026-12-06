extends SceneTree
## Use a fresh isolated Godot profile.

const INVENTORY := preload("res://scenes/loot_inventory.tscn")
const INCIDENT := preload("res://scenes/event_decision.tscn")
const STATE := preload("res://scripts/run_state.gd")


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var run_state: Variant = STATE
	var inventory := INVENTORY.instantiate()
	root.add_child(inventory)
	if not inventory.has_method("_enable_offline_workshop"):
		_fail("Inventory needs a Workshop craft action.")
		return
	Last100RunState.item_instances = []
	inventory.call("_enable_offline_workshop")
	var craft := inventory.find_child("CraftExtinguisher", true, false) as Button
	var workshop_status := inventory.workshop_status as Label
	var materials := inventory.status_label as Label
	var equipment := inventory._equipment_heading as Label
	if equipment == null or not equipment.text.contains("Equipment") or not materials.text.contains("Materials"):
		_fail("Offline inventory must visibly separate material stocks and equipment.")
		return
	if not workshop_status.text.contains("Expand") or not craft.text.contains("metal"):
		_fail("An unbuilt workshop must explain the next action and recipe cost.")
		return
	await create_timer(0.6).timeout
	for viewport_size in [Vector2i(1080, 490), Vector2i(1100, 600), Vector2i(1600, 720)]:
		root.size = viewport_size
		await process_frame
		inventory.call("_on_viewport_resized")
		await process_frame
		var close := inventory.get_node("Margin/Column/CloseBar/CloseButton") as Button
		if craft.size.y < 48 or close.size.y < 48 or not root.get_visible_rect().encloses(craft.get_global_rect()) or not root.get_visible_rect().encloses(close.get_global_rect()) or craft.get_global_rect().intersects(close.get_global_rect()):
			_fail("Recipe and return controls must remain reachable at %s." % viewport_size)
			return
	if craft == null or not craft.disabled:
		_fail("Crafting must be locked before the Workshop is built.")
		return

	Last100RunState.set_built_room_ids(["room.workshop"])
	Last100RunState.item_instances = []
	Last100RunState.set_materials({})
	inventory.call("_refresh_grid")
	if not workshop_status.text.contains("metal") or not workshop_status.text.contains("building material") or not workshop_status.text.contains("Ruin Crawl"):
		_fail("Missing recipe ingredients must be shown beside the recipe.")
		return
	if not craft.disabled or run_state.craft_fire_extinguisher().get("ok", true):
		_fail("The recipe must reject missing supplies.")
		return
	Last100RunState.set_materials({"metal": 1})
	inventory.call("_refresh_grid")
	if not workshop_status.text.contains("Missing 1 building material") or workshop_status.text.contains("Missing 1 metal"):
		_fail("Recipe must name only the ingredient still missing.")
		return
	Last100RunState.set_materials({})
	Last100RunState.apply_minigame_result({
		"gameId": "ruin-crawl", "score": 80,
		"rewards": [
			{"kind": "resource", "resource": "metal", "amount": 1},
			{"kind": "resource", "resource": "construction-material", "amount": 2},
		],
	})
	inventory.call("_refresh_grid")
	if craft.disabled:
		_fail("Looted metal and construction material should unlock crafting.")
		return
	if not workshop_status.text.contains("Craft"):
		_fail("Available ingredients must show the next craft action.")
		return
	craft.pressed.emit()
	craft.pressed.emit()
	if not Last100RunState.has_extinguisher_item() or not craft.disabled 			or Last100RunState.item_instances.size() != 1 			or Last100RunState.material_amount("metal") != 0 			or Last100RunState.material_amount("construction-material") != 1:
		_fail("Repeated input must spend once and yield exactly one extinguisher.")
		return
	var atlas_icon := "res://assets/ui/generated/items/item.tool.fire-extinguisher.png"
	if ResourceLoader.exists(atlas_icon, "Texture2D"):
		var shown: Texture2D = inventory.call("_load_item_icon", Last100RunState.item_instances[0])
		if not shown or shown.resource_path != atlas_icon:
			_fail("The existing extinguisher item must display its matching atlas icon.")
			return
	var fake: Dictionary = Last100RunState.item_instances[0].duplicate(true)
	fake["itemId"] = "item.tool.other"
	fake["name"] = "Other gear"
	Last100RunState.item_instances.push_front(fake)
	inventory.call("_refresh_grid")
	if inventory.item_grid.get_child(0).get_meta("item_id", "") != Last100RunState.EXTINGUISHER_ITEM_ID or Last100RunState.item_instances[0].get("itemId") != "item.tool.other":
		_fail("Extinguisher must be displayed first without reordering stored items.")
		return
	Last100RunState.item_instances.pop_front()
	inventory.call("_refresh_grid")
	if not workshop_status.text.contains("Incident") or not workshop_status.text.contains("bunker"):
		_fail("A ready extinguisher must lead back to Incident through the bunker.")
		return
	inventory.queue_free()
	await process_frame
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or not Last100RunState.has_extinguisher_item() 			or Last100RunState.material_amount("construction-material") != 1:
		_fail("Craft output and costs must survive a reload.")
		return

	Last100RunState.tick_room_devices(4)
	var active_inventory := INVENTORY.instantiate()
	root.add_child(active_inventory)
	active_inventory.call("_enable_offline_workshop")
	if Last100RunState.has_room_fire() and not active_inventory.workshop_status.text.contains("Fire active"):
		_fail("An active fire must prioritize returning to Incident.")
		return
	active_inventory.queue_free()
	await process_frame
	var incident := INCIDENT.instantiate()
	root.add_child(incident)
	var burning := Last100RunState.burning_room_ids().size()
	incident.call("_on_choice_pressed", "extinguish-item")
	if Last100RunState.has_extinguisher_item() 			or Last100RunState.burning_room_ids().size() != burning - 1:
		_fail("The Incident choice must consume the crafted item and extinguish a fire.")
		return
	incident.queue_free()
	await process_frame
	var pending: Dictionary = run_state.pending_fire_or_wear_incident(false)
	if pending.get("eventId") != "event.room-fire" or Last100RunState.has_extinguisher_item():
		_fail("Opening another fire in the mobile run must not refill the kit.")
		return
	var before := Last100RunState.burning_room_ids().size()
	if run_state.apply_event_tags(["fire-extinguished", "extinguisher-spend"], "event.room-fire") 			or Last100RunState.burning_room_ids().size() != before:
		_fail("A missing extinguisher must reject the action before clearing a fire.")
		return
	print("PASS: Workshop gate, ruin loot, exact spend, duplicate press, reload and extinguisher use.")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
