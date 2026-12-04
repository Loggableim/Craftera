extends SceneTree
## Start from a fresh user profile. The desktop runner enables the existing
## offline presentation paths so the same scene handoffs can be checked headlessly.

const SCENES := "res://scenes/"
const MAIN := SCENES + "main_menu.tscn"
const INTRO := SCENES + "intro.tscn"
const CREW := SCENES + "crew_builder.tscn"
const BUNKER := SCENES + "bunker_cutaway.tscn"
const WORKSHOP := SCENES + "loot_inventory.tscn"
const PIPE := SCENES + "pipe_patch.tscn"
const CACHE := SCENES + "cache_crack.tscn"
const POWER := SCENES + "power_balance.tscn"


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Run this smoke test with a fresh, isolated user profile.")
		return
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 360)
	if change_scene_to_file(MAIN) != OK or not await _arrive(MAIN):
		_fail("Could not start at the main menu.")
		return

	if not await _follow(current_scene, "IntroButton", INTRO):
		return
	if not OS.has_feature("android"):
		current_scene.call("_start_briefing", false)
	for page in range(2):
		var chapter := current_scene.find_child("Chapter", true, false) as Label
		var previous := chapter.text
		if not _press(current_scene, "ContinueButton"):
			return
		if chapter.text == previous:
			_fail("Briefing did not advance from page %d." % (page + 1))
			return
	if not await _follow(current_scene, "ContinueButton", CREW):
		return

	if not OS.has_feature("android"):
		current_scene.get_node("CrewAcceptStub").call("_enable_offline_leader_picker")
	await process_frame
	var picker := current_scene.find_child("LeaderPicker", true, false) as OptionButton
	var enter := current_scene.find_child("NextButton", true, false) as Button
	if picker == null or picker.item_count < 2 or enter == null or not enter.disabled:
		_fail("A new crew must offer a leader choice and gate bunker entry.")
		return
	picker.select(1)
	picker.item_selected.emit(1)
	if Last100RunState.crew_leader_id != str(picker.get_item_metadata(1)):
		_fail("Crew did not record the selected leader.")
		return
	if not await _follow(current_scene, "NextButton", BUNKER):
		return

	var actions := _bunker_actions()
	if not await _follow(actions, "LootButton", WORKSHOP):
		return
	if not OS.has_feature("android"):
		current_scene.call("_enable_offline_workshop")
	var craft := current_scene.find_child("CraftExtinguisher", true, false) as Button
	if craft == null or not craft.is_visible_in_tree():
		_fail("The bunker inventory did not expose the offline workshop recipe.")
		return
	if not await _follow(current_scene, "CloseButton", BUNKER):
		return

	for entry: Array in [["PipePatchButton", PIPE, "FinishButton"], ["CacheCrackButton", CACHE, "Value0Button"]]:
		actions = _bunker_actions()
		if not _press(actions, "MoreActionsButton") or not await _follow(actions, entry[0], entry[1]):
			return
		var control := current_scene.find_child(entry[2], true, false) as Button
		if control == null or not control.is_visible_in_tree():
			_fail("Missing play control in %s." % entry[1])
			return
		if not await _follow(current_scene, "CloseButton", BUNKER):
			return

	actions = _bunker_actions()
	if not OS.has_feature("android"):
		current_scene.call("_attach_generator_view")
	if not _press(actions, "MoreActionsButton") or not _press(actions, "GeneratorRoomButton"):
		return
	if not await _follow(current_scene, "Fuel", POWER):
		return
	var hold := current_scene.find_child("HoldButton", true, false) as Button
	if hold == null or not hold.is_visible_in_tree():
		_fail("Generator fuel route did not expose the Power Balance controls.")
		return
	if not await _follow(current_scene, "CloseButton", BUNKER):
		return

	print("PASS Round 2 entries: Briefing, Crew, Workshop, Pipe Patch, Cache Crack, Power Balance.")
	quit(0)


func _bunker_actions() -> Node:
	var actions := current_scene.get_node("ScavengeDemo")
	if not OS.has_feature("android"):
		actions.set("_offline_workshop", true)
		actions.call("_layout_column")
	return actions


func _press(scope: Node, name: String) -> bool:
	var button := scope.find_child(name, true, false) as Button
	if button == null or not button.is_visible_in_tree() or button.disabled:
		_fail("%s is unavailable in %s." % [name, current_scene.scene_file_path])
		return false
	button.pressed.emit()
	return true


func _follow(scope: Node, name: String, destination: String) -> bool:
	if not _press(scope, name):
		return false
	if not await _arrive(destination):
		_fail("%s did not open %s." % [name, destination])
		return false
	return true


func _arrive(destination: String) -> bool:
	var veil := root.get_node("Last100Transition/Veil") as Control
	var deadline := Time.get_ticks_msec() + 4000
	while Time.get_ticks_msec() < deadline:
		await process_frame
		if current_scene != null and current_scene.scene_file_path == destination and not veil.visible:
			return true
	return false


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
