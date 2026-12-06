extends SceneTree
## Use a fresh, isolated profile. No Sidecar is required.

const MENU := "res://scenes/main_menu.tscn"
const CREW := "res://scenes/crew_builder.tscn"
const BUNKER := "res://scenes/bunker_cutaway.tscn"
const PIPE := "res://scenes/pipe_patch.tscn"
const CACHE := "res://scenes/cache_crack.tscn"


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("The touch reproduction requires an empty user profile.")
		return
	Input.emulate_mouse_from_touch = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 360)
	change_scene_to_file(MENU)
	if not await _arrive(MENU) or not await _open("NextButton", CREW):
		_fail("The main menu tap did not open the crew builder.")
		return
	var builder := current_scene.get_node("CrewAcceptStub")
	if not OS.has_feature("android"):
		builder.call("_enable_offline_leader_picker")
	# Fixture for the native dropdown. Scene entry and return use viewport events.
	var picker := current_scene.find_child("LeaderPicker", true, false) as OptionButton
	picker.select(1)
	picker.item_selected.emit(1)
	for frame in range(5):
		await process_frame
	if not await _open("NextButton", BUNKER):
		return

	if not await _enter_minigame("PipePatchButton", PIPE):
		return
	var pipe := current_scene
	_set_offline_copy(pipe)
	var pumps: Dictionary = Last100RunState.room_devices.devices["device.water-pumps"]
	pumps.maintenance = 30.0
	pumps.onFire = false
	if not Last100RunState.save() or not Last100RunState.load_from_disk():
		_fail("Could not save and reload the worn-pump fixture.")
		return
	var before := Last100RunState.get_materials().duplicate(true)
	var early_devices := Last100RunState.room_devices.duplicate(true)
	var early_bytes := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
	if pipe._seed != "11" or int(pipe._state.attempts) != 0:
		_fail("Unexpected Pipe Patch starting board.")
		return
	if not await _tap_name("FinishButton") or not pipe._finished or int(pipe._last_result.score) != 0:
		_fail("Early finish with no links must score zero.")
		return
	if not Last100RunState.load_from_disk() or Last100RunState.get_materials() != before:
		_fail("Pipe Patch early finish changed the saved material bag.")
		return
	var persisted_pumps: Dictionary = Last100RunState.room_devices.devices["device.water-pumps"]
	var early_unchanged := Last100RunState.room_devices == early_devices \
			and FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH) == early_bytes
	print("PIPE early finish: ", pipe.reward_label.text, " pump=", persisted_pumps.maintenance,
		" onFire=", persisted_pumps.onFire, " material delta={}, byte-identical save=", early_unchanged)
	if not await _open("CloseButton", BUNKER) or not await _enter_minigame("PipePatchButton", PIPE):
		return
	pipe = current_scene
	_set_offline_copy(pipe)
	var devices: Dictionary = Last100RunState.room_devices.devices
	devices["device.water-pumps"].maintenance = 52.0
	devices["device.water-pumps"].onFire = false
	devices["device.vent-heater"].maintenance = 46.0
	devices["device.vent-heater"].onFire = false
	if not Last100RunState.save() or not Last100RunState.load_from_disk():
		_fail("Could not save and reload the Redmi v14 maintenance fixture.")
		return
	var before_chips := Last100RunState.get_survival_chips().duplicate(true)
	var perfect_devices := Last100RunState.room_devices.duplicate(true)
	var perfect_bytes := FileAccess.get_file_as_bytes(Last100RunState.SAVE_PATH)
	var links: Array = pipe._link_buttons
	for i in range(4):
		if not await _tap(links[i]) or int(pipe._state.attempts) != i + 1 or pipe._state.connectedKeys.size() != i + 1:
			_fail("Pipe Patch did not record exactly one connected link at step %d." % (i + 1))
			return
	var expected_after_pipe := before.duplicate(true)
	expected_after_pipe["spare-parts"] = int(expected_after_pipe.get("spare-parts", 0)) + 1
	if not pipe._finished or int(pipe._last_result.score) != 100 or not Last100RunState.load_from_disk() or Last100RunState.get_materials() != expected_after_pipe:
		_fail("Perfect Pipe Patch must score 100 and award +1 spare-parts.")
		return
	devices = Last100RunState.room_devices.devices
	var pump_after := float(devices["device.water-pumps"].maintenance)
	var vent_after := float(devices["device.vent-heater"].maintenance)
	var expected_chips := before_chips.duplicate(true)
	expected_chips["water"] = int(expected_chips.get("water", 0)) + 2
	if Last100RunState.get_survival_chips() != expected_chips:
		_fail("Perfect Pipe Patch must award +2 water.")
		return
	if absf(pump_after - 67.0) > 0.01 or absf(vent_after - 61.0) > 0.01:
		_fail("Perfect Pipe Patch must repair pump (67.0) and vent (61.0); got %s / %s." % [pump_after, vent_after])
		return
	print("PIPE perfect: 4/4, score 100, pumps 52 -> ", pump_after, ", vent 46 -> ", vent_after,
		", spare-parts +1, water +2")
	if not await _open("CloseButton", BUNKER) or not await _enter_minigame("CacheCrackButton", CACHE):
		return
	var cache := current_scene
	_set_offline_copy(cache)
	var code: Array[int] = []
	for i in range(5):
		var target := Last100CacheCrackRules.current_target(cache._state)
		code.append(target)
		if cache._seed != "11" or not await _tap_name("Value%dButton" % target) or int(cache._state.step) != i + 1:
			_fail("Cache Crack did not record exactly one matching dial at step %d." % (i + 1))
			return
	var expected := expected_after_pipe.duplicate(true)
	var cache_gain := {"spare-parts": 2, "electronics": 2, "construction-material": 1, "gold": 1}
	for resource in cache_gain:
		expected[resource] = int(expected.get(resource, 0)) + int(cache_gain[resource])
	if not cache._finished or int(cache._last_result.score) != 100 or not Last100RunState.load_from_disk() or Last100RunState.get_materials() != expected:
		_fail("Perfect Cache Crack must save exactly the four earned materials.")
		return
	print("CACHE perfect: ", code, " score 100, material delta=", Last100RunState.last_mats_gained)
	if not await _open("CloseButton", BUNKER) or not await _enter_minigame("CacheCrackButton", CACHE):
		return
	cache = current_scene
	_set_offline_copy(cache)
	if not await _tap_name("Value%dButton" % ((code[0] + 1) % 4)) or int(cache._state.step) != 1 			or not await _tap_name("ConfirmButton") or not cache._finished or int(cache._last_result.score) != 0:
		_fail("One miss then early finish must record a zero-score cache.")
		return
	if not await _open("CloseButton", BUNKER) or not Last100RunState.load_from_disk() or Last100RunState.get_materials() != expected:
		_fail("Failed Cache Crack changed the saved material bag.")
		return
	print("CACHE miss and early finish: score 0, material delta={}")
	if not early_unchanged:
		_fail("Early Pipe Patch abort changed devices or saved bytes: early unchanged=%s." % early_unchanged)
		return
	print("PASS: touch routes, saved material changes and Pipe Patch reward/rollback.")
	quit(0)


func _set_offline_copy(scene: Node) -> void:
	if not OS.has_feature("android"):
		scene.set("_mobile_copy", true)
		scene.get("_sidecar").set("_desktop", false)
		scene.set("_reward_initial_pending", false)
		if scene.has_method("_set_play_enabled"):
			scene.call("_set_play_enabled", true)
		if scene.has_method("_start_offline_run") and str(scene.get("_run_id")) == "":
			scene.call("_start_offline_run")
		scene.call("_disable_auto_translate")
		scene.call("_refresh")


func _enter_minigame(button_name: String, destination: String) -> bool:
	var actions := current_scene.get_node("ScavengeDemo")
	if not OS.has_feature("android"):
		actions.set("_offline_workshop", true)
		actions.call("_layout_column")
	if not await _tap_name("MoreActionsButton"):
		return false
	var button := actions.find_child(button_name, true, false) as Button
	var scroll := button.get_parent().get_parent() as ScrollContainer
	for swipe in range(3):
		if scroll == null or scroll.get_global_rect().encloses(button.get_global_rect()):
			break
		var distance := button.get_global_rect().end.y - scroll.get_global_rect().end.y + 10.0
		await _scroll_up(scroll, distance)
	if scroll == null or not scroll.get_global_rect().encloses(button.get_global_rect()):
		_fail("%s is clipped after scrolling More actions." % button_name)
		return false
	return await _open(button_name, destination)


func _scroll_up(scroll: ScrollContainer, distance: float) -> void:
	var rect := scroll.get_global_rect()
	var start := rect.position + Vector2(rect.size.x * 0.5, rect.size.y - 12)
	var delta := Vector2(0, -clampf(distance, 14.0, rect.size.y - 24))
	_touch(start, true)
	await process_frame
	var drag := InputEventScreenDrag.new()
	drag.index = 0
	drag.position = root.get_stretch_transform() * (start + delta)
	drag.relative = delta * root.get_stretch_transform().get_scale()
	root.push_input(drag, false)
	await process_frame
	_touch(start + delta, false)
	await process_frame
	await process_frame


func _touch(point: Vector2, pushed: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.index = 0
	event.position = root.get_stretch_transform() * point
	event.pressed = pushed
	root.push_input(event, false)


func _tap(button: Button) -> bool:
	if button == null or not button.is_visible_in_tree() or button.disabled:
		_fail("Cannot tap unavailable control: %s" % button)
		return false
	var point := button.get_global_rect().get_center()
	print("TOUCH ", button.name, " ", point, " ", root.get_visible_rect(), " ", root.size, " ", button.text)
	_touch(point, true)
	await process_frame
	_touch(point, false)
	await process_frame
	await process_frame
	return true


func _tap_name(button_name: String) -> bool:
	return await _tap(current_scene.find_child(button_name, true, false) as Button)


func _open(button_name: String, destination: String) -> bool:
	if not await _tap_name(button_name):
		return false
	if not await _arrive(destination):
		_fail("%s did not open %s." % [button_name, destination])
		return false
	return true


func _arrive(destination: String) -> bool:
	var veil := root.get_node("Last100Transition/Veil") as Control
	var deadline := Time.get_ticks_msec() + 20000
	while Time.get_ticks_msec() < deadline:
		await process_frame
		if current_scene != null and current_scene.scene_file_path == destination and not veil.visible:
			return true
	return false


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
