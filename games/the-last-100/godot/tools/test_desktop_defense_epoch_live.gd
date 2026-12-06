extends SceneTree
## Run only against an isolated persistent host and empty Godot profile.
const OUTBOX := "user://desktop_defense_outbox.json"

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
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty Godot profile.")
		return
	var controller := Last100HostSidecarClient.new()
	root.add_child(controller)
	if not await _until(func(): return controller.connected and controller.last_snapshot.get("defense", {}).get("persistent") == true and not controller._busy):
		_fail("Isolated persistent defense host unavailable.")
		return
	var before: Dictionary = controller.last_snapshot.duplicate(true)
	if not before.get("sessionEpoch") is String or before.defense.pending != null:
		_fail("Fixture needs an epoch and no open wave.")
		return
	controller.post_command("save-checkpoint", {"name":"defense-before-start"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Pre-start checkpoint failed.")
		return
	var scene = load("res://scenes/raid_hold.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return scene._desktop_phase == "playing"):
		_fail("Initial defense did not start: " + str(scene._desktop_phase))
		return
	var old_start: Dictionary = {"requestId":scene._desktop_request_id, "expectedBunkerId":before.bunkerId, "expectedSessionEpoch":before.sessionEpoch}
	controller.post_command("restore-checkpoint", {"name":"defense-before-start"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Pre-start restore failed.")
		return
	var restored: Dictionary = controller.last_snapshot.duplicate(true)
	if restored.bunkerId != before.bunkerId or restored.sessionEpoch == before.sessionEpoch or restored.stateHash != before.stateHash:
		_fail("Pre-start restore did not retain bunker/hash and rotate epoch.")
		return
	scene._on_sidecar_snapshot(restored)
	scene._retry_desktop()
	if scene._desktop_phase != "error" or not FileAccess.file_exists(OUTBOX):
		_fail("The old started wave must lock with its outbox preserved.")
		return
	var rejected := {"message":""}
	controller.command_failed.connect(func(message): rejected.message = message)
	controller.post_command("start-defense", old_start)
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Old start was not rejected: " + rejected.message)
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not check rejected start.")
		return
	var checked: Dictionary = controller.last_snapshot
	if checked.stateHash != restored.stateHash or checked.tick != restored.tick or checked.commandCount != restored.commandCount or checked.materials != restored.materials or checked.defense != restored.defense:
		_fail("Rejected old start changed restored host state.")
		return
	# Test-only explicit discard in this isolated profile allows a new visit;
	# the real player path remains governed by the product UI.
	scene.queue_free()
	await process_frame
	DirAccess.remove_absolute(ProjectSettings.globalize_path(OUTBOX))
	scene = load("res://scenes/raid_hold.tscn").instantiate()
	root.add_child(scene)
	if not await _until(func(): return scene._desktop_phase == "playing"):
		_fail("Deliberately reopened fresh defense did not start.")
		return
	var fresh_client: Last100HostSidecarClient = scene._sidecar
	var active: Dictionary = fresh_client.last_snapshot.duplicate(true)
	if active.sessionEpoch != restored.sessionEpoch:
		_fail("Fresh wave did not use restored epoch.")
		return
	controller.post_command("save-checkpoint", {"name":"defense-before-finish"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Pre-finish checkpoint failed.")
		return
	# Suppress only the UI callback so the actual finish commits while its
	# outbox remains pending, as with a lost response.
	fresh_client.snapshot_received.disconnect(scene._on_sidecar_snapshot)
	for action in ["place_turret","reinforce","hold_fire","place_turret","reinforce"]:
		scene._submit_choice(action)
	var old_finish := {"waveId":scene._desktop_wave_id,"inputs":scene._desktop_outbox.inputs.duplicate(true),"expectedBunkerId":active.bunkerId,"expectedSessionEpoch":active.sessionEpoch}
	if old_finish.inputs.size() != 5:
		_fail("Defense UI did not persist five actions.")
		return
	if not await _until(func(): return not fresh_client._busy and fresh_client.last_snapshot.get("command", {}).get("type") == "finish-defense"):
		_fail("Real finish did not settle.")
		return
	controller.post_command("restore-checkpoint", {"name":"defense-before-finish"})
	if not await _until(func(): return not controller._busy and controller.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Pre-finish restore failed.")
		return
	var restored_wave: Dictionary = controller.last_snapshot.duplicate(true)
	if restored_wave.bunkerId != active.bunkerId or restored_wave.sessionEpoch == active.sessionEpoch or restored_wave.defense.pending.waveId != old_finish.waveId:
		_fail("Pre-finish restore must keep same wave/bunker with a new epoch.")
		return
	scene._on_sidecar_snapshot(restored_wave)
	scene._retry_desktop()
	if scene._desktop_phase != "error" or not FileAccess.file_exists(OUTBOX):
		_fail("Pending old finish must remain locked and unconfirmed.")
		return
	rejected.message = ""
	controller.post_command("finish-defense", old_finish)
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Old finish was not rejected: " + rejected.message)
		return
	controller.refresh_snapshot()
	if not await _until(func(): return not controller._busy and not controller.last_snapshot.has("command")):
		_fail("Could not check rejected finish.")
		return
	checked = controller.last_snapshot
	if checked.stateHash != restored_wave.stateHash or checked.tick != restored_wave.tick or checked.commandCount != restored_wave.commandCount or checked.materials != restored_wave.materials or checked.defense != restored_wave.defense:
		_fail("Rejected old finish changed restored host state.")
		return
	print("PASS real defense: restore before start and finish, stale requests rejected unchanged, old UI locked, deliberate new visit.")
	quit(0)
