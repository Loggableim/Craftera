extends SceneTree
# Source-level Android UI regression with a fresh isolated user profile.
# Run once without arguments, then with --resume-and-defend in a new process.
# Button signals exercise scene navigation and saves; device input is separate.

const MENU := "res://scenes/main_menu.tscn"
const CREW := "res://scenes/crew_builder.tscn"
const BUNKER := "res://scenes/bunker_cutaway.tscn"
const RUIN := "res://scenes/ruin_crawl.tscn"
const EXPAND := "res://scenes/expand_bay.tscn"
const BAG := "res://scenes/loot_inventory.tscn"

func _initialize() -> void:
	call_deferred("_run")

func require_that(ok: bool, message: String) -> bool:
	if not ok:
		push_error(message)
		quit(1)
	return ok

func at(scene_path: String) -> Node:
	var deadline := Time.get_ticks_msec() + 7000
	while Time.get_ticks_msec() < deadline:
		if current_scene and current_scene.scene_file_path == scene_path:
			await process_frame
			await process_frame
			return current_scene
		await process_frame
	require_that(false, "Scene not reached: " + scene_path)
	return null

func press(scene: Node, name: String) -> bool:
	var button := scene.find_child(name, true, false) as Button
	if not require_that(button != null and not button.disabled and button.is_visible_in_tree(), "Button unavailable: " + name):
		return false
	button.pressed.emit()
	return true

func materials() -> Array:
	return [Last100RunState.material_amount("metal"), Last100RunState.material_amount("wood"), Last100RunState.material_amount("construction-material")]

func _run() -> void:
	root.size = Vector2i(800, 360)
	var restart := "--resume-and-defend" in OS.get_cmdline_user_args()
	var before := FileAccess.get_sha256(Last100RunState.SAVE_PATH)
	if not require_that(OS.has_feature("android") and FileAccess.file_exists(Last100RunState.SAVE_PATH) == restart, "Wrong Android feature or profile state"):
		return
	if not require_that(change_scene_to_file(MENU) == OK, "Could not start the real main menu"):
		return
	var menu := await at(MENU)
	if menu == null:
		return
	if restart and not require_that(menu.get_node("Screen/Brand/Kicker").text == "DAY 1", "Resume menu did not show the actual saved day"):
		return
	if not press(menu, "NextButton"):
		return
	if restart:
		var reopened := await at(BUNKER)
		if reopened == null or not require_that(Last100RunState.day == 1 and Last100RunState.has_built_room("room.workshop") and Last100RunState.has_extinguisher_item() and materials() == [0, 2, 3], "Cold Continue lost the earned workshop, gear or materials"):
			return
		if not require_that(FileAccess.get_sha256(Last100RunState.SAVE_PATH) == before, "Cold Continue changed the save"):
			return
		await incident_and_raid(reopened)
		return

	var crew := await at(CREW)
	if crew == null:
		return
	var picker := crew.find_child("LeaderPicker", true, false) as OptionButton
	if not require_that(picker != null and picker.item_count > 1, "Founder picker unavailable"):
		return
	picker.select(1)
	picker.item_selected.emit(1)
	if not press(crew, "NextButton"):
		return
	var bunker := await at(BUNKER)
	if bunker == null or not require_that(Last100RunState.get_crew_roster().size() >= 4 and Last100RunState.flags.get(Last100RunState.FOUNDING_POLICY_FLAG, {}).get("status") == "committed" and materials() == [0, 0, 0], "Fresh crew did not found a material-free bunker"):
		return
	print("CHECK founded crew=", Last100RunState.get_crew_roster().size(), " policy=", Last100RunState.flags[Last100RunState.FOUNDING_POLICY_FLAG])
	for run in range(4):
		if not press(bunker, "RuinCrawlButton"):
			return
		var ruin := await at(RUIN)
		if ruin == null:
			return
		for action in ["EnterButton", "EnterButton", "EnterButton", "SkipButton", "EnterButton", "EnterButton"]:
			if not press(ruin, action):
				return
			await process_frame
		if not require_that(int(ruin.get("_last_result").get("score", -1)) == 80, "Ruin did not earn score 80") or not press(ruin, "CloseButton"):
			return
		bunker = await at(BUNKER)
		if bunker == null:
			return
	if not require_that(materials() == [4, 4, 8], "Ruin inputs did not earn the expected materials") or not press(bunker, "ExpandButton"):
		return
	var expand := await at(EXPAND)
	if expand == null:
		return
	var workshop: Button
	for entry in expand.room_column.get_children():
		if entry is Button and entry.get_meta("room_id", "") == "room.workshop":
			workshop = entry
	if not require_that(workshop != null, "Workshop not listed by Expand"):
		return
	workshop.pressed.emit()
	if not press(expand, "ConfirmBuild") or not require_that(Last100RunState.has_built_room("room.workshop") and materials() == [1, 2, 4], "Workshop did not charge 3 / 2 / 4") or not press(expand, "ContinueButton"):
		return
	bunker = await at(BUNKER)
	if bunker == null or not press(bunker, "LootButton"):
		return
	var bag := await at(BAG)
	if bag == null or not require_that(not Last100RunState.has_extinguisher_item(), "Unexpected free extinguisher") or not press(bag, "CraftExtinguisher"):
		return
	if not require_that(Last100RunState.has_extinguisher_item() and materials() == [0, 2, 3], "Craft did not debit precisely the earned ingredients") or not press(bag, "CloseButton"):
		return
	bunker = await at(BUNKER)
	if bunker != null:
		print("PASS fresh menu, committed founding, four played Ruins, paid Workshop and crafted extinguisher")
		quit(0)

func incident_and_raid(bunker: Node) -> void:
	if not press(bunker, "MoreActionsButton") or not press(bunker, "WaterTreatmentButton"):
		return
	var water_panel: CanvasLayer
	for child in bunker.get_children():
		if child.get_script() == preload("res://scripts/ventilation_view.gd") and child.get("_resource") == "water":
			water_panel = child
	if not require_that(water_panel != null and water_panel._screen.is_visible_in_tree() and water_panel._operator.item_count > 1, "Water panel operator controls missing"):
		return
	var operator_id: String = str(water_panel._operator.get_item_metadata(1))
	water_panel._operator.select(1)
	water_panel._operator.item_selected.emit(1)
	if not require_that(not operator_id.is_empty() and Last100RunState.water_treatment_state().operatorId == operator_id, "Water position did not save") or not press(water_panel, "Back"):
		return
	var hud := bunker.get_node("HUD")
	for step in range(5):
		var next := Last100HudBinder.find_time_button(hud._mounted_shell(), "SpeedButton")
		if not require_that(next != null and not next.disabled and next.is_visible_in_tree() and next.text == "Next day", "Missing normal Next day HUD action"):
			return
		next.pressed.emit()
		await process_frame
		await process_frame
		var pump: Dictionary = Last100RunState.room_devices.devices["device.water-pumps"]
		var water := Last100RunState.water_treatment_state()
		var receipt: Dictionary = water.get("lastDay", {})
		var happened: bool = pump.onFire
		if not require_that(Last100RunState.day == 2 + step and int(pump.maintenance) == 84 - 16 * step and happened == (step == 4), "Wrong day, maintenance or pump ignition: %s %s" % [Last100RunState.day, pump]):
			return
		if not require_that(receipt.get("operatorId") == operator_id and receipt.get("waterProduced") == 8 and receipt.get("powerSpent") == 2, "Productive shift did not record actual water and power: %s" % receipt):
			return
		if Last100RunState.day == 4 and not await trade_on_radio(bunker):
			return
		if Last100RunState.day >= 5:
			var day_report: Dictionary = Last100RunState.ventilation_state().get("lastDay", {})
			var expected_delivery := {"food": 4, "day": 5} if Last100RunState.day == 5 else {}
			if not require_that(day_report.get("radioDelivery", {}) == expected_delivery, "Radio must deliver exactly once on day 5"):
				return
		print("CHECK day=", Last100RunState.day, " condition=", pump.maintenance, " water=", receipt.waterProduced, " power=", receipt.powerSpent, " fire=", happened)
	if not require_that(Last100RunState.load_from_disk() and Last100RunState.has_room_fire(), "Naturally ignited fire must persist"):
		return
	if not press(bunker, "IncidentButton"):
		return
	var incident := await at("res://scenes/event_decision.tscn")
	if incident == null:
		return
	var extinguisher_choice: Button
	for button in incident._choice_buttons:
		if button.get_meta("incident_choice_id", "") == "extinguish-item":
			extinguisher_choice = button
	if not require_that(extinguisher_choice != null and not extinguisher_choice.disabled, "Crafted extinguisher option unavailable"):
		return
	extinguisher_choice.pressed.emit()
	if not require_that(not Last100RunState.has_room_fire() and not Last100RunState.has_extinguisher_item(), "Incident must put out fire and consume the crafted extinguisher") or not press(incident, "ContinueButton"):
		return
	bunker = await at(BUNKER)
	if bunker == null or not press(bunker.get_node("FlowChrome"), "NextButton"):
		return
	var attack := await at("res://scenes/attack_interstitial.tscn")
	if attack == null or not press(attack, "RaidHoldButton"):
		return
	var raid := await at("res://scenes/raid_hold.tscn")
	if raid == null:
		return
	var id: String = raid._run_id
	var actions := {1: "HoldFireButton", 2: "ReinforceButton", 3: "TurretButton"}
	for round_number in range(5):
		var pressure: int = Last100RaidHoldRules.current_wave(raid._state).pressure
		if not press(raid, actions[pressure]):
			return
		await process_frame
	if not require_that(raid._last_result.get("resultDigest") == "373d573a" and Last100RunState.get_raid_receipt(id).get("status") == "local_applied", "Defensive result was not confirmed") or not press(raid, "CloseButton"):
		return
	bunker = await at(BUNKER)
	if bunker != null and require_that(Last100RunState.load_from_disk() and Last100RunState.get_raid_receipt(id).get("status") == "local_applied" and not Last100RunState.has_extinguisher_item() and not Last100RunState.has_room_fire(), "Completed incident or defense was lost on disk"):
		if not await check_radio_receipt(bunker):
			return
		print("PASS same crew: naturally ignited pump fire, UI spent earned extinguisher, five raid inputs, persisted 373d573a, Bunker return")
		quit(0)


func open_radio(bunker: Node) -> CanvasLayer:
	var actions := bunker.get_node("ScavengeDemo")
	var button := actions.find_child("RadioButton", true, false) as Button
	if not require_that(button != null, "The offline bunker must offer a Radio button"):
		return null
	if not button.is_visible_in_tree() and not press(actions, "MoreActionsButton"):
		return null
	var scroll := actions.get("_extra_scroll") as ScrollContainer
	scroll.ensure_control_visible(button)
	await process_frame
	if not press(actions, "RadioButton"):
		return null
	var radio := bunker.get_node_or_null("OfflineRadio") as CanvasLayer
	if not require_that(radio != null and radio.get_node("Screen").visible, "The Radio button must open its offline panel"):
		return null
	return radio


func trade_on_radio(bunker: Node) -> bool:
	var before := Last100RunState.offline_radio_state()
	if not require_that(before.phase == "call" and before.blocker == "", "Radio call must become available naturally on day 4"):
		return false
	var radio := await open_radio(bunker)
	if radio == null or not press(radio, "ChoiceQuietCall"):
		return false
	var contact := Last100RunState.offline_radio_state()
	if not require_that(contact.phase == "deal" and contact.callChoice == "quiet-call" and contact.power == before.power - 1, "Quiet call must cost one power") or not press(radio, "ChoiceTrade"):
		return false
	var trade := Last100RunState.offline_radio_state()
	if not require_that(trade.phase == "waiting" and trade.dealChoice == "trade" and trade.dueDay == 5 and trade.water == before.water - 4 and trade.food == before.food, "Trade must cost four water and promise food for the following day"):
		return false
	return press(radio, "BackButton")


func check_radio_receipt(bunker: Node) -> bool:
	var saved := FileAccess.get_sha256(Last100RunState.SAVE_PATH)
	var state := Last100RunState.offline_radio_state()
	if not require_that(state.phase == "delivered" and state.callChoice == "quiet-call" and state.dealChoice == "trade" and state.deliveredDay == 5, "Radio history must survive the subsequent fire and defense"):
		return false
	var radio := await open_radio(bunker)
	if radio == null:
		return false
	for pair in [["ReceiptDayValue", "5"], ["ReceiptReceivedValue", "+4 food"], ["ReceiptPaymentValue", "−4 water"]]:
		var label := radio.find_child(pair[0], true, false) as Label
		if not require_that(label != null and label.is_visible_in_tree() and label.text == pair[1], "Radio must show the saved %s receipt" % pair[0]):
			return false
	if not press(radio, "BackButton") or not require_that(FileAccess.get_sha256(Last100RunState.SAVE_PATH) == saved, "Reopening the saved radio receipt must not change the save"):
		return false
	print("PASS same crew: earned day-4 quiet trade, one day-5 delivery, receipt survived fire and defense")
	return true
