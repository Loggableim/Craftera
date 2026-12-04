extends SceneTree
## Run under an isolated empty APPDATA profile; mock only the HTTP client.

const RAID := preload("res://scenes/raid_hold.tscn")

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type": type, "payload": payload.duplicate(true)})
	func refresh_snapshot() -> void:
		sent.append({"type": "snapshot"})


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if OS.get_environment("LAST100_DEFENSE_HTTP_TEST") == "1":
		await _run_http()
		return
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	Last100RunState.ensure_loaded()
	var before := {
		"materials": Last100RunState.get_materials(),
		"morale": Last100RunState.morale,
		"scar": Last100RunState.bunker_scar_level,
		"flags": Last100RunState.flags.duplicate(true),
	}
	var attack := (load("res://scenes/attack_interstitial.tscn") as PackedScene).instantiate()
	root.add_child(attack)
	var skip := attack.find_child("SkipButton", true, false) as Button
	var victory := attack.find_child("VictoryButton", true, false) as Button
	var loss := attack.find_child("GameOverButton", true, false) as Button
	if not skip.disabled or victory.visible or loss.visible:
		_fail("Desktop interstitial must disable local skip and hide outcome stubs.")
		return
	attack.call("skip_to_bunker")
	if bool(attack.get("_leaving")) or Last100RunState.get_materials() != before["materials"] \
			or Last100RunState.morale != before["morale"] or Last100RunState.bunker_scar_level != before["scar"] \
			or Last100RunState.flags != before["flags"]:
		_fail("Direct desktop skip must not mutate local raid state.")
		return
	attack.queue_free()
	await process_frame
	var scene := RAID.instantiate()
	root.add_child(scene)
	if not scene.has_method("_retry_desktop"):
		_fail("Desktop defense state machine is missing.")
		return
	var old_client := scene.get("_sidecar") as Node
	scene.remove_child(old_client)
	old_client.queue_free()
	var mock := MockSidecar.new()
	scene.add_child(mock)
	scene.set("_sidecar", mock)
	scene.set("_desktop_mode", true)
	scene.set("_desktop_phase", "connecting")
	var buttons := ["TurretButton", "ReinforceButton", "HoldFireButton"]
	var status := scene.find_child("Status", true, false) as Label
	var reward := scene.find_child("Reward", true, false) as Label
	var turret := scene.find_child("TurretButton", true, false) as Button
	var defense := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 100, "maxIntegrity": 100, "pending": null, "lastResult": null}
	scene.call("_on_sidecar_snapshot", {"defense": defense})
	if mock.sent.size() != 1 or mock.sent[0].get("type") != "start-defense":
		_fail("No pending wave must request authoritative start exactly once.")
		return
	var start_payload: Dictionary = mock.sent[0].get("payload", {})
	if str(start_payload.get("requestId", "")).strip_edges().is_empty():
		_fail("Start must use a stable, nonempty request ID.")
		return
	turret.pressed.emit()
	if int((scene.get("_state") as Dictionary).get("step", 0)) != 0:
		_fail("Choices must not advance before a confirmed wave.")
		return
	scene.call("_on_sidecar_command_failed", "start reply lost")
	scene.call("_retry_desktop")
	if mock.sent.size() != 2 or mock.sent[1].get("type") != "start-defense" or mock.sent[1].get("payload") != start_payload:
		_fail("Start retry must reuse the identical request ID.")
		return
	var waves := [{"pressure": 3}, {"pressure": 3}, {"pressure": 1}, {"pressure": 2}, {"pressure": 1}]
	defense["pending"] = {"waveId": "wave.test.1", "seed": "11", "board": {"waves": waves}}
	scene.call("_on_sidecar_snapshot", {"defense": defense, "command": {"type": "start-defense", "ok": true, "detail": {"waveId": "wave.test.1"}}})
	if str(scene.get("_desktop_phase")) != "playing" or str(scene.get("_desktop_wave_id")) != "wave.test.1" \
			or str((scene.get("_state") as Dictionary).get("seed", "")) != "11":
		_fail("Confirmed pending wave must enable its own seeded play.")
		return
	if int(Last100RaidHoldRules.current_wave(scene.get("_state"))["pressure"]) != 3:
		_fail("The supplied host board must determine the wave pressure.")
		return
	for i in range(5):
		var button := scene.find_child(buttons[i % buttons.size()], true, false) as Button
		if button.disabled:
			_fail("Five wave actions must be playable.")
			return
		button.pressed.emit()
	if mock.sent.size() != 3 or mock.sent[2].get("type") != "finish-defense":
		_fail("Fifth action must submit finish-defense rather than score loot.")
		return
	var submission: Dictionary = mock.sent[2]["payload"]
	if submission.get("waveId") != "wave.test.1" or not submission.get("inputs") is Array or submission["inputs"].size() != 5:
		_fail("Finish must contain the authoritative wave ID and all five inputs.")
		return
	if Last100RunState.get_materials() != before["materials"] or Last100RunState.morale != before["morale"] \
			or Last100RunState.bunker_scar_level != before["scar"] or Last100RunState.flags != before["flags"]:
		_fail("Desktop play must not apply local Android rewards or outcomes.")
		return
	var pending_text := status.text + " " + reward.text
	if str(scene.get("_desktop_phase")) == "confirmed" or pending_text.contains("appliedToKernel true"):
		_fail("An unconfirmed submission must not claim host success.")
		return
	scene.call("_on_sidecar_command_failed", "connection lost")
	if str(scene.get("_desktop_phase")) == "confirmed":
		_fail("A failed response cannot confirm the wave.")
		return
	scene.call("_retry_desktop")
	if mock.sent.size() != 4 or mock.sent[3].get("type") != "finish-defense" or mock.sent[3]["payload"] != submission:
		_fail("Retry must submit the identical wave and inputs, without score-loot command.")
		return
	var mismatch := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 70, "maxIntegrity": 100, "pending": null, "lastResult": {"waveId": "other", "score": 99, "blocked": true, "damage": 0, "integrityBefore": 100, "integrityAfter": 70}}
	scene.call("_on_sidecar_snapshot", {"defense": mismatch, "command": {"type": "finish-defense", "ok": true}})
	if str(scene.get("_desktop_phase")) == "confirmed":
		_fail("A different wave cannot confirm this result.")
		return
	scene.call("_retry_desktop")
	if mock.sent.back().get("payload") != submission:
		_fail("Retry after mismatched confirmation must preserve the transcript.")
		return
	var foreign_command := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 78, "maxIntegrity": 100, "pending": null, "lastResult": {"waveId": "wave.test.1", "score": 55, "damage": 22, "integrityAfter": 78}}
	scene.call("_on_sidecar_snapshot", {"defense": foreign_command, "command": {"type": "advance", "ok": true}})
	if str(scene.get("_desktop_phase")) == "confirmed":
		_fail("A different command must not confirm the submission.")
		return
	var incomplete := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 78, "maxIntegrity": 100, "pending": null, "lastResult": {"waveId": "wave.test.1", "score": 55}}
	scene.call("_on_sidecar_snapshot", {"defense": incomplete, "command": {"type": "finish-defense", "ok": true}})
	if str(scene.get("_desktop_phase")) == "confirmed":
		_fail("An incomplete host result cannot confirm the wave.")
		return
	scene.call("_retry_desktop")
	if mock.sent.back().get("payload") != submission:
		_fail("Retry after incomplete host result must preserve the transcript.")
		return
	var matched := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 78, "maxIntegrity": 100, "pending": null, "lastResult": {"waveId": "wave.test.1", "score": 55, "blocked": 2, "damage": 22, "integrityBefore": 100, "integrityAfter": 78}}
	scene.call("_on_sidecar_snapshot", {"defense": matched, "command": {"type": "finish-defense", "ok": true}})
	if str(scene.get("_desktop_phase")) != "confirmed":
		_fail("Only matching host confirmation should complete the raid.")
		return
	if not reward.text.contains("Blocked 2") or not reward.text.contains("100 → 78") or (scene.get("victory_button") as Button).tooltip_text.contains("stub"):
		_fail("Confirmed defense must show actual mitigation and integrity with a truthful next-action tooltip.")
		return
	var progress: Label = scene.get("progress_label")
	var action_row: Control = scene.get_node("Margin/Column/ActionRow")
	if not progress.visible or progress.text != "Decisions 5/5 · final score 55" or action_row.visible:
		_fail("Confirmed defense must show the host score and hide the previous wave actions.")
		return
	for sent in mock.sent:
		if sent.get("type") == "minigame-reward":
			_fail("Desktop defense must never post old score-loot command.")
			return
	# Opening an already pending wave must not send another start command.
	mock.sent.clear()
	scene.set("_desktop_phase", "connecting")
	var existing := {"bunkerId": "c1ccbbd5-2222-4c33-8444-555555555555", "persistent": true, "integrity": 80, "maxIntegrity": 100, "pending": {"waveId": "wave.existing", "seed": "21", "board": {"waves": waves}}, "lastResult": null}
	scene.call("_on_sidecar_snapshot", {"defense": existing})
	if not mock.sent.is_empty() or str(scene.get("_desktop_phase")) != "error":
		_fail("A pending wave without its outbox must not be replayed or restarted.")
		return
	scene.queue_free()
	await process_frame
	print("PASS: desktop authoritative start, pending board, inputs, retry and confirmation.")
	quit(0)


func _run_http() -> void:
	if FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated Godot profile.")
		return
	Last100RunState.ensure_loaded()
	var before := {"materials": Last100RunState.get_materials(), "morale": Last100RunState.morale, "scar": Last100RunState.bunker_scar_level}
	var scene := RAID.instantiate()
	root.add_child(scene)
	for i in range(100):
		if scene.get("_desktop_phase") in ["playing", "error"]:
			break
		await create_timer(0.1).timeout
	if str(scene.get("_desktop_phase")) != "playing":
		_fail("HTTP host did not start or provide a pending defense.")
		return
	var wave_id := str(scene.get("_desktop_wave_id"))
	for button_name in ["TurretButton", "ReinforceButton", "HoldFireButton", "TurretButton", "ReinforceButton"]:
		var button := scene.find_child(button_name, true, false) as Button
		if button.disabled:
			_fail("HTTP wave disabled a valid action.")
			return
		button.pressed.emit()
	for i in range(100):
		if scene.get("_desktop_phase") in ["confirmed", "error"]:
			break
		await create_timer(0.1).timeout
	if str(scene.get("_desktop_phase")) != "confirmed":
		_fail("HTTP finish was not confirmed by the host.")
		return
	var client: Last100HostSidecarClient = scene.get("_sidecar")
	var snapshot := client.last_snapshot
	var result: Dictionary = snapshot.get("defense", {}).get("lastResult", {})
	if result.get("waveId") != wave_id or not result.has("integrityAfter"):
		_fail("HTTP response did not confirm the requested wave.")
		return
	var actual_reward := scene.find_child("Reward", true, false) as Label
	var actual_next := scene.find_child("VictoryButton", true, false) as Button
	if not actual_reward.text.contains("Blocked %d" % int(result.blocked)) or not actual_reward.text.contains("%d → %d" % [int(result.integrityBefore), int(result.integrityAfter)]) or actual_next.tooltip_text.contains("stub"):
		_fail("Live host mitigation, integrity or next-action guidance is incorrect.")
		return
	if Last100RunState.get_materials() != before["materials"] or Last100RunState.morale != before["morale"] or Last100RunState.bunker_scar_level != before["scar"]:
		_fail("HTTP defense must not apply local Android outcomes.")
		return
	var integrity: Variant = snapshot["defense"]["integrity"]
	var input: Array = (scene.get("_state") as Dictionary)["inputs"]
	var retry_result := {"snapshots": 0, "error": ""}
	client.snapshot_received.connect(func(_value: Dictionary) -> void: retry_result["snapshots"] += 1)
	client.command_failed.connect(func(message: String) -> void: retry_result["error"] = message)
	client.post_command("finish-defense", {"waveId": wave_id, "expectedBunkerId": snapshot["defense"]["bunkerId"], "inputs": input.duplicate(true)})
	for i in range(100):
		await create_timer(0.1).timeout
		if retry_result["snapshots"] > 0 or retry_result["error"] != "":
			break
	if retry_result["snapshots"] != 1 or retry_result["error"] != "" \
			or client.last_snapshot.get("command", {}).get("type") != "finish-defense" \
			or client.last_snapshot.get("defense", {}).get("integrity") != integrity:
		_fail("HTTP duplicate finish must succeed without reducing integrity twice.")
		return
	print("PASS: live HTTP defense ", wave_id, " integrity=", integrity, " score=", result.get("score"))
	scene.queue_free()
	await process_frame
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
