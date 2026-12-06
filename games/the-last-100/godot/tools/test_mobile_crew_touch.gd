extends SceneTree

var failures: Array[String] = []

func _initialize() -> void:
	call_deferred("_run")

func _check(condition: bool, message: String) -> void:
	if not condition:
		failures.append(message)
		push_error(message)

func _tap(control: Control) -> void:
	var ratio := float(root.size.y) / root.get_visible_rect().size.y
	var point := control.get_global_rect().get_center() * ratio
	for pressed in [true, false]:
		var touch := InputEventScreenTouch.new()
		touch.index = 3
		touch.position = point
		touch.pressed = pressed
		root.push_input(touch, false)
		await process_frame

func _capture(name: String, expected: Vector2i = Vector2i(800, 360)) -> void:
	var directory := OS.get_environment("LAST100_CREW_CAPTURE_DIR")
	if directory.is_empty() or DisplayServer.get_name() == "headless":
		return
	await RenderingServer.frame_post_draw
	_save_rendered_frame(directory, name, expected)


func _save_rendered_frame(directory: String, name: String, expected: Vector2i) -> void:
	var capture := root.get_texture().get_image()
	_check(capture.get_size() == expected, "OpenGL render must actually be %s, got %s" % [expected, capture.get_size()])
	var result := capture.save_png(directory.path_join(name))
	_check(result == OK, "Screenshot must save: " + name)


func _observe_water_motion(bunker: Node, person: Dictionary, viewport_size: Vector2i) -> void:
	var directory := OS.get_environment("LAST100_CREW_CAPTURE_DIR")
	var capture := not directory.is_empty() and DisplayServer.get_name() != "headless"
	var actor: Node3D
	for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
		if body.get_meta("person_id", "") == person.id:
			actor = body as Node3D
			break
	if actor == null:
		_check(false, "Missing water actor for motion review")
		return
	var frames := Last100BewohnerPortrait.walk_frames_for(person)
	if frames.is_empty() or actor.has_node("CrewRigPreview"):
		return
	var sprite := actor.get_node("Sprite") as Sprite3D
	var machine: Node = actor.get_meta("water_machine_beat", null)
	if not is_instance_valid(machine):
		_check(false, "The water actor must have its station cue")
		return
	var work := Last100BewohnerPortrait.texture_for(person, "work")
	var seen := {}
	var deadline := Time.get_ticks_msec() + 8500
	var expected := frames.size() + 1
	while seen.size() < expected and Time.get_ticks_msec() < deadline:
		if capture:
			await RenderingServer.frame_post_draw
		else:
			await process_frame
		if not is_instance_valid(actor) or not actor.is_inside_tree() or actor.get_meta("person_id", "") != person.id:
			break
		var phase := ""
		var frame := frames.find(sprite.texture)
		if frame >= 0 and machine._filter.material == machine._original:
			phase = "walk-%d" % (frame + 1)
		elif sprite.texture == work and machine._filter.material == machine._working:
			phase = "work"
		if phase.is_empty() or seen.has(phase):
			continue
		seen[phase] = Time.get_ticks_msec()
		if capture:
			_save_rendered_frame(directory, "crew-water-%s-800x360.png" % phase, viewport_size)
	_check(seen.size() == expected, "The same water actor must show every walk frame and the work pose with its machine cue: %s" % seen)
	print("WATER MOTION ", person.id, " ", seen)

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.content_scale_size = Vector2i(1280, 720)
	root.mode = Window.MODE_WINDOWED
	root.size = Vector2i(800, 360)
	if DisplayServer.get_name() != "headless":
		DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
		DisplayServer.window_set_size(Vector2i(800, 360))
		await create_timer(0.5).timeout
	Last100RunState.reset()
	var roster: Array = []
	for i in range(12):
		roster.append({"id": "crew-%02d" % i, "displayName": "Alexandria Verylongname Eight" if i == 8 else "Person%02d" % i, "roleTag": "scavenge", "archetype": "generalist"})
	Last100RunState.set_crew_roster(roster)
	Last100RunState.survival_chips["power"] = 100
	var bunker: Node = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(bunker)
	# Scene flow requests fullscreen during _ready; restore the test window.
	if DisplayServer.get_name() != "headless":
		root.mode = Window.MODE_WINDOWED
		DisplayServer.window_set_size(Vector2i(800, 360))
		await create_timer(0.5).timeout
	var actions = bunker.get_node("ScavengeDemo")
	actions._offline_workshop = true
	var network = bunker.get_node("NetworkOverlay")
	network._mobile_controls = true
	network.set_systems_panel_visible(false)
	network._layout_toggles(true)
	for frame in range(5):
		await process_frame
	actions._layout_column()
	# Headless lacks the Android feature flag; explicitly attach the actual mobile strip.
	var existing := bunker.get_node_or_null("InhabitantStrip")
	if existing:
		bunker.remove_child(existing)
		existing.queue_free()
	Last100BunkerInhabitants._render_crew(bunker, Last100RunState.get_crew_roster(), Last100BunkerInhabitants._mobile_supply_assignments(), true)
	Last100BunkerInhabitants._ensure_supply_watch(bunker)
	for frame in range(3):
		await process_frame
	var strip := bunker.get_node("InhabitantStrip") as CanvasLayer
	var next := strip.find_child("InhabitantNext", true, false) as Button
	var list := strip.find_child("InhabitantList", true, false) as Control
	for page in range(4):
		await _tap(next)
		_check(int(strip.get_meta("crew_page", -1)) == page + 1, "Viewport touch must advance crew page %d" % (page + 1))
	if not failures.is_empty():
		quit(1)
		return
	_check(str(list.get_child(0).get_meta("person_id", "")) == "crew-08", "Page must contain selected resident")
	await _capture("crew-page-800x360.png")
	var card := list.get_child(0) as Control
	var events: Array[String] = []
	card.gui_input.connect(func(event: InputEvent) -> void: events.append(event.get_class()))
	await _tap(card)
	_check(str(strip.get_meta("selected_person", "")) == "crew-08", "Touch must select correct resident")
	if not failures.is_empty():
		print("TOUCH_DIAG page=", strip.get_meta("crew_page"), " card=", card.get_global_rect(), " physical=", card.get_global_rect().get_center() * (float(root.size.y) / root.get_visible_rect().size.y), " visible=", card.is_visible_in_tree(), " gui_events=", events, " hovered=", root.gui_get_hovered_control())
		quit(1)
		return
	var detail := strip.find_child("InhabitantDetailText", true, false) as Control
	var current_post := strip.find_child("CrewDetailPost", true, false) as Label
	var back := strip.find_child("InhabitantDetailBack", true, false) as Button
	_check(detail != null and detail.is_visible_in_tree() and str(detail.get("text")).contains("Alexandria Verylongname Eight"), "Full long name must be visible in detail")
	_check(back != null and back.is_visible_in_tree(), "Detail must have an accessible back button")
	await _capture("crew-detail-800x360.png")
	_check(Last100RunState.set_ventilation_operator("crew-08"), "Air assignment must save")
	await create_timer(0.9).timeout
	_check(int(strip.get_meta("crew_page", -1)) == 4 and str(strip.get_meta("selected_person", "")) == "crew-08", "Assignment refresh must preserve page and selected identity")
	_check(current_post.is_visible_in_tree() and current_post.text == "Air", "Open detail must reflect saved Air job")
	Last100RunState.room_devices["devices"]["device.vent-heater"]["onFire"] = true
	await create_timer(0.9).timeout
	_check(int(strip.get_meta("crew_page", -1)) == 4 and str(strip.get_meta("selected_person", "")) == "crew-08", "Fire refresh must preserve page and selected identity")
	_check(current_post.is_visible_in_tree() and current_post.text.contains("paused"), "Open detail must show fire-paused role")
	await _tap(back)
	_check(not detail.is_visible_in_tree(), "Viewport touch must close crew detail")
	_check(str(list.get_child(0).get_meta("person_id", "")) == "crew-08", "Closing detail must restore the same page")
	var ventilation: CanvasLayer = bunker.call("_attach_ventilation_view")
	await _tap(list.get_child(0) as Control)
	var crew_detail := strip.get_node("InhabitantDetail")
	var routes := crew_detail.get("_routes") as VBoxContainer
	_check(routes.get_child_count() == 1, "The fixture must offer the connected air-assignment route")
	await _capture("crew-detail-air-800x360.png")
	if routes.get_child_count() > 0:
		await _tap(routes.get_child(0) as Control)
		var station_screen := ventilation.get("_screen") as Control
		_check(station_screen.is_visible_in_tree() and not detail.is_visible_in_tree(), "Crew route must open the real air station view")
		_check(str(ventilation.get("_snapshot").get("operatorId", "")) == "crew-08", "Opened station must still show the saved operator")
		ventilation.call("close")
	await process_frame
	await _tap(list.get_child(0) as Control)
	_check(str(strip.get_meta("selected_person", "")) == "crew-08", "Touch must reopen the same resident before roster reduction")
	Last100RunState.set_crew_roster(roster.slice(0, 4))
	await create_timer(0.9).timeout
	_check(int(strip.get_meta("crew_page", -1)) == 1, "Shrinking from 12 to 4 must clamp page")
	_check(str(strip.get_meta("selected_person", "")) == "" and not detail.is_visible_in_tree(), "Removing selected resident must close stale detail")
	_check(list.get_child_count() == 2 and str(list.get_child(0).get_meta("person_id", "")) == "crew-02", "Clamped page must show current residents")
	_check(strip.visible, "Crew strip must remain visible after roster reduction")
	# Simulate the documented mobile camera and inspect actual world projection.
	var rig := bunker.get_node("CameraRig") as Node3D
	rig.set_process(false)
	rig.rotation_degrees = Vector3(-4, 5, 0)
	rig.position.y = 7.5
	var camera := rig.get_node("Camera3D") as Camera3D
	camera.size = 19.5
	Last100RunState.room_devices["devices"]["device.vent-heater"]["onFire"] = false
	_check(Last100RunState.set_water_treatment_operator("crew-01"), "Water assignment must save")
	for viewport_size in [Vector2i(2392, 1080), Vector2i(800, 360)]:
		root.size = viewport_size
		Last100BunkerInhabitants._render_crew(bunker, Last100RunState.get_crew_roster(), Last100BunkerInhabitants._mobile_supply_assignments(), true)
		for frame in range(3): await process_frame
		var holder := bunker.get_node("BunkerShell/InhabitantBodies")
		var water_body: Node3D = null
		var locations := {}
		for body in holder.get_children():
			var key := str(body.position)
			_check(not locations.has(key), "Crew slots must remain distinct")
			locations[key] = true
			if str(body.get_meta("person_id", "")) == "crew-01": water_body = body
		_check(water_body != null, "Water worker body must exist")
		if water_body:
			var label := water_body.get_node("Name") as Label3D
			var label_screen := camera.unproject_position(label.global_position)
			var panel := strip.find_child("InhabitantPanel", true, false) as Control
			print("Water projection ", viewport_size, ": ", label_screen, " panel=", panel.get_global_rect())
			_check(str(water_body.get_meta("job_room").name) == "room.water-treatment" and label.text.contains("Water"), "Correct identity must remain at water post")
			_check(not panel.get_global_rect().has_point(label_screen), "Water worker label must not be hidden beneath crew panel")
			var start := water_body.position
			await create_timer(0.25).timeout
			_check(water_body.position.distance_to(start) > 0.001, "Water worker must retain walking animation")
	_check(Last100RunState.water_treatment_state().operatorId == "crew-01", "Presentation must not change saved water assignment")
	Last100RunState.set_built_room_ids(["room.hydroponics"])
	Last100BunkerBayState.apply_bay_progress(bunker, ["room.hydroponics"])
	_check(Last100RunState.set_ventilation_operator("crew-00"), "Air assignment must save")
	_check(Last100RunState.set_hydroponics_operator("crew-02"), "Food assignment must save")
	for viewport_size in [Vector2i(800, 360), Vector2i(2392, 1080), Vector2i(960, 540)]:
		root.size = viewport_size
		if DisplayServer.get_name() != "headless":
			await create_timer(0.5).timeout
		Last100BunkerInhabitants._render_crew(bunker, Last100RunState.get_crew_roster(), Last100BunkerInhabitants._mobile_supply_assignments(), true)
		for frame in range(3): await process_frame
		var panel_rect := (strip.find_child("InhabitantPanel", true, false) as Control).get_global_rect()
		print("PANEL ", viewport_size, ": ", panel_rect)
		if viewport_size == Vector2i(960, 540):
			_check(panel_rect.size.x <= 332.1, "960x540 crew panel must compact around the projected water worker")
		else:
			_check(absf(panel_rect.size.x - 448.0) < 1.0, "Wide-screen crew panel must retain original width")
		var prev_button := strip.find_child("InhabitantPrev", true, false) as Button
		var next_button := strip.find_child("InhabitantNext", true, false) as Button
		_check(panel_rect.encloses(prev_button.get_global_rect()) and panel_rect.encloses(next_button.get_global_rect()) and prev_button.size.x >= 96 and next_button.size.x >= 96, "Paging buttons must remain inside panel and large enough")
		var seen := {}
		var expected := {"crew-00":["Air", "room.ventilation"], "crew-01":["Water", "room.water-treatment"], "crew-02":["Food", "room.hydroponics"]}
		for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
			var id := str(body.get_meta("person_id", ""))
			if not id in expected: continue
			seen[id] = true
			var label := body.get_node("Name") as Label3D
			if viewport_size == Vector2i(960, 540):
				var font: Font = label.font if label.font else ThemeDB.fallback_font
				var line_px := font.get_height(label.font_size) * label.pixel_size * (720.0 / camera.size) * (float(root.size.y) / root.get_visible_rect().size.y)
				print("LABEL LINE ", id, " physical px=", line_px)
				_check(line_px >= 13.0, "960x540 3D label line must be at least 13 physical pixels")
				_check(label.modulate.r >= 0.95 and label.modulate.g >= 0.95 and label.modulate.b >= 0.95 and label.modulate.a >= 1.0 and label.outline_modulate.r <= 0.05 and label.outline_modulate.g <= 0.05 and label.outline_modulate.b <= 0.05 and label.outline_modulate.a >= 1.0, "3D label requires opaque light text and dark outline")
			_check(label.text.contains(expected[id][0]) and str(body.get_meta("job_room").name) == expected[id][1], "Each projected body must have its confirmed job and room")
			if id == "crew-01":
				var room: Node3D = body.get_meta("job_room")
				var home: Vector3 = body.get_meta("home_pos")
				var home_local := room.to_local((body.get_parent() as Node3D).to_global(home))
				_check(absf(home_local.x - 0.75) < 0.01, "Water position must remain at the previously verified slot")
			var sprite := body.get_node("Sprite") as Sprite3D
			_check(bool(body.get_meta("supply_active", false)), "Each tested shift must be active")
			var person: Dictionary = Last100RunState.get_crew_roster()[int(id.trim_prefix("crew-"))]
			var walk_frames := Last100BewohnerPortrait.walk_frames_for(person)
			if not walk_frames.is_empty() and not body.has_node("CrewRigPreview"):
				var reference_scale := 110.0 / float(Last100BewohnerPortrait.FIELD_FRAME.y) if Last100BewohnerPortrait.uses_field_art(person) else 1.0
				_check(sprite.pixel_size >= Last100BunkerInhabitants.PIXEL_SIZE * reference_scale * 1.15, "Mobile crew need a larger sprite than on desktop")
				var foot := Last100BunkerInhabitants._sprite_foot_offset(sprite) * sprite.pixel_size
				foot = Vector2(foot.x * sprite.scale.x, foot.y * sprite.scale.y).rotated(sprite.rotation.z)
				_check((Vector2(sprite.position.x, sprite.position.y) + foot).length() < 0.0001, "A larger mobile sprite must still anchor to the actor's feet")
			_check(sprite.texture == Last100BewohnerPortrait.texture_for(person, "walk") or walk_frames.has(sprite.texture), "First projection must observe a walking frame")
			var label_bounds := _label_bounds(camera, label)
			var sprite_bounds := _sprite_bounds(camera, sprite)
			_check(label_bounds.size.x > 0 and label_bounds.size.y > 0 and sprite_bounds.size.x > 0 and sprite_bounds.size.y > 0, "Projected label and sprite must have area")
			print("EXTENT ", viewport_size, " ", id, " label=", label_bounds, " overlap=", label_bounds.intersection(panel_rect), " sprite=", sprite_bounds, " overlap=", sprite_bounds.intersection(panel_rect))
			_check(not label_bounds.intersects(panel_rect) and not sprite_bounds.intersects(panel_rect), "Assigned resident extent must clear crew panel at %s: %s" % [viewport_size, id])
		_check(seen.size() == 3, "All three assigned residents must be projected")
		var crew_bodies := bunker.get_node("BunkerShell/InhabitantBodies").get_children()
		for a in range(crew_bodies.size()):
			var label_a := _label_bounds(camera, crew_bodies[a].get_node("Name") as Label3D)
			for b in range(crew_bodies.size()):
				var sprite_b := _sprite_bounds(camera, crew_bodies[b].get_node("Sprite") as Sprite3D)
				_check(not label_a.intersects(sprite_b), "Crew label must not overlap any figure in %s: %s vs %s" % [viewport_size, a, b])
				if b > a:
					var label_b := _label_bounds(camera, crew_bodies[b].get_node("Name") as Label3D)
					_check(not label_a.intersects(label_b), "Crew labels must not overlap in %s: %s vs %s" % [viewport_size, a, b])
		await create_timer(1.35).timeout
		var work_rig_visible := false
		for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
			var id := str(body.get_meta("person_id", ""))
			if not id in expected: continue
			var label := body.get_node("Name") as Label3D
			var sprite := body.get_node("Sprite") as Sprite3D
			var person: Dictionary = Last100RunState.get_crew_roster()[int(id.trim_prefix("crew-"))]
			_check(sprite.texture == Last100BewohnerPortrait.texture_for(person, "work"), "Second projection must observe work pose")
			var work_rig := body.get_node_or_null("CrewRigPreview") as Node3D
			if work_rig:
				var work_player := work_rig.find_children("*", "AnimationPlayer", true, false).front() as AnimationPlayer
				_check(work_player.current_animation == "station/Work", "Actual bunker work must switch the crew rig to its hand gesture")
				work_rig_visible = true
			_check(not _label_bounds(camera, label).intersects(panel_rect) and not _sprite_bounds(camera, sprite).intersects(panel_rect), "Animated assigned resident must clear crew panel at %s: %s" % [viewport_size, id])
		if work_rig_visible and viewport_size == Vector2i(960, 540):
			await _capture("crew-rig-work-960x540.png", viewport_size)
		for a in range(crew_bodies.size()):
			var label_a := _label_bounds(camera, crew_bodies[a].get_node("Name") as Label3D)
			for b in range(crew_bodies.size()):
				var sprite_b := _sprite_bounds(camera, crew_bodies[b].get_node("Sprite") as Sprite3D)
				_check(not label_a.intersects(sprite_b), "Work-pose label must not overlap any figure in %s: %s vs %s" % [viewport_size, a, b])
				if b > a:
					var label_b := _label_bounds(camera, crew_bodies[b].get_node("Name") as Label3D)
					_check(not label_a.intersects(label_b), "Work-pose labels must not overlap in %s: %s vs %s" % [viewport_size, a, b])
		# Food label vs the actual visible action controls, both More states.
		var food_body: Node3D = null
		for body in crew_bodies:
			if str(body.get_meta("person_id", "")) == "crew-02": food_body = body
		_check(food_body != null, "Food operator must exist for action-overlap check")
		if food_body:
			for expanded in [false, true]:
				if bool(actions._more_actions_open) != expanded:
					await _tap(actions._more_button)
					for frame in range(2): await process_frame
				_check(bool(actions._more_actions_open) == expanded, "More must toggle through touch")
				var rail := actions.get_node("MobileActionRail") as Control
				var food_name := food_body.get_node("Name") as Label3D
				var food_label := _label_bounds(camera, food_name)
				var summary := strip.find_child("InhabitantTitle", true, false) as Label
				_check(food_name.text.contains("Person02") and food_name.text.contains("Food") and not food_label.intersects(rail.get_global_rect()), "The right dock must leave the Food operator's world label visible with More %s at %s" % [expanded, viewport_size])
				_check(not summary.text.begins_with("Food ·"), "A visible Food label does not need a duplicate heading")
				if expanded and viewport_size == Vector2i(960, 540):
					await _capture("crew-food-more-960x540.png", viewport_size)
				var current_page := int(strip.get_meta("crew_page", 0))
				var forward := strip.find_child("InhabitantNext", true, false) as Button
				var backward := strip.find_child("InhabitantPrev", true, false) as Button
				var step := forward if current_page == 0 else backward
				await _tap(step)
				_check(int(strip.get_meta("crew_page", -1)) != current_page and food_name.text.contains("Person02"), "Paging must leave the world label attached to the same person")
				await _tap(backward if current_page == 0 else forward)
				_check(int(strip.get_meta("crew_page", -1)) == current_page, "Paging must still return to the original page")
			if actions._more_actions_open: await _tap(actions._more_button)
		if viewport_size == Vector2i(960, 540):
			await _capture("crew-water-960x540.png", viewport_size)
			bunker.call("_attach_water_treatment_view")
			Last100BunkerInhabitants._change_crew_page(strip, -99)
			await process_frame
			var compact_columns := int(strip.get_meta("crew_per_page", 2))
			var water_column := 1 % compact_columns
			if compact_columns == 1:
				await _tap(strip.find_child("InhabitantNext", true, false) as Button)
			var water_card := list.get_child(water_column) as Control
			await _tap(water_card)
			_check(str(strip.get_meta("selected_person", "")) == "crew-01" and detail.is_visible_in_tree(), "Compact panel must open the correct detail by touch")
			await process_frame
			_check((strip.find_child("InhabitantPanel", true, false) as Control).size.x <= 332.1, "Detail must not expand the compact panel")
			_check((routes.get_child(0) as Button).text == "Water assignments", "Current post must be the first assignment route")
			await _capture("crew-water-detail-960x540.png", viewport_size)
			await _tap(back)
			_check(not detail.is_visible_in_tree() and str(list.get_child(water_column).get_meta("person_id", "")) == "crew-01", "Compact detail must return to the same person")
		if viewport_size == Vector2i(800, 360):
			await _observe_water_motion(bunker, Last100RunState.get_crew_roster()[1], viewport_size)
	# Deliberately cover the label to exercise the fallback for unusual camera framing.
	_check(Last100RunState.set_hydroponics_operator("crew-03"), "Food reassignment must save")
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	var rail := actions.get_node("MobileActionRail") as Control
	var rail_position := rail.position
	_cover_food_label(bunker, camera, rail)
	var title := strip.find_child("InhabitantTitle", true, false) as Label
	_check(title.text == "Food · Person03", "Food summary must follow the newly assigned unique ID")
	var previous_power := int(Last100RunState.survival_chips["power"])
	Last100RunState.survival_chips["power"] = 0
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	_cover_food_label(bunker, camera, rail)
	_check(title.text == "Food · paused · Person03", "Food summary must make an inactive shift explicit")
	Last100RunState.survival_chips["power"] = previous_power
	_check(Last100RunState.set_hydroponics_operator(""), "Food post must be clearable")
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	_check(not title.text.contains("Person03") and not title.text.begins_with("Food"), "Vacant post must not show a stale Food owner")
	rail.position = rail_position
	_check(Last100RunState.set_hydroponics_operator("crew-02"), "Food assignment must be restorable")
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	# An overlong localized name is clipped in the heading but complete in detail.
	var localized_name := "Élodie Großwasser Nahrungsversorgung Landwirtschaftsmeisterin für die gesamte Südstation"
	var before_localized: Array = Last100RunState.get_crew_roster()
	var localized: Array = before_localized.duplicate(true)
	localized[2]["displayName"] = localized_name
	Last100RunState.set_crew_roster(localized)
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	for frame in range(3): await process_frame
	if not actions._more_actions_open: await _tap(actions._more_button)
	_cover_food_label(bunker, camera, actions.expand_button)
	var summary_font := title.get_theme_font("font")
	var heading_width := summary_font.get_string_size(title.text, HORIZONTAL_ALIGNMENT_LEFT, -1, title.get_theme_font_size("font_size")).x
	var prefix_width := summary_font.get_string_size("Food ·", HORIZONTAL_ALIGNMENT_LEFT, -1, title.get_theme_font_size("font_size")).x
	_check(actions._more_actions_open and title.text == "Food · " + localized_name and title.clip_text and title.text_overrun_behavior == TextServer.OVERRUN_TRIM_ELLIPSIS and heading_width > title.size.x and prefix_width < title.size.x and title.get_theme_font_size("font_size") * 0.75 >= 13.0, "Long localized Food heading must truncate the name while leaving the status readable")
	var per_page := int(strip.get_meta("crew_per_page", 2))
	var food_page := floori(2.0 / float(per_page))
	while int(strip.get_meta("crew_page", 0)) < food_page:
		await _tap(strip.find_child("InhabitantNext", true, false) as Button)
	while int(strip.get_meta("crew_page", 0)) > food_page:
		await _tap(strip.find_child("InhabitantPrev", true, false) as Button)
	var food_card: Control = null
	for entry in list.get_children():
		if str(entry.get_meta("person_id", "")) == "crew-02": food_card = entry
	_check(food_card != null, "Food person must be reachable after truncation")
	if food_card:
		await _tap(food_card)
		for frame in range(3): await process_frame
		_check(str(strip.get_meta("selected_person", "")) == "crew-02" and str(detail.get("text")) == localized_name and current_post.text == "Food", "Food detail must show the full localized name for the same ID")
		var scroll := strip.find_child("CrewDetailSpecifications", true, false) as ScrollContainer
		_check(scroll.get_global_rect().encloses(detail.get_global_rect()) or scroll.get_v_scroll_bar().max_value > scroll.get_v_scroll_bar().page, "Long Food name must fit or remain reachable within its own scroll")
		await _tap(back)
		for frame in range(2): await process_frame
		var returned := root.gui_get_focus_owner()
		_check(returned != null and str(returned.get_meta("person_id", "")) == "crew-02", "Food detail back must focus the same ID")
	if actions._more_actions_open: await _tap(actions._more_button)
	Last100RunState.set_crew_roster(before_localized)
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	Last100BunkerInhabitants._change_crew_page(strip, -99)
	# A longer valid name may require the narrower one-card fallback.
	var renamed: Array = Last100RunState.get_crew_roster()
	renamed[1]["displayName"] = "Water Operator Long Name"
	Last100RunState.set_crew_roster(renamed)
	Last100BunkerInhabitants._render_crew(bunker, Last100RunState.get_crew_roster(), Last100BunkerInhabitants._mobile_supply_assignments(), true)
	for frame in range(3): await process_frame
	var narrow_panel := strip.find_child("InhabitantPanel", true, false) as Control
	print("LONG PANEL ", narrow_panel.get_global_rect(), " per_page=", strip.get_meta("crew_per_page", 2))
	_check(int(strip.get_meta("crew_per_page", 2)) == 1 and narrow_panel.size.x <= 224.1, "Long water name must use bounded one-card fallback")
	for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
		if str(body.get_meta("person_id", "")) == "crew-01":
			_check(not _label_bounds(camera, body.get_node("Name") as Label3D).intersects(narrow_panel.get_global_rect()), "Full long name bounds must clear the one-card panel")
	var one_next := strip.find_child("InhabitantNext", true, false) as Button
	await _tap(one_next)
	_check(list.get_child_count() == 1 and str(list.get_child(0).get_meta("person_id", "")) == "crew-01", "One-card paging must reach water operator")
	await _tap(list.get_child(0) as Control)
	_check(str(strip.get_meta("selected_person", "")) == "crew-01" and str(detail.get("text")).contains("Water Operator Long Name"), "One-card detail must retain the full name")
	await _tap(back)
	_check(list.get_child_count() == 1 and str(list.get_child(0).get_meta("person_id", "")) == "crew-01", "One-card detail must return to the same person")
	var before_resize_body: Node = bunker.get_node("BunkerShell/InhabitantBodies").get_child(1)
	(list.get_child(0) as Control).grab_focus()
	root.size = Vector2i(800, 360)
	for frame in range(3): await process_frame
	Last100BunkerInhabitants._refresh_mobile_supply(bunker)
	for frame in range(3): await process_frame
	var focus_after_resize := root.gui_get_focus_owner()
	_check(int(strip.get_meta("crew_per_page", 0)) == 2 and focus_after_resize != null and str(focus_after_resize.get_meta("person_id", "")) == "crew-01", "Resize must keep focus on the same unique resident")
	_check(bunker.get_node("BunkerShell/InhabitantBodies").get_child(1) == before_resize_body, "Panel-only adaptation must not reset animated bodies")
	var probe_label := (bunker.get_node("BunkerShell/InhabitantBodies").get_child(0) as Node3D).get_node("Name") as Label3D
	var short_bounds := _label_bounds(camera, probe_label)
	probe_label.text = "Extremely Long Resident Name For Bounds Test\nWater treatment"
	for frame in range(3): await process_frame
	var long_bounds := _label_bounds(camera, probe_label)
	_check(long_bounds.size.x > short_bounds.size.x, "Text bounds must reflect actual text length")
	# Stress the in-room slot permutation independently of assignment limits.
	var stress := {}
	for i in range(4):
		stress["crew-%02d" % i] = {"label":"Water", "room":"room.water-treatment", "active":true}
	Last100BunkerInhabitants._apply_dormitory_bodies(bunker, Last100RunState.get_crew_roster(), stress, true)
	var water_room := bunker.get_node("BunkerShell/Rooms/room.water-treatment") as Node3D
	var positions: Array[Vector3] = []
	for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
		var target_global: Vector3 = (body.get_parent() as Node3D).to_global(body.get_meta("home_pos"))
		var local := water_room.to_local(target_global)
		_check(absf(local.x) <= 2.26, "Water slot must remain inside room bounds")
		for previous in positions:
			_check(local.distance_to(previous) >= 1.49, "Water slots must remain distinct and separated")
		positions.append(local)
	_check(positions.size() == 4, "All four stress slots must exist")
	bunker.queue_free()
	await process_frame
	if failures.is_empty():
		print("PASS: real bunker 800x360 touch, long name, page, assignment, fire and 12-to-4")
	quit(0 if failures.is_empty() else 1)


func _label_bounds(camera: Camera3D, label: Label3D) -> Rect2:
	var font: Font = label.font if label.font else ThemeDB.fallback_font
	var text_size := font.get_multiline_string_size(label.text, HORIZONTAL_ALIGNMENT_CENTER, -1, label.font_size)
	var padded := text_size + Vector2.ONE * float(label.outline_size * 2)
	return _billboard_quad(camera, label, padded * label.pixel_size, 0.0)


func _sprite_bounds(camera: Camera3D, sprite: Sprite3D) -> Rect2:
	var rig := sprite.get_parent().get_node_or_null("CrewRigPreview") as Node3D
	if rig:
		return rig.screen_bounds(camera)
	if not sprite.texture:
		return Rect2()
	# Full texture rectangle is a conservative silhouette envelope (includes alpha).
	return _billboard_quad(camera, sprite, Vector2(sprite.texture.get_size()) * sprite.pixel_size, sprite.rotation.z)


func _billboard_quad(camera: Camera3D, item: Node3D, size: Vector2, angle: float) -> Rect2:
	var result := Rect2()
	var first := true
	var scale := item.global_basis.get_scale()
	for x in [-size.x * 0.5, size.x * 0.5]:
		for y in [-size.y * 0.5, size.y * 0.5]:
			var corner := Vector2(x, y).rotated(angle)
			var world: Vector3 = item.global_position + camera.global_basis.x * corner.x * scale.x + camera.global_basis.y * corner.y * scale.y
			var point := camera.unproject_position(world)
			if first:
				result = Rect2(point, Vector2.ZERO)
				first = false
			else:
				result = result.expand(point)
	return result


func _cover_food_label(bunker: Node, camera: Camera3D, action: Control) -> void:
	for body in bunker.get_node("BunkerShell/InhabitantBodies").get_children():
		if not body.has_meta("job_room"):
			continue
		var room := body.get_meta("job_room") as Node
		if room != null and room.name == &"room.hydroponics":
			var label := body.get_node("Name") as Label3D
			action.position = _label_bounds(camera, label).get_center() - action.size * 0.5
			Last100BunkerInhabitants._fit_mobile_strip(bunker)
			return
	_check(false, "Covering the Food label needs a confirmed operator")
