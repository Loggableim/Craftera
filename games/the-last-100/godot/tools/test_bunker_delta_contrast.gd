extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func gather(node: Node, out: Array[Control]) -> void:
	if node is Control:
		var control := node as Control
		if control.is_visible_in_tree() and (control is Button or control is Label or control.name == &"MobileActionRail"):
			out.append(control)
	for child in node.get_children():
		gather(child, out)

func clipped(control: Control) -> Rect2:
	var rect := control.get_global_rect()
	var parent := control.get_parent()
	while parent:
		if parent is Control and (parent as Control).clip_contents:
			rect = rect.intersection((parent as Control).get_global_rect())
		parent = parent.get_parent()
	return rect

func _run() -> void:
	root.size = Vector2i(800, 360)
	var host := Control.new()
	host.size = Vector2(1600, 720)
	root.add_child(host)
	Last100PresentationJuice.spawn_chip_delta_floats(host, {"food": -2, "air": 4}, false)
	var desktop_label := host.get_child(0) as Label
	if desktop_label == null or desktop_label.text != "food -2, air +4":
		push_error("Desktop delta text must remain unchanged")
		quit(1)
		return
	desktop_label.queue_free()
	await process_frame
	Last100PresentationJuice.spawn_chip_delta_floats(host, {"food":2,"water":2,"air":4,"power":-9}, true)
	var label: Label
	for child in host.get_children():
		if child is Label:
			label = child
	if label == null or label.text != "Change: food +2, water +2, air +4, power -9":
		push_error("Mixed daily deltas must retain their individual signed values")
		quit(1)
		return
	var panel := label.get_theme_stylebox("normal") as StyleBoxFlat
	if panel == null or panel.bg_color.a < 0.9 or panel.bg_color.get_luminance() > 0.05 or label.get_theme_color("font_color").get_luminance() < 0.5 or label.mouse_filter != Control.MOUSE_FILTER_IGNORE:
		push_error("Daily delta must be light on a dark, non-intercepting background")
		quit(1)
		return
	if label.position.x != 16.0 or label.position.y < 450 or label.position.y > 510:
		push_error("Daily delta must avoid the centered action rows")
		quit(1)
		return
	var font: Font = label.get_theme_font("font")
	var fontsize := label.get_theme_font_size("font_size")
	var width := font.get_string_size(label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fontsize).x
	var bounds := root.get_visible_rect()
	if width > label.size.x or not bounds.encloses(label.get_global_rect()):
		push_error("Mixed Change toast must fit its label and viewport: width=%s rect=%s viewport=%s" % [width, label.get_global_rect(), bounds])
		quit(1)
		return
	label.queue_free()
	await process_frame
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.food = 2
	Last100RunState.survival_chips.water = 10
	Last100RunState.survival_chips.air = 0
	Last100RunState.survival_chips.power = 10
	if not Last100RunState.set_ventilation_operator("p0"):
		push_error("Could not assign a real ventilation shift")
		quit(1)
		return
	var result := Last100RunState.advance_android_day(1)
	if not result.ok or result.shortages.food != 2 or Last100RunState.survival_chips.food != 0 or int(result.deltas.get("food", 0)) != -2 or int(result.deltas.get("air", 0)) != 4:
		push_error("Actual day must report food 2→0, shortage 2 and net air +4")
		quit(1)
		return
	Last100PresentationJuice.spawn_chip_delta_floats(host, result.deltas, true)
	label = null
	for child in host.get_children():
		if child is Label:
			label = child
	if label == null or not label.text.begins_with("Change:") or not label.text.contains("food -2") or not label.text.contains("air +4"):
		push_error("Toast must show actual net deltas with Change prefix")
		quit(1)
		return
	font = label.get_theme_font("font")
	fontsize = label.get_theme_font_size("font_size")
	width = font.get_string_size(label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, fontsize).x
	if width > label.size.x or not bounds.encloses(label.get_global_rect()):
		push_error("Actual Change toast must fit at 800×360: width=%s rect=%s viewport=%s" % [width, label.get_global_rect(), bounds])
		quit(1)
		return
	print("CHECK day deltas=", result.deltas, " shortage=", result.shortages, " text=", label.text, " font-width=", width, " rect=", label.get_global_rect())
	Last100RunState.reset()
	Last100RunState.set_crew_roster([{"id":"p0","displayName":"Ash"},{"id":"p1","displayName":"Mira"},{"id":"p2","displayName":"Jun"},{"id":"p3","displayName":"Kai"}], false)
	Last100RunState.survival_chips_seeded = true
	Last100RunState.survival_chips.food = 2
	Last100RunState.survival_chips.water = 1
	Last100RunState.survival_chips.air = 3
	Last100RunState.survival_chips.power = 1
	var mixed := Last100RunState.advance_android_day(1)
	if not mixed.ok or int(mixed.shortages.food) != 2 or int(mixed.shortages.water) != 3 or int(mixed.shortages.air) != 1 or int(mixed.deltas.food) != -2 or int(mixed.deltas.water) != -1 or int(mixed.deltas.air) != -3:
		push_error("Mixed actual deltas must reflect stocks spent, not shortage magnitudes")
		quit(1)
		return
	print("CHECK multi shortage=", mixed.shortages, " actual=", mixed.deltas)
	Last100RunState.consume_last_chip_deltas()
	host.queue_free()
	await process_frame
	var scene: Node3D = load("res://scenes/bunker_cutaway.tscn").instantiate()
	var launch: Variant = scene.get_node("ScavengeDemo")
	launch._offline_workshop = true
	scene.get_node("NetworkOverlay")._mobile_controls = true
	root.add_child(scene)
	# Recreate Android's actual paged strip, not only its labels and buttons.
	var crew_rows: Array = []
	for i in range(5):
		crew_rows.append({"id":"crew-%d" % i, "displayName":"Crew%d" % i, "roleTag":"scavenge", "archetype":"generalist"})
	Last100BunkerInhabitants._render_crew(scene, crew_rows, {}, true)
	# Apply the final Android camera framing in this desktop headless run.
	var rig := scene.get_node("CameraRig") as Node3D
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	(rig.get_node("Camera3D") as Camera3D).size = 19.5
	rig.set_process(false)
	var issues := 0
	for viewport in [Vector2i(2392, 1080), Vector2i(960, 540), Vector2i(1080, 490), Vector2i(800, 360)]:
		root.size = viewport
		for i in range(5):
			await process_frame
		for network_open in [false, true]:
			scene.get_node("NetworkOverlay").set_systems_panel_visible(network_open)
			for more in [false, true]:
				launch._more_actions_open = more
				launch._layout_column()
				scene.get_node("NetworkOverlay")._layout_toggles(true)
				for i in range(3):
					await process_frame
				Last100BunkerInhabitants._render_crew(scene, crew_rows, {}, true)
				for i in range(2):
					await process_frame
				var panel_check := scene.get_node_or_null("InhabitantStrip/InhabitantPanel") as Control
				if panel_check == null or not panel_check.is_visible_in_tree():
					push_error("Real mobile crew panel must be visible")
					quit(1)
					return
				print("CHECK crew panel=", panel_check.get_global_rect())
				var hud: Node = scene.get_node("HUD")
				var canvas: Control = hud.get_node("Root")
				Last100PresentationJuice.spawn_chip_delta_floats(hud, {"food":-9999,"water":9999,"air":-9999,"power":9999}, true)
				var toast: Label
				for child in canvas.get_children():
					if child is Label and child.text.begins_with("Change:"):
						toast = child
				if toast == null:
					push_error("Missing long-number toast")
					quit(1)
					return
				var text_width := 0.0
				for line in toast.text.split("\n"):
					text_width = maxf(text_width, toast.get_theme_font("font").get_string_size(line, HORIZONTAL_ALIGNMENT_LEFT, -1, toast.get_theme_font_size("font_size")).x)
				for stage in range(3):
					if stage == 1:
						await create_timer(0.35).timeout
					elif stage == 2:
						await create_timer(0.45).timeout
					var controls: Array[Control] = []
					gather(hud, controls)
					gather(launch, controls)
					gather(scene.get_node("NetworkOverlay"), controls)
					var strip := scene.get_node_or_null(Last100BunkerInhabitants.STRIP_NAME)
					if strip:
						gather(strip, controls)
						var crew_panel := strip.get_node_or_null("InhabitantPanel") as Control
						if crew_panel and crew_panel.is_visible_in_tree():
							controls.append(crew_panel)
					var hits: Array[String] = []
					for c in controls:
						if c != toast and clipped(c).intersects(toast.get_global_rect()):
							hits.append("%s text=%s" % [c.get_path(), c.text if c is Label else "button"])
					print("CHECK viewport=", viewport, " network=", network_open, " more=", more, " stage=", stage, " toast=", toast.get_global_rect(), " width=", text_width, " hits=", hits)
					if not root.get_visible_rect().encloses(toast.get_global_rect()) or text_width > toast.size.x or toast.size.y < toast.get_combined_minimum_size().y or not hits.is_empty():
						issues += 1
						print("CHECK COLLISION viewport=", viewport, " more=", more, " stage=", stage)
				toast.queue_free()
				await process_frame
				Last100PresentationJuice.spawn_chip_delta_floats(hud, {"food":-5,"water":3,"air":3,"power":-7}, true)
				var actual: Label
				for child in canvas.get_children():
					if child is Label and child.text.begins_with("Change:"):
						actual = child
				var actual_hits: Array[Control] = []
				gather(hud, actual_hits)
				gather(launch, actual_hits)
				gather(scene.get_node("NetworkOverlay"), actual_hits)
				actual_hits.append(panel_check)
				if actual == null or not root.get_visible_rect().encloses(actual.get_global_rect()):
					issues += 1
				else:
					for c in actual_hits:
						if c != actual and clipped(c).intersects(actual.get_global_rect()):
							issues += 1
							print("CHECK actual collision ", viewport, " ", c.get_path())
					print("CHECK actual viewport=", viewport, " more=", more, " toast=", actual.get_global_rect())
					actual.queue_free()
				await process_frame
	if issues > 0:
		push_error("Long number toast had %d geometry collisions" % issues)
		quit(1)
		return
	print("PASS actual multiresource shortage and real bunker long-number toast geometry")
	quit(0)
