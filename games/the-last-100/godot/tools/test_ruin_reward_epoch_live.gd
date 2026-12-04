extends SceneTree

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 20000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())

func _press_enter(scene: Node) -> bool:
	var button := scene.get_node("Margin/Column/ActionRow/EnterButton") as Button
	if not button.visible or button.disabled:
		return false
	button.pressed.emit()
	return true

func _run() -> void:
	root.gui_embed_subwindows = true
	var scene = load("res://scenes/ruin_crawl.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return not scene._reward_initial_pending and scene._reward_binding.get("valid") == true and not scene._sidecar._busy):
		_fail("Initial ruin snapshot was not received.")
		return
	var before: Dictionary = scene._sidecar.last_snapshot.duplicate(true)
	var old_epoch: String = str(before.get("sessionEpoch", ""))
	if old_epoch.is_empty() or scene._reward_binding.get("sessionEpoch") != old_epoch:
		_fail("The active ruin round must bind the initial modern epoch.")
		return
	var controller := Last100HostSidecarClient.new()
	controller.fetch_snapshot_on_ready = false
	root.add_child(controller)
	controller.base_url = scene._sidecar.base_url
	var slot := "ruin-live-" + str(int(Time.get_unix_time_from_system()))
	controller.post_command("save-checkpoint", {"name":slot})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command",{}).get("type") == "save-checkpoint"):
		_fail("Could not save the initial checkpoint.")
		return
	if not _press_enter(scene) or int(scene._state.get("step",0)) != 1:
		_fail("The first actual ruin action did not advance one site.")
		return
	controller.post_command("restore-checkpoint", {"name":slot})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command",{}).get("type") == "restore-checkpoint"):
		_fail("Could not restore the checkpoint during the active round.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.get("bunkerId") != before.get("bunkerId") or restored.get("stateHash") != before.get("stateHash") or restored.get("sessionEpoch") == old_epoch:
		_fail("Restore must keep bunker and kernel hash but change epoch.")
		return
	var rejected := {"message":""}
	scene._sidecar.command_failed.connect(func(message): rejected.message = message)
	while not scene._finished:
		if not _press_enter(scene):
			_fail("Ruin enter button became unreachable before completion.")
			return
		await process_frame
	if not await _until(func(): return not scene._kernel_post_pending and rejected.message != ""):
		_fail("Old ruin reward did not receive a terminal host rejection.")
		return
	if not rejected.message.contains("[session-epoch-mismatch]") or Last100ScavengeDemoState.last_applied_to_kernel or not scene._bunker_delivery_unconfirmed or not scene.reward_label.text.to_lower().contains("unconfirmed") or scene.reward_label.text.contains("Applied to bunker"):
		_fail("Stale ruin reward was not visibly unconfirmed.")
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not read the restored bunker after stale reward.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.get("stateHash") != restored.get("stateHash") or checked.get("commandCount") != restored.get("commandCount") or checked.get("materials") != restored.get("materials"):
		_fail("Rejected old ruin reward changed state or materials.")
		return
	scene.queue_free()
	await process_frame
	scene = load("res://scenes/ruin_crawl.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return not scene._reward_initial_pending and scene._reward_binding.get("sessionEpoch") == restored.get("sessionEpoch")):
		_fail("A fresh ruin round did not bind the restored epoch.")
		return
	while not scene._finished:
		if not _press_enter(scene):
			_fail("Fresh ruin enter action was not available.")
			return
		await process_frame
	if not await _until(func(): return not scene._kernel_post_pending):
		_fail("Fresh ruin reward did not settle.")
		return
	var granted: Dictionary = scene._sidecar.last_snapshot
	if not Last100ScavengeDemoState.last_applied_to_kernel or scene._bunker_delivery_unconfirmed or granted.get("sessionEpoch") != restored.get("sessionEpoch") or granted.get("command",{}).get("type") != "minigame-reward":
		_fail("Fresh ruin reward was not confirmed by the restored host.")
		return
	var detail: Dictionary = granted.command.get("detail",{})
	if detail.get("minigameId") != "minigame.ruin-crawl" or detail.get("score") != scene._last_result.get("score") or detail.get("appliedToKernel") != true or not detail.get("rewards") is Dictionary:
		_fail("Fresh reward does not match the actual played ruin round.")
		return
	print("PASS live ruin: same bunker restore rejected old reward unchanged; fresh played round confirmed, score %d, rewards %s." % [int(detail.score), JSON.stringify(detail.rewards)])
	scene.queue_free()
	controller.queue_free()
	await process_frame
	quit(0)
