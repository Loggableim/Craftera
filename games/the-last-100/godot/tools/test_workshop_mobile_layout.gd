extends SceneTree

const INVENTORY := preload("res://scenes/loot_inventory.tscn")

func _initialize():
	call_deferred("_run")

func fail(message: String):
	push_error(message)
	quit(1)

func _run():
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Need isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.set_built_room_ids(["room.workshop"])
	Last100RunState.set_materials({"metal":1, "construction-material":1})
	Last100RunState.item_instances = []
	for index in range(12):
		Last100RunState.item_instances.append({"itemId":"item.test.%d" % index, "name":"Sample equipment %d" % index,"category":"tools","conditionId":"good","instanceId":"test-%d" % index})
	var view = INVENTORY.instantiate()
	root.add_child(view)
	view._enable_offline_workshop()
	await create_timer(0.6).timeout
	for physical in [Vector2i(800,360), Vector2i(960,540), Vector2i(1080,490)]:
		root.size = physical
		for i in range(4):
			await process_frame
		view._on_viewport_resized()
		for i in range(4):
			await process_frame
		var area := root.get_visible_rect()
		var ratio := float(physical.y) / area.size.y
		var scroll: ScrollContainer = view._mobile_scroll
		var close: Button = view.close_button
		var equipment := view.find_child("WorkshopEquipment", true, false) as Control
		var recipe := view.find_child("WorkshopRecipe", true, false) as Control
		if equipment == null or recipe == null or equipment.get_global_rect().end.x > recipe.get_global_rect().position.x:
			fail("Inventory and crafting must occupy separate columns at %s." % physical)
			return
		if not scroll.get_global_rect().encloses(view.craft_button.get_global_rect()):
			fail("The starting recipe must keep the craft action visible at %s." % physical)
			return
		if not area.encloses(close.get_global_rect()) or close.size.y * ratio < 47.9 or view.craft_button.size.y * ratio < 47.9:
			fail("Craft and fixed return touch sizes must fit at %s" % physical)
			return
		if not scroll.get_v_scroll_bar().max_value > scroll.get_v_scroll_bar().page:
			fail("Full workshop content must be vertically scrollable")
			return
		for button in view._chip_buttons:
			if button.size.y * ratio < 47.9 or button.size.x * ratio < 47.9:
				fail("Category buttons need 48 physical pixels")
				return
		# Send a genuine touch press/drag/release on the visible scroll body.
		scroll.scroll_vertical = 0
		await process_frame
		var rect := scroll.get_global_rect()
		var start: Vector2 = view.craft_button.get_global_rect().get_center()
		var finish := Vector2(start.x, maxf(rect.position.y + 10, start.y - 150))
		var down := InputEventScreenTouch.new()
		down.index = 0
		down.position = start
		down.pressed = true
		down.position *= ratio
		root.push_input(down, false)
		await process_frame
		for part in range(1, 7):
			var drag := InputEventScreenDrag.new()
			drag.index = 0
			drag.position = start.lerp(finish, float(part) / 6.0)
			drag.relative = (finish - start) / 6.0
			drag.position *= ratio
			drag.relative *= ratio
			root.push_input(drag, false)
			await process_frame
		var up := InputEventScreenTouch.new()
		up.index = 0
		up.position = finish
		up.pressed = false
		up.position *= ratio
		root.push_input(up, false)
		await process_frame
		if Last100RunState.has_extinguisher_item():
			fail("Dragging over the craft button must not trigger crafting")
			return
		if scroll.scroll_vertical <= 0:
			fail("Touch drag must scroll the workshop at %s (got %d)" % [physical, scroll.scroll_vertical])
			return
		print("PASS viewport=",physical," logical=",area.size," touch height=",close.size.y * ratio," touch-scroll=",scroll.scroll_vertical)
	# A subsequent ordinary touch on Craft must still activate exactly once.
	view._mobile_scroll.scroll_vertical = 0
	await process_frame
	var point: Vector2 = view.craft_button.get_global_rect().get_center() * (float(root.size.y) / root.get_visible_rect().size.y)
	var press := InputEventScreenTouch.new()
	press.index = 0
	press.position = point
	press.pressed = true
	root.push_input(press, false)
	await process_frame
	var release := InputEventScreenTouch.new()
	release.index = 0
	release.position = point
	release.pressed = false
	root.push_input(release, false)
	await process_frame
	if not Last100RunState.has_extinguisher_item():
		fail("A normal touch after scrolling must still craft")
		return
	print("PASS touch drag does not craft; subsequent tap crafts")
	# The category strip also supports a real horizontal swipe when it overflows.
	root.size = Vector2i(800, 360)
	for frame in range(3):
		await process_frame
	view._on_viewport_resized()
	view._mobile_scroll.scroll_vertical = 0
	await process_frame
	var filters: ScrollContainer = view.filter_row.get_parent()
	if filters.get_h_scroll_bar().max_value > filters.get_h_scroll_bar().page:
		var factor := float(root.size.y) / root.get_visible_rect().size.y
		var zone := filters.get_global_rect()
		var origin := zone.position + Vector2(zone.size.x * 0.8, zone.size.y * 0.5)
		var end := origin - Vector2(260, 0)
		var before_filter: String = view._filter_category
		var down := InputEventScreenTouch.new()
		down.index = 1
		down.position = origin * factor
		down.pressed = true
		root.push_input(down, false)
		await process_frame
		for step in range(1, 7):
			var drag := InputEventScreenDrag.new()
			drag.index = 1
			drag.position = origin.lerp(end, float(step) / 6) * factor
			drag.relative = (end - origin) / 6 * factor
			root.push_input(drag, false)
			await process_frame
		var up := InputEventScreenTouch.new()
		up.index = 1
		up.position = end * factor
		up.pressed = false
		root.push_input(up, false)
		await process_frame
		if filters.scroll_horizontal <= 0 or view._filter_category != before_filter:
			fail("Horizontal filter swipe must scroll without selecting a category")
			return
		print("PASS touch filter strip scroll=", filters.scroll_horizontal)
	view.queue_free()
	await process_frame
	quit(0)

