extends SceneTree

const LAUNCH := preload("res://scripts/scavenge_demo_launch.gd")
const OVERLAY := preload("res://scenes/network_overlay.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var overlay := OVERLAY.instantiate()
	overlay._mobile_controls = true
	root.add_child(overlay)
	var toggles: Control = overlay.get_node("OverlayToggles/Toggles")
	var launch := LAUNCH.new()
	launch._offline_workshop = true
	var names := ["ScavengeButton", "PipePatchButton", "PowerBalanceButton", "RuinCrawlButton", "CacheCrackButton", "IncidentButton", "LootButton", "ExpandButton"]
	for n in names:
		var button := Button.new()
		button.name = n
		launch.add_child(button)
	root.add_child(launch)
	if launch.goal_label.get_theme_constant("outline_size") < 3 or launch.goal_label.get_theme_color("font_outline_color").a < 0.9:
		_fail("Goal text needs an opaque dark outline for contrast over the scene.")
		return
	if launch._buttons()[0] != launch.incident_button or launch._buttons()[1] != launch.ruin_button:
		_fail("Incident and Ruin Crawl must lead the action list.")
		return
	if not launch.loot_button.text.contains("Workshop"):
		_fail("Inventory must identify the Workshop entry.")
		return
	if not launch._guidance_text(true, false, false, false, false).contains("Incident") or not launch._guidance_text(false, false, false, false, false).contains("Ruin Crawl"):
		_fail("Guidance must prioritize fire and explain gathering.")
		return
	Last100RunState.set_materials({})
	if not launch._guidance_text(true, false, false, false, false).contains("Scavenge"):
		_fail("Fire guidance must identify a real source of spare parts when no extinguisher or foam is available.")
		return
	if not launch._guidance_text(false, false, true, false, true).contains("Workshop"):
		_fail("Guidance must lead from materials to Workshop crafting.")
		return
	launch._layout_mobile_actions(152.0, 414.0)
	if launch._more_button == null or launch._more_button.size.y < 48.0:
		_fail("More actions must have a 48px touch target.")
		return
	for button in [launch.incident_button, launch.ruin_button, launch.expand_button, launch.loot_button]:
		if not button.visible or button.size.y < 48.0:
			_fail("Core actions must stay visible and touch-sized.")
			return
	for button in [launch.scavenge_button, launch.pipe_button, launch.power_button, launch.cache_button]:
		if button.visible:
			_fail("Secondary actions must start collapsed.")
			return
	if launch._sleep_button == null or launch._sleep_button.visible:
		_fail("Sleep bay must start hidden behind More actions.")
		return
	launch._more_button.pressed.emit()
	await process_frame
	await process_frame
	var emitted := {"count": 0}
	launch.dormitory_requested.connect(func(): emitted.count += 1)
	if not launch._sleep_button.visible or launch._sleep_button.size.y < 48:
		_fail("Sleep bay must be a visible touch target when expanded.")
		return
	launch._sleep_button.pressed.emit()
	if emitted.count != 1:
		_fail("Sleep bay must emit one dormitory request.")
		return
	var water_requested := {"count": 0}
	launch.water_treatment_requested.connect(func(): water_requested.count += 1)
	launch._water_treatment_button.pressed.emit()
	if water_requested.count != 1 or not launch._water_treatment_button.is_visible_in_tree():
		_fail("Water treatment must be an accessible action when the menu is expanded.")
		return
	for button in launch._buttons():
		if not button.visible or button.disabled or button.size.y < 48.0:
			_fail("Opening more actions must expose all eight usable actions.")
			return
	launch._more_button.pressed.emit()
	if launch.scavenge_button.visible or launch._sleep_button.visible or launch._water_treatment_button.visible or not launch.incident_button.visible:
		_fail("Closing more actions must restore the core actions.")
		return
	if launch._systems_button == null or not launch._systems_button.visible or toggles.visible:
		_fail("Mobile systems controls must start behind an accessible button.")
		return
	if launch._systems_button.text != "Network lines":
		_fail("The network button must name the lines it opens.")
		return
	launch._systems_button.pressed.emit()
	if not toggles.visible or launch._systems_button.text != "Close networks":
		_fail("Systems must expose the three network controls.")
		return
	var power := toggles.get_node("PowerToggle") as CheckButton
	power.button_pressed = true
	power.grab_focus()
	launch._systems_button.pressed.emit()
	if toggles.visible or not power.button_pressed or not overlay.is_network_visible("power") or root.gui_get_focus_owner() != launch._systems_button:
		_fail("Closing systems must restore focus without changing the network.")
		return
	launch._systems_button.pressed.emit()
	if not toggles.visible or not overlay.is_network_visible("power"):
		_fail("Reopening systems must preserve active overlays.")
		return
	launch._more_actions_open = true
	for viewport_size in [Vector2(800, 360), Vector2(960, 540), Vector2(1080, 490), Vector2(1100, 600), Vector2(1600, 720)]:
		root.size = Vector2i(viewport_size)
		await process_frame
		launch._layout_column()
		overlay._layout_toggles(true)
		await process_frame
		print("viewport ", viewport_size, " logical ", root.get_visible_rect().size, " actions ", launch.scavenge_button.get_global_rect(), " / ", launch.power_button.get_global_rect(), " toggles ", toggles.get_global_rect())
		var rail := launch.get_node_or_null("MobileActionRail") as Control
		var bounds := root.get_visible_rect()
		if rail == null or not rail.visible or not bounds.encloses(rail.get_global_rect()) or rail.position.x < bounds.size.x * 0.65:
			_fail("The Android action panel must stay at the right edge at %s." % viewport_size)
			return
		for docked_button in [launch.incident_button, launch.ruin_button, launch.expand_button, launch.loot_button, launch._more_button, launch._systems_button]:
			if not rail.get_global_rect().encloses(docked_button.get_global_rect()):
				_fail("%s must be fully inside the dock." % docked_button.name)
				return
		if not rail.get_global_rect().encloses(launch._extra_scroll.get_global_rect()):
			_fail("More actions must scroll inside the dock.")
			return
		for action in launch._buttons() + [launch._more_button, launch._systems_button, launch._sleep_button, launch._ventilation_button, launch._water_treatment_button]:
			for toggle in toggles.get_children():
				if action.get_global_rect().intersects(toggle.get_global_rect()):
					_fail("%s %s overlaps %s %s at %s" % [action.name, action.get_global_rect(), toggle.name, toggle.get_global_rect(), viewport_size])
					return
		if launch.goal_label.get_rect().intersects(toggles.get_rect()):
			_fail("Goals must not overlap network controls at %s." % viewport_size)
			return
		for button in launch._buttons():
			var extent := root.get_visible_rect().size
			var scale := minf(viewport_size.x / extent.x, viewport_size.y / extent.y)
			if minf(button.size.x, button.size.y) * scale < 48:
				_fail("Action buttons must remain usable at %s." % viewport_size)
				return
	# The extra list occupies the two-column dock (at most four rows visible) and core actions stay fixed.
	root.size = Vector2i(1080, 490)
	await process_frame
	launch._layout_column()
	await process_frame
	await process_frame
	var extra: ScrollContainer = launch._extra_scroll
	if extra == null or not extra.visible or not extra.follow_focus or extra.size.x > 365 or extra.size.y > 4 * launch.scavenge_button.size.y + 21:
		_fail("Extras must use one compact, focusable two-column scroll area.")
		return
	if launch._goal_backdrop == null or launch._goal_backdrop.mouse_filter != Control.MOUSE_FILTER_IGNORE or launch._goal_backdrop.color.a < 0.85 or not launch._goal_backdrop.visible:
		_fail("Guidance needs a dark non-intercepting backing.")
		return
	# Swipe over the first action: it must scroll rather than activate the button.
	var pressed := {"count":0}
	launch.scavenge_button.pressed.disconnect(launch._on_scavenge_pressed)
	launch.scavenge_button.pressed.connect(func(): pressed.count += 1)
	extra.scroll_vertical = 0
	for frame in range(10):
		await process_frame
	var factor := float(root.size.y) / root.get_visible_rect().size.y
	var start := launch.scavenge_button.get_global_rect().get_center()
	var finish := start - Vector2(0, minf(90, extra.size.y * 0.45))
	var down := InputEventScreenTouch.new()
	down.index = 0
	down.position = start * factor
	down.pressed = true
	root.push_input(down, false)
	await process_frame
	for part in range(1, 7):
		var drag := InputEventScreenDrag.new()
		drag.index = 0
		drag.position = start.lerp(finish, float(part) / 6.0) * factor
		drag.relative = (finish - start) / 6.0 * factor
		root.push_input(drag, false)
		await process_frame
	var up := InputEventScreenTouch.new()
	up.index = 0
	up.position = finish * factor
	up.pressed = false
	root.push_input(up, false)
	await process_frame
	if extra.scroll_vertical <= 0 or pressed.count != 0:
		_fail("Touch drag must scroll extras without activating a game: scroll=%s pressed=%s finger=%s start=%s rect=%s" % [extra.scroll_vertical, pressed.count, launch._extra_finger, start, extra.get_global_rect()])
		return
	for button in [launch.scavenge_button, launch.pipe_button, launch.power_button, launch.cache_button, launch._sleep_button, launch._ventilation_button, launch._water_treatment_button]:
		extra.ensure_control_visible(button)
		await process_frame
		await process_frame
		if not extra.get_global_rect().grow(1.0).encloses(button.get_global_rect()):
			_fail("Every extra action must be reachable by scrolling: %s scroll=%s btn=%s parent=%s" % [button.name, extra.scroll_vertical, button.get_global_rect(), extra.get_global_rect()])
			return
	var tap_point := launch._water_treatment_button.get_global_rect().get_center() * factor
	var press := InputEventScreenTouch.new()
	press.index = 1
	press.position = tap_point
	press.pressed = true
	root.push_input(press, false)
	await process_frame
	var release := InputEventScreenTouch.new()
	release.index = 1
	release.position = tap_point
	release.pressed = false
	root.push_input(release, false)
	await process_frame
	if water_requested.count != 2:
		_fail("A real tap after scrolling must activate the water room shortcut.")
		return
	launch.scavenge_button.pressed.connect(launch._on_scavenge_pressed)
	# Incident remains present and distinct when fire is active while systems is open.
	Last100RunState.tick_room_devices(4)
	launch.refresh_device_status()
	if Last100RunState.has_room_fire() and (not launch.incident_button.visible or not launch.incident_button.text.contains("FIRE") or launch.incident_button.get_global_rect().intersects(launch._systems_button.get_global_rect())):
		_fail("The active Incident action must remain visible and separate.")
		return
	# The systems action occupies the spare grid cell even when scrolling is needed.
	launch._more_actions_open = true
	launch._layout_mobile_actions(152.0, 300.0)
	await process_frame
	if launch._sleep_button.get_parent() != launch._action_grid or launch._sleep_button.custom_minimum_size.y < 48 or launch._systems_button.get_parent() != launch._action_grid or launch._systems_button.custom_minimum_size.y < 48 or launch._systems_button.get_global_rect().intersects(launch._more_button.get_global_rect()):
		_fail("Scroll fallback must keep Systems and More separate and touch-sized.")
		return
	launch._sleep_button.grab_focus()
	await process_frame
	await process_frame
	if not launch._action_scroll.follow_focus or launch._action_scroll.scroll_vertical <= 0:
		_fail("Keyboard focus must scroll the Sleep bay into view.")
		return
	launch._layout_column()
	await process_frame
	launch._sleep_button.grab_focus()
	launch._on_more_actions_pressed()
	if root.gui_get_focus_owner() != launch._more_button or launch._sleep_button.visible:
		_fail("Closing extra actions must return focus from hidden controls.")
		return
	# The real desktop overlay remains visible without the mobile navigation.
	var desktop_overlay := OVERLAY.instantiate()
	desktop_overlay._mobile_controls = false
	root.add_child(desktop_overlay)
	var desktop_toggles := desktop_overlay.get_node("OverlayToggles/Toggles") as Control
	if not desktop_toggles.visible:
		_fail("Desktop network switches must remain visible.")
		return
	(desktop_toggles.get_node("AirToggle") as CheckButton).button_pressed = true
	if not desktop_overlay.is_network_visible("air"):
		_fail("Desktop network switches must retain their function.")
		return
	desktop_overlay.queue_free()
	launch._offline_workshop = false
	root.size = Vector2i(1600, 900)
	await process_frame
	launch._layout_column()
	for button in launch._buttons():
		if not button.visible or button.disabled:
			_fail("Desktop actions must remain visible and enabled.")
			return
	if launch._more_button.visible or launch._sleep_button.visible:
		_fail("Desktop must not show the mobile toggle.")
		return
	print("PASS: Sleep bay signal, focus, systems, touch geometry, scroll and desktop")
	overlay.queue_free()
	launch.queue_free()
	quit(0)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)


