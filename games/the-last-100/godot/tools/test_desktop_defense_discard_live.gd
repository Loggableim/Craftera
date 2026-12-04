extends SceneTree
## Isolated persistent host and empty Godot profile only.
const OUTBOX := "user://desktop_defense_outbox.json"
const WAITING := "user://desktop_defense_waiting.json"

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

func _run() -> void:
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(WAITING) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty Godot profile.")
		return
	var controller := Last100HostSidecarClient.new()
	root.add_child(controller)
	if not await _until(func(): return controller.connected and controller.last_snapshot.get("defense", {}).get("persistent") == true and not controller._busy):
		_fail("Isolated persistent defense host unavailable.")
		return
	var before: Dictionary = controller.last_snapshot.duplicate(true)
	if before.defense.pending != null or not before.get("sessionEpoch") is String:
		_fail("Fixture requires a fresh host with no pending wave and an epoch.")
		return
	controller.post_command("save-checkpoint", {"name":"discard-before-wave"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Pre-wave checkpoint failed.")
		return
	var scene = load("res://scenes/raid_hold.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return scene._desktop_phase == "playing" and FileAccess.file_exists(OUTBOX)):
		_fail("Initial defense was not started.")
		return
	controller.post_command("restore-checkpoint", {"name":"discard-before-wave"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Pre-wave restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	scene._on_sidecar_snapshot(restored)
	var discard := scene.find_child("DiscardDefenseRequest", true, false) as Button
	var confirm := scene.find_child("ConfirmDiscardDefense", true, false) as ConfirmationDialog
	if discard == null or confirm == null or discard.disabled or not discard.visible:
		_fail("Restored stale outbox does not offer discard.")
		return
	discard.pressed.emit()
	await process_frame
	if not confirm.visible or not FileAccess.file_exists(OUTBOX):
		_fail("Discard must require confirmation.")
		return
	confirm.confirmed.emit()
	if not await _until(func(): return scene._desktop_phase == "ready" and FileAccess.file_exists(WAITING) and not FileAccess.file_exists(OUTBOX)):
		_fail("Discard did not refresh into the ready state.")
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect state after discard.")
		return
	var after: Dictionary = controller.last_snapshot
	if after.stateHash != restored.stateHash or after.tick != restored.tick or after.commandCount != restored.commandCount or after.defense != restored.defense:
		_fail("Discard/refresh must not start a wave or mutate the bunker.")
		return
	scene.queue_free()
	await process_frame
	scene = load("res://scenes/raid_hold.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return scene._desktop_phase == "ready"):
		_fail("Waiting marker did not survive reopening.")
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not inspect state after reopening.")
		return
	if controller.last_snapshot.stateHash != restored.stateHash or controller.last_snapshot.commandCount != restored.commandCount or controller.last_snapshot.defense.pending != null:
		_fail("Reopening must not start a wave.")
		return
	(scene.get("victory_button") as Button).pressed.emit()
	if not await _until(func(): return scene._desktop_phase == "playing"):
		_fail("Explicit new start was not confirmed.")
		return
	var final: Dictionary = scene._sidecar.last_snapshot
	if final.sessionEpoch != restored.sessionEpoch or final.defense.pending == null or final.commandCount != restored.commandCount + 1:
		_fail("New wave must start only after explicit action on the current epoch.")
		return
	print("PASS real defense discard: confirmation, fresh GET, persisted waiting/reopen, explicit new wave.")
	quit(0)
