extends SceneTree
const SCENE := preload("res://scenes/event_decision.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	root.content_scale_size = Vector2i(1280,720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	for physical: Vector2i in [Vector2i(800,360),Vector2i(960,540)]:
		root.size = physical
		Last100RunState.reset()
		Last100RunState.tick_room_devices(4)
		Last100RunState.item_instances = [Last100RoomDevices.extinguisher_item_stub()]
		var incident := SCENE.instantiate()
		root.add_child(incident)
		incident.apply_event(Last100RunState.pending_fire_or_wear_incident(false))
		var image := Image.create(4,4,false,Image.FORMAT_RGBA8)
		image.fill(Color.WHITE)
		incident.call("_set_fire_art", ImageTexture.create_from_image(image))
		await create_timer(0.35).timeout
		var bounds := root.get_visible_rect()
		var scale := float(physical.y) / bounds.size.y
		var chosen: Button
		for button: Button in incident._choice_buttons:
			if not _fits(button,bounds,scale) or not incident.content_scroll.get_global_rect().encloses(button.get_global_rect()):
				_fail("Fire choice outside or below 48 physical pixels at %s: %s in %s" % [physical,button.get_global_rect(),bounds]); return
			if button.get_theme_font_size("font_size") * scale < 12.9:
				_fail("Fire choices must have readable physical text."); return
			if str(button.get_meta("incident_choice_id", "")) == "extinguish-item": chosen = button
		for label: Label in [incident.title_label, incident.prompt_label, incident._fire_illustration.get_child(1)]:
			if label.get_theme_font_size("font_size") * scale < 12.9:
				_fail("Incident text must be at least 13 physical pixels."); return
		if chosen == null or chosen.disabled or not chosen.text.to_lower().contains("extinguisher"):
			_fail("Extinguisher choice and cost must be available."); return
		chosen.pressed.emit()
		await process_frame
		if not _result_fits(incident,bounds,scale,"first frame"):
			return
		await create_timer(0.065).timeout
		if not _result_fits(incident,bounds,scale,"animation"):
			return
		if Last100RunState.has_extinguisher_item() or not incident.consequence_label.text.contains("FIRE OUT"):
			_fail("Fire response must consume the extinguisher and show its outcome."); return
		print("PASS fire physical=",physical," logical=",bounds.size," result=",incident.consequence_label.get_global_rect()," return=",incident.continue_button.get_global_rect())
		incident.queue_free()
		await process_frame
	quit(0)

func _fits(button: Button, bounds: Rect2, scale: float) -> bool:
	return button != null and button.is_visible_in_tree() and bounds.encloses(button.get_global_rect()) and button.size.x*scale >= 47.9 and button.size.y*scale >= 47.9

func _result_fits(incident: Control, bounds: Rect2, scale: float, phase: String) -> bool:
	var result: Label = incident.consequence_label
	var close: Button = incident.continue_button
	if not result.visible or not bounds.encloses(result.get_global_rect()) or not incident.content_scroll.get_global_rect().encloses(result.get_global_rect()) or not _fits(close,bounds,scale) or result.get_global_rect().intersects(close.get_global_rect()):
		_fail("%s: result %s return %s viewport %s" % [phase,result.get_global_rect(),close.get_global_rect(),bounds]); return false
	return true

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
