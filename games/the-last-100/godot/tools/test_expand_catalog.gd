extends SceneTree
## Exercise the offline construction menu in an empty Godot user profile.

const EXPAND := preload("res://scenes/expand_bay.tscn")
const STORAGE := "room.storage"


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated, empty user profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var viewport := SubViewport.new()
	viewport.size = Vector2i(1080, 490)
	root.add_child(viewport)
	var scene := EXPAND.instantiate()
	viewport.add_child(scene)
	var deadline := Time.get_ticks_msec() + 6500
	while scene.get("_checking_host") and Time.get_ticks_msec() < deadline:
		await process_frame
	var confirm := scene.find_child("ConfirmBuild", true, false) as Button
	var card := _card(scene, STORAGE)
	if scene.get("_checking_host") or not confirm or not card:
		_fail("The construction menu must present separate room and confirm controls.")
		return
	var before := Last100RunState.get_materials()
	if not confirm.disabled:
		_fail("Confirm must be disabled until a room has been selected.")
		return
	card.pressed.emit()
	await process_frame
	var cost := scene.find_child("SelectedCost", true, false) as Label
	var place := scene.find_child("PlanCaption", true, false) as Label
	var image := scene.find_child("SelectedIcon", true, false) as TextureRect
	if confirm.disabled or "Wood" not in cost.text or "Lower deck" not in place.text or image.texture == null:
		_fail("The selected bay must show its true price, placement and icon.")
		return
	if Last100RunState.has_built_room(STORAGE) or Last100RunState.get_materials() != before:
		_fail("Selecting a room may not spend materials.")
		return
	Last100RunState.materials["wood"] = 0
	scene.call("_refresh")
	if not confirm.disabled or _card(scene, STORAGE).disabled:
		_fail("An unaffordable bay needs inspectable details and a disabled confirmation.")
		return
	Last100RunState.materials["wood"] = before["wood"]
	scene.call("_refresh")
	for viewport_size in [Vector2i(1080, 490), Vector2i(1280, 600), Vector2i(1600, 720)]:
		viewport.size = viewport_size
		await process_frame
		await process_frame
		var bounds := Rect2(Vector2.ZERO, Vector2(viewport_size))
		var return_button := scene.find_child("ContinueButton", true, false) as Button
		card = _card(scene, STORAGE)
		if not bounds.encloses(confirm.get_global_rect()) or not bounds.encloses(return_button.get_global_rect()):
			_fail("Confirmation and return need to fit at %s." % viewport_size)
			return
		for action in [card, confirm, return_button]:
			if action.size.x < 48 or action.size.y < 48:
				_fail("Action %s has a touch area under 48 × 48." % action.name)
				return
	confirm.pressed.emit()
	confirm.pressed.emit()
	var after := Last100RunState.get_materials()
	if (
		not Last100RunState.has_built_room(STORAGE)
		or int(before["wood"]) - int(after["wood"]) != 8
		or int(before["construction-material"]) - int(after["construction-material"]) != 8
		or not confirm.disabled
	):
		_fail("Confirmation must buy and debit the selected bay exactly once.")
		return
	Last100RunState.reset()
	if not Last100RunState.load_from_disk() or Last100RunState.get_materials() != after or not Last100RunState.has_built_room(STORAGE):
		_fail("Confirmed construction must survive reloading the saved run.")
		return
	scene.call("_refresh")
	if _card(scene, STORAGE) != null:
		_fail("A completed bay must stay unavailable after reload.")
		return
	var phone = EXPAND.instantiate()
	phone._android_economy = true
	root.add_child(phone)
	root.size = Vector2i(800, 360)
	phone._checking_host = false
	phone._host_required = false
	Last100RunState.set_materials({})
	phone._refresh()
	phone._select_room("room.workshop")
	for frame in range(20):
		await process_frame
	var preview := phone.find_child("RoomPreview", true, false) as TextureRect
	var map := phone.find_child("BayMap", true, false) as GridContainer
	if not preview or "Missing" not in phone.selected_cost.text:
		_fail("The selected workshop must show a room preview and explicit missing materials.")
		return
	if ResourceLoader.exists("res://assets/bunker/generated/workshop/workshop-base.png"):
		if not preview.visible or not preview.texture or not preview.texture.resource_path.ends_with("/workshop-base.png"):
			_fail("The workshop must display its matching room plate when imported.")
			return
	var phone_bounds := root.get_visible_rect()
	var scale := Vector2(root.size) / phone_bounds.size
	for control in [preview, map, phone.selected_name, phone.plan_caption, phone.selected_cost, phone.confirm_button, phone.continue_button]:
		if control.visible and not phone_bounds.encloses(control.get_global_rect()):
			_fail("Purchase information must fit without scrolling: %s %s in %s" % [control.name, control.get_global_rect(), phone_bounds])
			return
	for action in [_card(phone, "room.workshop"), phone.confirm_button, phone.continue_button]:
		if action.size.x * scale.x < 47.99 or action.size.y * scale.y < 47.99:
			_fail("Purchase actions must offer 48 physical pixels at 800 × 360.")
			return
	var upper := map.find_child("UpperDeck", false, false) as Label
	var lower := map.find_child("LowerDeck", false, false) as Label
	var workshop_cell := map.find_child("WorkshopBay", false, false) as PanelContainer
	if not upper or not lower or not workshop_cell:
		_fail("Compact map needs labeled decks and the workshop bay.")
		return
	var workshop_caption := workshop_cell.get_child(0) as Label
	if workshop_caption.text != "5" or workshop_caption.get_theme_font_size("font_size") * scale.y < 11.99:
		_fail("The selected bay must have a readable number at phone scale.")
		return
	if upper.get_theme_font_size("font_size") * scale.y < 11.99 or lower.get_theme_font_size("font_size") * scale.y < 11.99:
		_fail("The deck labels must remain readable at phone scale.")
		return
	var storage_cell := map.find_child("StorageBay", false, false) as PanelContainer
	if not storage_cell or (storage_cell.get_child(0) as Label).text != "":
		_fail("Compact map must omit the unselected tiny room captions.")
		return
	root.size = Vector2i(1600, 720)
	for frame in range(5):
		await process_frame
	if workshop_caption.text != "Shop" or (storage_cell.get_child(0) as Label).text != "Store":
		_fail("At larger sizes the map should restore readable room captions.")
		return
	phone._select_room("room.security")
	if preview.texture != null or not map.visible:
		_fail("Rooms without a matching plate must return to the bay map fallback.")
		return
	phone.queue_free()
	await create_timer(0.9).timeout
	viewport.queue_free()
	await process_frame
	print("PASS: construction catalog selection, price, location, balance, confirmation, reload and touch bounds.")
	quit()


func _card(scene: Control, room_id: String) -> Button:
	var column := scene.get("room_column") as Control
	for node in column.get_children():
		if node is Button and node.get_meta("room_id", "") == room_id:
			return node
	return null


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
