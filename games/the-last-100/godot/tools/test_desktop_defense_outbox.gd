extends SceneTree
## Use an isolated empty APPDATA profile.

const RAID := preload("res://scenes/raid_hold.tscn")
const OUTBOX := "user://desktop_defense_outbox.json"
const BUNKER := "7ed039de-6c8d-4c0a-b014-6ccfb8f21fa0"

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


func _new_scene() -> Array:
	var scene := RAID.instantiate()
	root.add_child(scene)
	var old := scene.get("_sidecar") as Node
	scene.remove_child(old)
	old.queue_free()
	var client := MockSidecar.new()
	scene.add_child(client)
	scene.set("_sidecar", client)
	scene.set("_desktop_mode", true)
	scene.set("_desktop_phase", "connecting")
	return [scene, client]


func _snapshot(pending: Variant, last: Variant = null, bunker: String = BUNKER) -> Dictionary:
	return {"bunkerId": bunker, "defense": {"bunkerId": bunker, "persistent": true, "integrity": 10, "maxIntegrity": 10, "pending": pending, "lastResult": last}}


func _retry_if_needed(scene: Node) -> void:
	if scene.get("_desktop_phase") == "error":
		scene.call("_retry_desktop")


func _run() -> void:
	var live_stage := OS.get_environment("LAST100_OUTBOX_LIVE_STAGE")
	if live_stage == "first" or live_stage == "restart":
		await _run_live(live_stage)
		return
	if FileAccess.file_exists(OUTBOX) or FileAccess.file_exists(Last100RunState.SAVE_PATH):
		_fail("Use an isolated empty Godot profile.")
		return
	OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
	var pair := _new_scene()
	var scene: Node = pair[0]
	var client: MockSidecar = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(null))
	if client.sent.size() != 1 or client.sent[0].get("type") != "start-defense":
		_fail("Initial snapshot must start one host wave.")
		return
	var start: Dictionary = client.sent[0]["payload"].duplicate(true)
	if str(start.get("requestId", "")).is_empty() or start.get("expectedBunkerId") != BUNKER or not FileAccess.file_exists(OUTBOX):
		_fail("Start request must be saved before sending.")
		return
	# Simulate accepted start whose response was lost, then destroy the scene.
	scene.call("_on_sidecar_command_failed", "lost reply")
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	var pending := {"waveId": "w1", "seed": "seed-a"}
	scene.call("_on_sidecar_snapshot", _snapshot(pending))
	_retry_if_needed(scene)
	if client.sent.is_empty() or client.sent.back().get("type") != "start-defense" or client.sent.back().get("payload") != start:
		_fail("Restart after lost start must retry the exact request, not guess a pending identity.")
		return
	var started := _snapshot(pending)
	started["command"] = {"type": "start-defense", "ok": true, "detail": {"waveId": "w1"}}
	scene.call("_on_sidecar_snapshot", started)
	if scene.get("_desktop_phase") != "playing":
		_fail("Matching confirmed start should restore the wave.")
		return
	for action in ["place_turret", "reinforce", "hold_fire", "place_turret", "reinforce"]:
		scene.call("_submit_choice", action)
	if client.sent.back().get("type") != "finish-defense":
		_fail("Five inputs must create a finish request.")
		return
	var finish: Dictionary = client.sent.back()["payload"].duplicate(true)
	if finish.get("waveId") != "w1" or finish.get("expectedBunkerId") != BUNKER or finish.get("inputs", []).size() != 5:
		_fail("The saved request must have the wave and all five original inputs.")
		return
	# Host has accepted the finish, but the client never received its response.
	scene.call("_on_sidecar_command_failed", "lost finish reply")
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	var done := {"waveId": "w1", "score": 60, "blocked": 3, "damage": 2, "integrityBefore": 10, "integrityAfter": 8}
	scene.call("_on_sidecar_snapshot", _snapshot(null, done))
	_retry_if_needed(scene)
	if client.sent.is_empty() or client.sent.back().get("type") != "finish-defense" or client.sent.back().get("payload") != finish:
		_fail("Restart after lost finish must retry the original inputs, not start a new raid.")
		return
	var accepted := _snapshot(null, done)
	accepted["command"] = {"type": "finish-defense", "ok": true, "detail": done}
	scene.call("_on_sidecar_snapshot", accepted)
	if scene.get("_desktop_phase") != "confirmed":
		_fail("Matching idempotent finish must be confirmed.")
		return
	var recovered_reward := scene.find_child("Reward", true, false) as Label
	if not recovered_reward.text.contains("Blocked 3") or not recovered_reward.text.contains("10 → 8"):
		_fail("Recovered confirmation must show actual mitigation and integrity change.")
		return
	if FileAccess.file_exists(OUTBOX):
		_fail("Confirmed finish should clear the outbox.")
		return
	scene.queue_free()
	await process_frame
	# Missing identity may not create a durable/restartable request.
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(null, null, ""))
	if not client.sent.is_empty() or FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") == "playing":
		_fail("A host without stable bunker identity must not start a restartable raid.")
		return
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	var volatile := _snapshot(null)
	volatile["defense"]["persistent"] = false
	scene.call("_on_sidecar_snapshot", volatile)
	if not client.sent.is_empty() or FileAccess.file_exists(OUTBOX) or scene.get("_desktop_phase") == "playing":
		_fail("An ephemeral host must not create a restartable raid.")
		return
	scene.queue_free()
	await process_frame
	# A pending wave with no outbox is not evidence that these are our inputs.
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(pending))
	if not client.sent.is_empty() or scene.get("_desktop_phase") == "playing":
		_fail("Unknown pending wave must not start a new local game.")
		return
	scene.queue_free()
	await process_frame
	# Preserve an open, partially played wave, then reconnect to a different bunker.
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(null))
	var second_start: Dictionary = client.sent.back().get("payload", {}).duplicate(true)
	var second_pending := {"waveId": "w2", "seed": "seed-b"}
	started = _snapshot(second_pending)
	started["command"] = {"type": "start-defense", "ok": true, "detail": {"waveId": "w2"}}
	scene.call("_on_sidecar_snapshot", started)
	scene.call("_submit_choice", "hold_fire")
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(second_pending))
	var restored: Dictionary = scene.get("_state")
	if scene.get("_desktop_phase") != "playing" or int(restored.get("step", 0)) != 1 or restored.get("inputs", []).size() != 1 or not client.sent.is_empty():
		_fail("A partially played wave must resume its saved action without starting over.")
		return
	scene.queue_free()
	await process_frame
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	scene.call("_on_sidecar_snapshot", _snapshot(second_pending, null, "fd541e85-2ddb-463e-a3cd-ec90aafc23d9"))
	_retry_if_needed(scene)
	if not client.sent.is_empty() or scene.get("_desktop_phase") == "playing":
		_fail("A different bunker cannot replay the stored request or inputs.")
		return
	scene.queue_free()
	await process_frame
	# A day boundary already resolved the attack without a transcript.
	pair = _new_scene()
	scene = pair[0]
	client = pair[1]
	var unanswered := {"waveId": "w2", "reason": "unanswered", "score": null, "blocked": 0, "damage": 5, "integrityBefore": 10, "integrityAfter": 5}
	scene.call("_on_sidecar_snapshot", _snapshot(null, unanswered))
	if scene.get("_desktop_phase") != "unanswered" or not client.sent.is_empty():
		_fail("Unanswered host result must be shown as final, with no second game or finish.")
		return
	var status := scene.find_child("Status", true, false) as Label
	var reward := scene.find_child("Reward", true, false) as Label
	if not (status.text + " " + reward.text).to_lower().contains("unanswered"):
		_fail("Host's unanswered outcome must be visible.")
		return
	if not reward.text.contains("Blocked 0") or not reward.text.contains("10 → 5"):
		_fail("Unanswered outcome must show its actual mitigation and integrity change.")
		return
	# The host can strike between the last action and finish POST.
	scene.call("_start_new_desktop_wave")
	if client.sent.is_empty() or client.sent.back().get("type") != "start-defense":
		_fail("A new deliberate raid must request a new wave.")
		return
	var third_pending := {"waveId": "w3", "seed": "seed-c"}
	started = _snapshot(third_pending)
	started["command"] = {"type": "start-defense", "ok": true, "detail": {"waveId": "w3"}}
	scene.call("_on_sidecar_snapshot", started)
	for action in ["place_turret", "reinforce", "hold_fire", "place_turret", "reinforce"]:
		scene.call("_submit_choice", action)
	if scene.get("_desktop_phase") != "submitting" or client.sent.back().get("type") != "finish-defense":
		_fail("Conflict test needs a submitted wave.")
		return
	var count_before := client.sent.size()
	scene.call("_on_sidecar_command_failed", "[raid-conflict] This raid was already resolved with different actions.")
	if client.sent.size() != count_before + 1 or client.sent.back().get("type") != "snapshot":
		_fail("A finish conflict must fetch host truth, not send another finish.")
		return
	var third_unanswered := {"waveId": "w3", "reason": "unanswered", "score": null, "blocked": 0, "damage": 5, "integrityBefore": 10, "integrityAfter": 5}
	scene.call("_on_sidecar_snapshot", _snapshot(null, third_unanswered))
	if scene.get("_desktop_phase") != "unanswered" or client.sent.size() != count_before + 1:
		_fail("Snapshot after conflict must show unanswered without another finish.")
		return
	if not (status.text + " " + reward.text).to_lower().contains("unanswered"):
		_fail("Conflict recovery must display the host's unanswered outcome.")
		return
	scene.queue_free()
	await process_frame
	var legacy := _new_scene()
	var legacy_scene: Node = legacy[0]
	legacy_scene.set("_desktop_result", {"damage": 2, "integrityAfter": 8})
	legacy_scene.set("_desktop_phase", "confirmed")
	legacy_scene.call("_desktop_render")
	var legacy_reward := legacy_scene.find_child("Reward", true, false) as Label
	var legacy_score := legacy_scene.find_child("Progress", true, false) as Label
	if not legacy_reward.text.contains("Blocked ?") or not legacy_reward.text.contains("? → 8") or legacy_score.text != "Final score unavailable":
		_fail("Missing legacy result values must be shown as unknown.")
		return
	legacy_scene.set("_desktop_phase", "error")
	legacy_scene.call("_desktop_render")
	if not (legacy_scene.find_child("VictoryButton", true, false) as Button).tooltip_text.contains("Return to the bunker"):
		_fail("Error navigation tooltip must describe the actual bunker return.")
		return
	legacy_scene.queue_free()
	await process_frame
	print("PASS: lost replies, identity mismatch, missing outbox, conflict recovery and unanswered result.")
	quit(0)


func _run_live(stage: String) -> void:
	var scene := RAID.instantiate()
	root.add_child(scene)
	var client: Last100HostSidecarClient = scene.get("_sidecar")
	if stage == "first":
		for i in range(120):
			if scene.get("_desktop_phase") in ["playing", "error"]:
				break
			await create_timer(0.05).timeout
		if scene.get("_desktop_phase") != "playing":
			_fail("Live first process did not enter the confirmed host wave.")
			return
		var bunker := str(client.last_snapshot.get("defense", {}).get("bunkerId", ""))
		if bunker == "" or bunker == "<null>":
			_fail("Live test needs a host with a persistent bunker ID.")
			return
		var wave := str(scene.get("_desktop_wave_id"))
		for action in ["place_turret", "reinforce", "hold_fire", "place_turret"]:
			scene.call("_submit_choice", action)
		# Let the server accept the fifth action while dropping its callback into the scene.
		var callback := Callable(scene, "_on_sidecar_snapshot")
		if not client.snapshot_received.is_connected(callback):
			_fail("Scene is not listening for sidecar snapshots.")
			return
		client.snapshot_received.disconnect(callback)
		scene.call("_submit_choice", "reinforce")
		for i in range(120):
			if client.last_snapshot.get("command", {}).get("type") == "finish-defense":
				break
			await create_timer(0.05).timeout
		var snap: Dictionary = client.last_snapshot
		if snap.get("command", {}).get("type") != "finish-defense" or snap.get("defense", {}).get("lastResult", {}).get("waveId") != wave:
			_fail("Live host did not accept the hidden finish response.")
			return
		if not FileAccess.file_exists(OUTBOX):
			_fail("Unconfirmed live finish must remain in the outbox.")
			return
		var evidence := FileAccess.open("user://defense_outbox_probe.json", FileAccess.WRITE)
		if evidence == null:
			_fail("Could not save isolated live-test evidence.")
			return
		evidence.store_string(JSON.stringify({"stateHash": snap.get("stateHash"), "waveId": wave, "bunkerId": bunker}))
		evidence.close()
		print("PASS: live finish reached host, response withheld; restarting process.")
	else:
		var evidence := FileAccess.open("user://defense_outbox_probe.json", FileAccess.READ)
		if evidence == null:
			_fail("Missing first-process live-test evidence.")
			return
		var info: Variant = JSON.parse_string(evidence.get_as_text())
		evidence.close()
		if not info is Dictionary:
			_fail("Invalid first-process live-test evidence.")
			return
		for i in range(120):
			if scene.get("_desktop_phase") == "error":
				scene.call("_retry_desktop")
			if scene.get("_desktop_phase") in ["confirmed", "unanswered"]:
				break
			await create_timer(0.05).timeout
		if scene.get("_desktop_phase") != "confirmed":
			_fail("New process did not idempotently recover the confirmed finish.")
			return
		var snap: Dictionary = client.last_snapshot
		if snap.get("stateHash") != info.get("stateHash") or snap.get("defense", {}).get("bunkerId") != info.get("bunkerId") or snap.get("defense", {}).get("lastResult", {}).get("waveId") != info.get("waveId"):
			_fail("Retry changed the host state or confirmed a different bunker/wave.")
			return
		var actual: Dictionary = snap.get("defense", {}).get("lastResult", {})
		var shown := scene.find_child("Reward", true, false) as Label
		if not shown.text.contains("Blocked %d" % int(actual.blocked)) or not shown.text.contains("%d → %d" % [int(actual.integrityBefore), int(actual.integrityAfter)]):
			_fail("Recovered live result does not display its actual host values.")
			return
		print("PASS: fresh process retried original host result with unchanged stateHash.")
	scene.queue_free()
	await process_frame
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
