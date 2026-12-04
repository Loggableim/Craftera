extends SceneTree

class TestAttack extends "res://scripts/attack_interstitial.gd":
	var destination := ""
	func _change(next_scene: String) -> void:
		destination = next_scene

const ATTACK := preload("res://scenes/attack_interstitial.tscn")

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _make_scene(android: bool = true) -> Control:
	var scene := ATTACK.instantiate()
	scene.set_script(TestAttack)
	scene.set("_android_offline", android)
	root.add_child(scene)
	return scene

func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated fresh profile.")
		return
	root.size = Vector2i(800, 360)
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	Last100RunState.reset()
	Last100RunState.set_materials({"spare-parts": 3})
	Last100RunState.morale = 80
	Last100RunState.attraction = 0.1
	Last100RunState.bunker_scar_level = 1
	if not Last100RunState.save():
		_fail("Unable to save fixture.")
		return
	var saved := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var blocked := ProjectSettings.globalize_path(Last100RunState.SAVE_PATH + ".tmp")
	if DirAccess.make_dir_absolute(blocked) != OK:
		_fail("Unable to block temporary save path.")
		return
	var scene := _make_scene()
	for frame in range(3): await process_frame
	if not scene.caption.is_visible_in_tree() or scene.caption.get_visible_line_count() < scene.caption.get_line_count() or scene.caption_bar.get_global_rect().intersects(scene.get_node("Bar").get_global_rect()):
		_fail("Cost preview must be visible and unobstructed at 800×360.")
		return
	if not scene.caption.text.contains("Morale −25") or not scene.caption.text.contains("Attraction +0.12") or not scene.caption.text.contains("Damage level 2/3") or not scene.caption.text.contains("Spare parts −2"):
		_fail("Before choosing, show the actual costs with three parts in stock.")
		return
	for parts in [0, 1, 2, 3]:
		Last100RunState.set_materials({"spare-parts": parts})
		scene._show_android_abandon_costs()
		if not scene.caption.text.contains("Spare parts −%d" % mini(parts, 2)):
			_fail("Preview must reflect available spare parts: %d" % parts)
			return
	Last100RunState.set_materials({"spare-parts": 3})
	Last100RunState.morale = 10
	Last100RunState.bunker_scar_level = 3
	scene._show_android_abandon_costs()
	if not scene.caption.text.contains("Morale −10") or not scene.caption.text.contains("Damage level 3/3"):
		_fail("Preview must respect low morale and existing severe damage.")
		return
	Last100RunState.morale = 80
	Last100RunState.bunker_scar_level = 1
	scene._show_android_abandon_costs()
	scene.skip_button.pressed.emit()
	await create_timer(0.55).timeout
	if scene.destination != "" or scene._leaving or not scene.caption.text.to_lower().contains("sav"):
		_fail("Failed skip must stay on the page with a visible save error and retry.")
		return
	var view := root.get_visible_rect()
	var scale := Vector2(root.size) / view.size
	if not scene.caption.is_visible_in_tree() or scene.caption.get_visible_line_count() < scene.caption.get_line_count() or not view.encloses(scene.caption.get_global_rect()):
		_fail("Save error must be readable inside the 800×360 viewport.")
		return
	print("DEBUG caption=", scene.caption_bar.get_global_rect(), " bar=", scene.get_node("Bar").get_global_rect(), " scale=", scale)
	if scene.caption_bar.get_global_rect().intersects(scene.get_node("Bar").get_global_rect()):
		_fail("Error caption must not overlap the action bar.")
		return
	print("CHECK 800x360 logical=", view.size, " scale=", scale, " caption=", scene.caption_bar.get_global_rect(), " bar=", scene.get_node("Bar").get_global_rect(), " retry=", scene.skip_button.get_global_rect(), " back=", scene.back_button.get_global_rect())
	for button in [scene.skip_button, scene.back_button]:
		if not button.is_visible_in_tree() or not view.encloses(button.get_global_rect()) or button.size.x * scale.x < 48 or button.size.y * scale.y < 48:
			_fail("Retry and soft return must remain reachable at 800×360.")
			return
	if Last100RunState.morale != 80 or Last100RunState.material_amount("spare-parts") != 3 or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != saved:
		_fail("Failed skip must leave state and save unchanged.")
		return
	DirAccess.remove_absolute(blocked)
	scene.skip_button.pressed.emit()
	scene.skip_button.pressed.emit()
	await create_timer(0.55).timeout
	if scene.destination != scene.BUNKER_SCENE or Last100RunState.morale != 55 or Last100RunState.material_amount("spare-parts") != 1:
		_fail("Retry and duplicate touch must apply the penalty once then return.")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.morale != 55 or Last100RunState.material_amount("spare-parts") != 1:
		_fail("Confirmed skip must survive reload.")
		return
	scene.queue_free()
	await process_frame
	var before := FileAccess.get_file_as_string(Last100RunState.SAVE_PATH)
	var soft := _make_scene()
	soft.back_button.pressed.emit()
	if soft.destination != soft.BUNKER_SCENE or FileAccess.get_file_as_string(Last100RunState.SAVE_PATH) != before or Last100RunState.morale != 55:
		_fail("Soft return must not apply or save a penalty.")
		return
	soft.queue_free()
	await process_frame
	var desktop := _make_scene(false)
	await process_frame
	if not desktop.skip_button.disabled or desktop.caption_bar.get_global_rect().intersects(desktop.get_node("Bar").get_global_rect()):
		_fail("Desktop skip must remain disabled and its caption must not overlap the actions.")
		return
	print("CHECK desktop caption=", desktop.caption_bar.get_global_rect(), " bar=", desktop.get_node("Bar").get_global_rect())
	desktop.queue_free()
	print("PASS: Android skip save error, retry, duplicate touch, reload and soft return")
	quit(0)
