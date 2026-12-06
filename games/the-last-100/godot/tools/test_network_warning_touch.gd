extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func tap(point: Vector2) -> void:
	var down := InputEventScreenTouch.new()
	down.index = 0
	down.position = point
	down.pressed = true
	root.push_input(down, false)
	await process_frame
	var up := InputEventScreenTouch.new()
	up.index = 0
	up.position = point
	root.push_input(up, false)
	await process_frame
	await process_frame

func fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		fail("Use isolated profile")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.air = 0
	Last100RunState.survival_chips.food = 0
	Last100RunState.survival_chips.water = 0
	Last100RunState.survival_chips.power = 0
	var report := Last100RunState.advance_android_day(1)
	if not report.ok or report.shortages.air <= 0:
		fail("Day warning fixture must produce a real shortage")
		return
	Input.emulate_mouse_from_touch = true
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	var overlay: Variant = scene.get_node("NetworkOverlay")
	launch._offline_workshop = true
	overlay._mobile_controls = true
	root.add_child(scene)
	for i in range(10):
		await process_frame
	var hud: Variant = scene.get_node("HUD")
	for viewport in [Vector2i(800, 360), Vector2i(960, 540)]:
		root.size = viewport
		for i in range(5):
			await process_frame
		launch._desktop_device_snapshot = {}
		launch._layout_column()
		overlay._layout_toggles(true)
		# Explicit warning fixture derived from the real shortage report: the current
		# local HUD projection otherwise selects only its day summary.
		var warning := {"text": "Day 1: air shortage %d" % int(report.shortages.air), "severity": "caution"}
		hud.apply_snapshot(Last100RunState.merge_into_hud({"alerts": [warning]}))
		for i in range(4):
			await process_frame
		var alert: Control = hud.find_child("AlertStrip", true, false)
		if alert == null or not alert.is_visible_in_tree():
			fail("Projected daily warning strip must be visible")
			return
		var alert_text := (alert.get_node("Row/Message") as Label).text
		print("CHECK alert text=", alert_text)
		if not alert_text.contains("air shortage"):
			fail("Expected the explicit day-shortage alert fixture to be selected")
			return
		var scale := Vector2(root.size) / root.get_visible_rect().size
		await tap(launch._more_button.get_global_rect().get_center() * scale)
		if not launch._more_actions_open:
			fail("More touch failed at %s" % viewport)
			return
		await tap(launch._systems_button.get_global_rect().get_center() * scale)
		var toggles: Control = overlay.get_node("OverlayToggles/Toggles")
		if not toggles.visible:
			fail("Network lines touch failed at %s" % viewport)
			return
		for item in [["PowerToggle", "power"], ["WaterToggle", "water"], ["AirToggle", "air"]]:
			var button: CheckButton = toggles.get_node(item[0])
			print("CHECK viewport=", viewport, " alert=", alert.get_global_rect(), " button=", item[0], " rect=", button.get_global_rect(), " physical center=", button.get_global_rect().get_center() * scale)
			if minf(button.size.x * scale.x, button.size.y * scale.y) < 49.0:
				fail("Network %s touch target is below 49 physical pixels at %s" % [item[1], viewport])
				return
			await tap(button.get_global_rect().get_center() * scale)
			if not button.button_pressed or not overlay.is_network_visible(item[1]):
				fail("Network %s touch ON failed at %s" % [item[1], viewport])
				return
			await tap(button.get_global_rect().get_center() * scale)
			if button.button_pressed or overlay.is_network_visible(item[1]):
				fail("Network %s touch OFF failed at %s" % [item[1], viewport])
				return
		await tap(launch._systems_button.get_global_rect().get_center() * scale)
		if toggles.visible:
			fail("Network lines touch CLOSE failed at %s" % viewport)
			return
		await tap(launch._systems_button.get_global_rect().get_center() * scale)
		if not toggles.visible:
			fail("Network lines touch REOPEN failed at %s" % viewport)
			return
		await tap(launch._systems_button.get_global_rect().get_center() * scale)
		await tap(launch._more_button.get_global_rect().get_center() * scale)
	var switches: Control = overlay.get_node("OverlayToggles/Toggles")
	var power: CheckButton = switches.get_node("PowerToggle")
	var diagram := {"edges": [{"from": "room.generator", "to": "room.ventilation", "network": "power", "broken": true}]}
	overlay.apply_network_overlay(diagram)
	if power.disabled or overlay.get_node("PowerGhost").mesh == null:
		fail("Existing file report should expose its diagram")
		return
	overlay.apply_network_overlay({"edges": [], "available": false})
	for button in switches.get_children():
		if button is CheckButton and (not button.disabled or not button.tooltip_text.contains("unavailable")):
			fail("Live snapshots without routing must disable network switches")
			return
	if overlay.get_node("PowerGhost").mesh != null:
		fail("A live overlay without routing must clear the earlier diagram")
		return
	overlay.apply_network_overlay(diagram)
	if power.disabled or overlay.get_node("PowerGhost").mesh == null:
		fail("Returning to a file report should restore the network switches and diagram")
		return
	print("PASS real touch of all network switches and panel open/close at both sizes with day warning")
	quit(0)
