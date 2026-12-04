extends SceneTree

const DIALOG := preload("res://scenes/desktop_supplies.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	var source := Last100HostSidecarClient.new()
	source.fetch_snapshot_on_ready = false
	root.add_child(source)
	source.connected = true
	var work := ConfirmationDialog.new()
	var work_fields := VBoxContainer.new()
	work_fields.name = "Fields"
	work.add_child(work_fields)
	root.add_child(work)
	var dialog = DIALOG.instantiate()
	root.add_child(dialog)
	dialog.bind_client(source, work)
	dialog._client.connected = true
	var upgrade := {"level": 2, "slots": 3, "cost": {"metal":8, "construction-material":4}, "affordable":true}
	var snapshot := {"supplies":{"enabled":true,"upkeep":14,"stations":[
		{"roomId":"room.water-treatment","resource":"water","output":12,"power":2,"built":true,"staffed":true,"level":1,"slots":1,"workers":1,"nextUpgrade":upgrade.duplicate(true)},
		{"roomId":"room.hydroponics","resource":"food","output":12,"power":2,"built":true,"staffed":true,"level":1,"slots":1,"workers":1,"nextUpgrade":upgrade.duplicate(true)}],
		"powerDispatch":{"ready":false,"reason":"reserve-sufficient","powerDemand":4,"powerReserve":72,"potentialPower":42,"fuelCost":1,"wear":1}},
		"materials":{"food":20,"water":20,"power":72,"metal":20,"construction-material":20}}
	var scroll: ScrollContainer = dialog.get_node("Fields/Scroll")
	var toggle: Button = dialog.get_node("Fields/Toggle")
	var water: Button = dialog.get_node("Fields/Scroll/Body/WaterUpgrade")
	var food: Button = dialog.get_node("Fields/Scroll/Body/FoodUpgrade")
	dialog._on_snapshot(snapshot)
	for viewport_size in [Vector2i(800, 450), Vector2i(960, 540), Vector2i(1100, 600), Vector2i(1600, 900)]:
		root.size = viewport_size
		await process_frame
		dialog._popup_fitted()
		for frame in range(5):
			await process_frame
		var screen_size := root.get_visible_rect().size
		var dialog_rect := Rect2(Vector2(dialog.position), Vector2(dialog.size))
		if not Rect2(Vector2.ZERO, screen_size).encloses(dialog_rect):
			_fail("Dialog outside visible viewport %s: %s vs %s" % [viewport_size, dialog_rect, screen_size])
			return
		var close: Button = dialog.get_ok_button()
		if not toggle.visible or not close.visible or not Rect2(Vector2.ZERO, Vector2(dialog.size)).encloses(toggle.get_global_rect()) or not Rect2(Vector2.ZERO, Vector2(dialog.size)).encloses(close.get_global_rect()):
			_fail("Toggle or close outside dialog at %s: toggle %s close %s dialog %s" % [viewport_size, toggle.get_global_rect(), close.get_global_rect(), dialog.size])
			return
		if not water.text.contains("8 metal") or not food.text.contains("4 building material"):
			_fail("Upgrade prices missing")
			return
		var scale := float(viewport_size.y) / screen_size.y
		if water.get_theme_font_size("font_size") * scale < 13.0 or food.get_theme_font_size("font_size") * scale < 13.0 or water.size.y * scale < 48.0 or food.size.y * scale < 48.0:
			_fail("Cost controls too small at %s: font %.1f px, water %.1f px, food %.1f px" % [viewport_size, water.get_theme_font_size("font_size") * scale, water.size.y * scale, food.size.y * scale])
			return
		food.grab_focus()
		for frame in range(5):
			await process_frame
		if not food.has_focus():
			_fail("Keyboard focus cannot reach food upgrade")
			return
		if not scroll.get_global_rect().encloses(food.get_global_rect()):
			_fail("Focused food upgrade remains clipped by scroll at %s: %s vs %s" % [viewport_size, scroll.get_global_rect(), food.get_global_rect()])
			return
		var unavailable: Dictionary = snapshot.duplicate(true)
		unavailable.supplies.stations[1].nextUpgrade.affordable = false
		dialog._on_snapshot(unavailable)
		await process_frame
		if not food.disabled or not food.text.contains("4 building material") or food.get_theme_color("font_disabled_color").get_luminance() < 0.5:
			_fail("Unavailable upgrade must retain a legible cost and remain disabled")
			return
		scroll.ensure_control_visible(food)
		await process_frame
		if not scroll.get_global_rect().encloses(food.get_global_rect()):
			_fail("Disabled upgrade cost cannot be scrolled into view")
			return
		toggle.grab_focus()
		await process_frame
		if not toggle.has_focus():
			_fail("Keyboard focus cannot reach the pinned shift action")
			return
		close.grab_focus()
		await process_frame
		if not close.has_focus():
			_fail("Keyboard focus cannot reach close")
			return
		dialog._on_snapshot(snapshot)
		print("PASS viewport=", viewport_size, " logical=", screen_size, " dialog=", dialog_rect, " toggle=", toggle.get_global_rect(), " close=", close.get_global_rect(), " scroll=", scroll.scroll_vertical)
		dialog.hide()
	dialog.queue_free()
	work.queue_free()
	source.queue_free()
	await process_frame
	quit(0)

