extends SceneTree
## Run headless against a fresh checkpoint-enabled localhost sidecar and user profile.


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	if OS.get_environment("LAST100_SIDECAR_URL").is_empty() or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile and sidecar URL.")
		return
	var scene := preload("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge := scene.get_node("HostReportStub")
	var row := bridge.get_node("CheckpointRow") as HBoxContainer
	var name_field := row.get_node("CheckpointName") as LineEdit
	var save_button := row.get_node("SaveCheckpoint") as Button
	var restore_button := row.get_node("RestoreCheckpoint") as Button
	var hud := scene.get_node("HUD")
	var confirm := bridge.get_node("ConfirmRestore") as ConfirmationDialog
	var client := bridge.get_node("HostSidecarClient") as Last100HostSidecarClient
	var storage := scene.get_node("BunkerShell/Rooms/room.storage")
	var storage_rim := storage.get_node(Last100BunkerBayState.RIM_NODE_NAME) as CSGBox3D
	create_timer(15.0).timeout.connect(func(): _fail("Desktop checkpoint action timed out (connected=%s, busy=%s, bridge=%s)." % [client.connected, client._busy, bridge.bridge_label.text]))
	if not client.connected:
		await client.snapshot_received
	if not row.is_visible_in_tree() or not save_button.disabled or not restore_button.disabled:
		_fail("Checkpoint controls should be visible for the desktop host and need a name.")
		return
	print("PASS: checkpoint host connected.")
	var advance_button := Last100HudBinder.find_time_button(hud._mounted_shell(), "SpeedButton")
	if advance_button == null or not advance_button.is_visible_in_tree() or advance_button.disabled:
		_fail("Checkpoint replay must use the visible HUD step control.")
		return
	var slots_button := name_field.get_node_or_null("CheckpointSlotsButton") as Button
	var slots_dialog := bridge.get_node_or_null("CheckpointSlotsDialog") as AcceptDialog
	if slots_button == null or slots_dialog == null:
		_fail("Saved checkpoints must have a visible list control.")
		return
	await process_frame
	if not slots_button.is_visible_in_tree() or not root.get_visible_rect().encloses(slots_button.get_global_rect()) or slots_button.get_global_rect().intersects((bridge.get_node("WorkButton") as Button).get_global_rect()):
		_fail("Saved checkpoint control must remain reachable in the small viewport.")
		return
	slots_button.pressed.emit()
	if not slots_dialog.visible:
		_fail("Checkpoint list did not open.")
		return
	var slots_list := slots_dialog.get_node("Fields/Slots") as ItemList
	var slots_status := slots_dialog.get_node("Fields/Status") as Label
	await client.snapshot_received
	print("PASS: checkpoint list refreshed.")
	if not slots_dialog.visible or slots_list.item_count != 0 or not slots_status.text.contains("No saved checkpoints"):
		_fail("An empty list must explain that there are no saved checkpoints.")
		return
	if not root.get_visible_rect().encloses(Rect2(Vector2(slots_dialog.position), Vector2(slots_dialog.size))):
		_fail("Checkpoint list dialog must fit the small viewport: %s vs %s" % [Rect2(Vector2(slots_dialog.position), Vector2(slots_dialog.size)), root.get_visible_rect()])
		return
	bridge._update_checkpoint_slots({"manualCheckpoints": true})
	if not slots_status.text.contains("unavailable"):
		_fail("An older host must explain that checkpoint listing is unavailable.")
		return
	bridge._update_checkpoint_slots({"checkpointSlots": null})
	if not slots_status.text.contains("unavailable") or not (slots_dialog.get_node("Fields/RestoreSelected") as Button).disabled:
		_fail("An unavailable listing must not offer a stale selection.")
		return
	bridge._update_checkpoint_slots(client.last_snapshot)
	slots_dialog.hide()
	var hint := name_field.get_node_or_null("CheckpointHint") as Label
	name_field.release_focus()
	await process_frame
	if hint == null or hint.is_visible_in_tree():
		_fail("An idle checkpoint field must not cover the bunker with naming rules.")
		return
	name_field.grab_focus()
	await process_frame
	if not name_field.has_focus():
		_fail("Checkpoint name must accept keyboard focus in the small viewport.")
		return
	if hint == null or not hint.is_visible_in_tree() or not hint.text.contains("A–Z"):
		_fail("Checkpoint naming rules must be visible beside the field.")
		return
	await process_frame
	var hint_rect := hint.get_global_rect()
	var work_rect := (bridge.get_node("WorkButton") as Button).get_global_rect()
	var scale := float(root.size.y) / root.get_visible_rect().size.y
	if not root.get_visible_rect().encloses(hint_rect) or hint_rect.intersects(work_rect) or hint.get_theme_font_size("font_size") * scale < 13.0 or hint.get_line_count() * hint.get_line_height() > hint.size.y:
		_fail("Checkpoint rules overlap work or leave the small viewport: %s vs %s" % [hint_rect, work_rect])
		return
	for bad in ["   ", "-start", "two words", "name!", "é", "a".repeat(33)]:
		name_field.text = bad
		name_field.text_changed.emit(bad)
		if not save_button.disabled or not restore_button.disabled:
			_fail("Invalid checkpoint name enabled actions: %s" % bad)
			return
		if not hint.is_visible_in_tree() or (not bad.strip_edges().is_empty() and not hint.text.begins_with("Invalid:")):
			_fail("Invalid checkpoint name needs visible feedback.")
			return
		await process_frame
		if hint.get_line_count() * hint.get_line_height() > hint.size.y:
			_fail("Checkpoint feedback is clipped at 800x450.")
			return
	for good in [" A ", "0", "A-b_1", "a".repeat(32)]:
		name_field.text = good
		name_field.text_changed.emit(good)
		if save_button.disabled or restore_button.disabled or hint.is_visible_in_tree():
			_fail("A valid name must enable actions and hide the rules: %s" % good)
			return
	save_button.grab_focus()
	await process_frame
	if not save_button.has_focus():
		_fail("A valid name must allow keyboard focus on Save.")
		return
	restore_button.grab_focus()
	await process_frame
	if not restore_button.has_focus():
		_fail("A valid name must allow keyboard focus on Restore.")
		return
	name_field.grab_focus()
	if not name_field.has_focus():
		_fail("Keyboard focus must return to the name field.")
		return
	print("PASS: name rules and keyboard focus at 800x450.")
	if OS.get_environment("LAST100_EXISTING_SLOT") == "1":
		name_field.text = "  MORNING  "
		name_field.text_changed.emit(name_field.text)
		restore_button.pressed.emit()
		confirm.get_ok_button().pressed.emit()
		var old_slot: Dictionary = await client.snapshot_received
		if old_slot.get("feedback") != 'Restored checkpoint "morning"':
			_fail("A pre-existing lowercase slot must restore through a padded uppercase name.")
			return
		print("PASS: existing morning slot restored with surrounding spaces and uppercase after reconnect; hash=", old_slot.get("stateHash"))
		quit(0)
		return
	var midpoint: String = client.last_snapshot["stateHash"]
	name_field.text = " Morning "
	name_field.text_changed.emit(name_field.text)
	save_button.pressed.emit()
	if bridge._checkpoint_pending != "save-checkpoint":
		_fail("Save did not start: %s" % bridge.bridge_label.text)
		return
	if not save_button.disabled or not restore_button.disabled:
		_fail("Checkpoint actions must be disabled until the save receives a terminal response.")
		return
	save_button.pressed.emit() # Even a repeated signal must not queue a second save.
	if not client._queue.is_empty():
		_fail("A repeated save queued a duplicate checkpoint request.")
		return
	var saved: Dictionary = await client.snapshot_received
	if saved.get("feedback") != 'Saved checkpoint "morning"' or saved.get("stateHash") != midpoint:
		_fail("Save should confirm the named slot and preserve the current hash.")
		return
	if save_button.disabled or restore_button.disabled:
		_fail("Checkpoint actions did not recover after confirmation.")
		return
	slots_button.pressed.emit()
	await client.snapshot_received
	if not slots_dialog.visible or slots_list.item_count != 1 or slots_list.get_item_text(0) != "morning":
		_fail("The saved slot must be selectable after reopening the list.")
		return
	slots_list.select(0)
	slots_list.item_selected.emit(0)
	(slots_dialog.get_node("Fields/RestoreSelected") as Button).pressed.emit()
	if not confirm.visible or not confirm.dialog_text.contains('"morning"'):
		_fail("Selecting a slot must open the existing restore confirmation.")
		return
	confirm.hide()
	name_field.text = "missing-slot"
	name_field.text_changed.emit(name_field.text)
	restore_button.pressed.emit()
	confirm.get_ok_button().pressed.emit()
	var rejected: String = await client.command_failed
	if not rejected.contains("checkpoint-not-found") or restore_button.disabled or client.last_snapshot.get("stateHash") != midpoint:
		_fail("A missing checkpoint must leave the state intact and restore controls.")
		return
	name_field.text = "Morning"
	name_field.text_changed.emit(name_field.text)
	var expanded := await _advance_and_build_storage(client, advance_button)
	if not expanded.get("builtRoomIds", []).has("room.storage") \
			or storage_rim.visible or expanded.get("stateHash") == midpoint \
			or expanded.get("tick") != saved["tick"] + 1:
		_fail("Storage should look built after the host confirms construction.")
		return
	slots_button.pressed.emit()
	await client.snapshot_received
	slots_list.select(0)
	slots_list.item_selected.emit(0)
	(slots_dialog.get_node("Fields/RestoreSelected") as Button).pressed.emit()
	if not confirm.visible or client.last_snapshot["stateHash"] != expanded["stateHash"]:
		_fail("Restore should ask for confirmation before replacing the current host state.")
		return
	confirm.get_ok_button().pressed.emit()
	if not save_button.disabled or not restore_button.disabled:
		_fail("Checkpoint controls must stay disabled while restoring.")
		return
	var restored: Dictionary = await client.snapshot_received
	if restored.get("feedback") != 'Restored checkpoint "morning"' or restored.get("stateHash") != midpoint:
		_fail("Restore should load the saved host state and refresh the desktop snapshot.")
		return
	if not storage_rim.visible:
		_fail("Restoring to a checkpoint before construction should show storage as unbuilt.")
		return
	var replayed := await _advance_and_build_storage(client, advance_button)
	if replayed.get("stateHash") != expanded["stateHash"] \
			or replayed.get("tick") != expanded["tick"] \
			or replayed.get("materials") != expanded["materials"] \
			or replayed.get("builtRoomIds") != expanded["builtRoomIds"] \
			or storage_rim.visible:
		_fail("Identical actions after restore should reproduce the host hash, materials and visible storage bay.")
		return
	print("PASS: bunker checkpoint restores %s and replays to %s with identical materials and visible storage." \
		% [midpoint, replayed["stateHash"]])
	if not await _assign_work(bridge, client):
		return
	if not await _teach_electrical(bridge, client):
		return
	quit(0)


func _advance_and_build_storage(client: Last100HostSidecarClient, advance_button: Button) -> Dictionary:
	client.set_paused(false)
	await client.snapshot_received
	advance_button.pressed.emit()
	await client.snapshot_received
	for _crawl in range(8):
		client.apply_minigame_reward("minigame.ruin-crawl", 100)
		await client.snapshot_received
	client.expand_spend("room.storage")
	return await client.snapshot_received


func _assign_work(bridge: Node, client: Last100HostSidecarClient) -> bool:
	var button := bridge.get_node_or_null("WorkButton") as Button
	if not button or not button.is_visible_in_tree() or button.disabled:
		_fail("A live desktop bunker should expose the work controls.")
		return false
	button.pressed.emit()
	var dialog := bridge.get_node("WorkDialog") as ConfirmationDialog
	var residents := dialog.get_node("Fields/Resident") as OptionButton
	var jobs := dialog.get_node("Fields/Job") as OptionButton
	var status := dialog.get_node("Fields/Status") as Label
	var resident_index := _index_for(residents, "e5")
	var job_index := _index_for(jobs, "job.circulate-air")
	if not dialog.visible or resident_index < 0 or job_index < 0:
		_fail("Work should offer a resident and a built-room job from the host.")
		return false
	residents.select(resident_index)
	jobs.select(job_index)
	var before: String = client.last_snapshot["stateHash"]
	dialog.get_ok_button().pressed.emit()
	var assigned: Dictionary = await client.snapshot_received
	if assigned.get("stateHash") == before or not status.text.contains("Assigned: Circulate air") \
			or not residents.get_item_text(resident_index).contains("Circulate air"):
		_fail("The work dialog should show the confirmed kernel assignment.")
		return false
	residents.select(_index_for(residents, "e6"))
	dialog.get_ok_button().pressed.emit()
	await client.command_failed
	if not status.text.contains("[post-full]") or dialog.get_ok_button().disabled \
			or client.last_snapshot.get("stateHash") != assigned.get("stateHash"):
		_fail("An occupied job should show the host rejection and leave the assignment unchanged.")
		return false
	print("PASS: bunker work controls assigned the ventilation job with confirmed host feedback.")
	return true


func _index_for(options: OptionButton, id: String) -> int:
	for index in options.item_count:
		if options.get_item_metadata(index) == id:
			return index
	return -1


func _teach_electrical(bridge: Node, client: Last100HostSidecarClient) -> bool:
	var work_dialog := bridge.get_node("WorkDialog") as ConfirmationDialog
	var teach_button := work_dialog.get_node_or_null("Fields/TeachElectrical") as Button
	if not teach_button or not teach_button.disabled:
		_fail("The work dialog should show why a lesson needs the classroom before construction.")
		return false
	work_dialog.hide()
	for _crawl in range(8):
		client.apply_minigame_reward("minigame.ruin-crawl", 100)
		await client.snapshot_received
	client.expand_spend("room.classroom")
	var before: Dictionary = await client.snapshot_received
	(bridge.get_node("WorkButton") as Button).pressed.emit()
	if teach_button.disabled:
		_fail("A built classroom and mixed crew should enable the Electrical lesson.")
		return false
	teach_button.pressed.emit()
	await process_frame
	var dialog := bridge.get_node("TrainingDialog") as ConfirmationDialog
	var teacher := dialog.get_node("Fields/Teacher") as OptionButton
	var learner := dialog.get_node("Fields/Learner") as OptionButton
	if not dialog.visible or teacher.item_count == 0 or learner.item_count == 0:
		_fail("The lesson dialog should offer eligible teachers and learners from the host.")
		return false
	var learner_id := str(learner.get_item_metadata(learner.selected))
	dialog.get_ok_button().pressed.emit()
	var after: Dictionary = await client.snapshot_received
	var last_lesson: Dictionary = after.get("lastLesson", {})
	var lesson_status := dialog.get_node("Fields/Status") as Label
	if after.get("tick") != before["tick"] + 8 or last_lesson.get("learnerId") != learner_id \
			or not lesson_status.text.contains(str(last_lesson.get("toBand", "")).capitalize()):
		_fail("The lesson should report the confirmed skill change and eight elapsed ticks.")
		return false
	print("PASS: visible Electrical lesson confirmed the new skill and elapsed simulation time.")
	return true


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
