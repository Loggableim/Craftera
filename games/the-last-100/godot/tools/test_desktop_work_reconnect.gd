extends SceneTree

class MockSidecar extends Last100HostSidecarClient:
	var sent: Array = []
	func _ready() -> void:
		_desktop = true
		connected = true
	func refresh_snapshot() -> void:
		pass
	func post_command(type: String, payload: Dictionary = {}) -> void:
		sent.append({"type": type, "payload": payload.duplicate(true)})

func _initialize() -> void:
	call_deferred("_run")

func _fail(message: String) -> void:
	push_error(message)
	quit(1)

func _run() -> void:
	root.gui_embed_subwindows = true
	root.content_scale_size = Vector2i(1280, 720)
	root.content_scale_mode = Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
	root.content_scale_aspect = Window.CONTENT_SCALE_ASPECT_EXPAND
	root.size = Vector2i(800, 450)
	if OS.get_environment("LAST100_WORK_LIVE") == "1":
		await _run_live()
		return
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge = scene.get_node("HostReportStub")
	var original: Node = bridge.get_node("HostSidecarClient")
	bridge.remove_child(original)
	original.queue_free()
	var client := MockSidecar.new()
	bridge.add_child(client)
	bridge._sidecar = client
	bridge._using_sidecar = true
	var dialog: ConfirmationDialog = bridge.get_node("WorkDialog")
	var resident: OptionButton = dialog.get_node("Fields/Resident")
	var job: OptionButton = dialog.get_node("Fields/Job")
	var label: Label = dialog.get_node("Fields/Status")
	var empty := {"work":{"jobs":[], "residents":[]}}
	client.last_snapshot = empty
	bridge._on_sidecar_snapshot(empty)
	bridge._open_work_dialog()
	await process_frame
	if not dialog.visible or not dialog.get_ok_button().disabled:
		_fail("Empty work view must disable assignment.")
		return
	var close := dialog.get_cancel_button()
	close.grab_focus()
	await process_frame
	if not close.has_focus():
		_fail("Close must be reachable by keyboard focus.")
		return
	var enter := InputEventKey.new()
	enter.keycode = KEY_ENTER
	enter.pressed = true
	dialog.push_input(enter)
	await process_frame
	var release := InputEventKey.new()
	release.keycode = KEY_ENTER
	release.pressed = false
	dialog.push_input(release)
	await process_frame
	if dialog.visible:
		_fail("Keyboard Enter on Close must return to the bunker.")
		return
	bridge._open_work_dialog()
	await process_frame
	print("PASS: empty assignment disabled; keyboard Close returns to bunker.")
	var work := {"jobs":[{"id":"job.a","name":"Air"},{"id":"job.b","name":"Water"}], "residents":[{"id":"e1","archetype":"generalist","jobId":null}]}
	client.last_snapshot = {"work":work}
	bridge._on_sidecar_snapshot(client.last_snapshot)
	bridge._submit_work_assignment()
	if not bridge._work_pending or not label.text.contains("Waiting") or not dialog.get_ok_button().disabled:
		_fail("Pending assignment must be marked and disabled.")
		return
	var assigned := work.duplicate(true)
	assigned.residents[0].jobId = "job.a"
	var foreign := {"work":assigned,"command":{"type":"assign-job","ok":true,"detail":{"residentId":"e2","jobId":"job.a","appliedToKernel":true}},"feedback":"Assigned: Air"}
	bridge._on_sidecar_snapshot(foreign)
	if label.text.contains("Assigned: Air"):
		_fail("A foreign assignment response must not be confirmed.")
		return
	bridge._on_sidecar_snapshot({"work":work})
	if label.text.to_lower().contains("connection restored") or not label.text.to_lower().contains("unconfirmed"):
		_fail("Foreign response without transport loss must not claim reconnection: " + label.text)
		return
	bridge._submit_work_assignment()
	client.last_snapshot = {"work":assigned,"command":{"type":"assign-job","ok":true,"detail":{"residentId":"e1","jobId":"job.a","appliedToKernel":false}},"feedback":"Already assigned: Air"}
	bridge._on_sidecar_snapshot(client.last_snapshot)
	if bridge._work_pending or not label.text.contains("Already assigned: Air") or not resident.get_item_text(0).contains("Air"):
		_fail("Confirmed assignment must be shown from the host.")
		return
	job.select(1)
	bridge._submit_work_assignment()
	bridge._on_command_failed("[post-full] Already occupied")
	if bridge._work_pending or not label.text.contains("[post-full]") or not resident.get_item_text(0).contains("Air"):
		_fail("Rejected assignment must retain the confirmed role.")
		return
	print("PASS: pending and rejected assignment retain confirmed Air role.")
	bridge._submit_work_assignment()
	client.connected = false
	bridge._on_command_failed("Sidecar command failed: connection lost")
	if not dialog.get_ok_button().disabled:
		_fail("Disconnected assignment must be disabled.")
		return
	client.connected = true
	client.last_snapshot = {"work":assigned}
	bridge._on_sidecar_snapshot(client.last_snapshot)
	if not client.connected or dialog.get_ok_button().disabled or not resident.get_item_text(0).contains("Air"):
		_fail("Reconnected view must expose the current host role and available action.")
		return
	if not label.text.to_lower().contains("restored") or not label.text.to_lower().contains("unconfirmed"):
		_fail("Reconnect must report restored current jobs and the unconfirmed prior request: " + label.text)
		return
	print("PASS: matching and foreign responses, no-op confirmation, rejection and reconnect.")
	dialog.hide()
	client.last_snapshot = {"bunkerId":"bunker-a", "work":work}
	bridge._on_sidecar_snapshot(client.last_snapshot)
	bridge._open_work_dialog()
	await process_frame
	bridge._submit_work_assignment()
	if client.sent.back().get("payload", {}).get("expectedBunkerId") != "bunker-a":
		_fail("Work assignment must carry the displayed bunker identity.")
		return
	var changed := {"bunkerId":"bunker-b", "work":assigned, "command":{"type":"assign-job", "ok":true, "detail":{"residentId":"e1", "jobId":"job.a", "appliedToKernel":true}}, "feedback":"Assigned: Air"}
	client.last_snapshot = changed
	bridge._on_sidecar_snapshot(changed)
	if not label.text.to_lower().contains("bunker changed") or label.text.contains("Assigned: Air") or resident.item_count != 0 or job.item_count != 0 or not dialog.get_ok_button().disabled:
		_fail("Bunker change must clear and lock work options without a foreign success.")
		return
	dialog.hide()
	bridge._open_work_dialog()
	await process_frame
	if resident.item_count != 1 or dialog.get_ok_button().disabled:
		_fail("Reopening must load the new bunker work projection.")
		return
	bridge._submit_work_assignment()
	bridge._on_command_failed("[assign-bunker-mismatch] The bunker changed")
	if not label.text.to_lower().contains("bunker changed") or resident.item_count != 0 or job.item_count != 0 or not dialog.get_ok_button().disabled:
		_fail("Host identity rejection must also clear and lock work options.")
		return
	print("PASS: displayed bunker ID, changed-bunker lock and reopen.")
	# A restore preserves the bunker ID, but invalidates the displayed epoch.
	dialog.hide()
	var epoch_a := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "work":work}
	client.last_snapshot = epoch_a
	bridge._on_sidecar_snapshot(epoch_a)
	bridge._open_work_dialog()
	await process_frame
	bridge._submit_work_assignment()
	if not bridge._work_pending or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-a":
		_fail("Work request must carry the epoch of the displayed snapshot.")
		return
	var epoch_b := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-b", "work":work}
	client.last_snapshot = epoch_b
	bridge._on_sidecar_snapshot(epoch_b)
	var late_a := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "work":assigned, "command":{"type":"assign-job", "ok":true, "detail":{"residentId":"e1", "jobId":"job.a", "appliedToKernel":true}}, "feedback":"Assigned: Air"}
	bridge._on_sidecar_snapshot(late_a)
	if label.text.contains("Assigned: Air") or not label.text.to_lower().contains("unconfirmed") or resident.item_count != 0 or job.item_count != 0 or not dialog.get_ok_button().disabled:
		_fail("A same-bunker epoch change must lock the old pending assignment and reject late success: " + label.text)
		return
	dialog.hide()
	client.last_snapshot = epoch_b
	bridge._open_work_dialog()
	await process_frame
	bridge._submit_work_assignment()
	if not bridge._work_pending or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-b":
		_fail("Only a deliberate request after reopen may use the new epoch.")
		return
	client.connected = false
	bridge._on_command_failed("Sidecar command failed: connection lost")
	client.connected = true
	var epoch_c := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-c", "work":work}
	client.last_snapshot = epoch_c
	bridge._on_sidecar_snapshot(epoch_c)
	var late_b := late_a.duplicate(true)
	late_b.sessionEpoch = "epoch-b"
	bridge._on_sidecar_snapshot(late_b)
	if label.text.contains("Assigned: Air") or not label.text.to_lower().contains("unconfirmed") or not dialog.get_ok_button().disabled or resident.item_count != 0 or job.item_count != 0:
		_fail("Reconnect to a changed epoch must preserve unconfirmed status and lock stale options: " + label.text)
		return
	dialog.hide()
	client.last_snapshot = epoch_c
	bridge._open_work_dialog()
	await process_frame
	bridge._submit_work_assignment()
	if not bridge._work_pending or client.sent.back().payload.get("expectedSessionEpoch") != "epoch-c":
		_fail("Reopening after reconnect must bind the current epoch.")
		return
	bridge._on_command_failed("[session-epoch-mismatch] Session changed")
	if not label.text.to_lower().contains("unconfirmed") or not dialog.get_ok_button().disabled or resident.item_count != 0 or job.item_count != 0:
		_fail("Host epoch rejection must clear and lock the stale work view: " + label.text)
		return
	dialog.hide()
	var legacy := {"bunkerId":"bunker-a", "work":work}
	client.last_snapshot = legacy
	bridge._open_work_dialog()
	await process_frame
	bridge._submit_work_assignment()
	if not bridge._work_pending or client.sent.back().payload.has("expectedSessionEpoch"):
		_fail("Legacy snapshots must remain usable without an epoch field.")
		return
	print("PASS: work epoch pending, reconnect, late reply, explicit reopen, rejection and legacy.")
	quit(0)


func _until(predicate: Callable) -> bool:
	var deadline := Time.get_ticks_msec() + 12000
	while not predicate.call() and Time.get_ticks_msec() < deadline:
		await process_frame
	return bool(predicate.call())


func _select_id(options: OptionButton, id: String) -> bool:
	for i in options.item_count:
		if options.get_item_metadata(i) == id:
			options.select(i)
			return true
	return false


func _run_live() -> void:
	var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
	root.add_child(scene)
	var bridge = scene.get_node("HostReportStub")
	var client: Last100HostSidecarClient = bridge.get_node("HostSidecarClient")
	if not await _until(func(): return client.connected and client.last_snapshot.get("work") is Dictionary and not client._busy and client._queue.is_empty()):
		_fail("Live work host did not connect.")
		return
	bridge._open_work_dialog()
	await process_frame
	var dialog: ConfirmationDialog = bridge.get_node("WorkDialog")
	var residents: OptionButton = dialog.get_node("Fields/Resident")
	var jobs: OptionButton = dialog.get_node("Fields/Job")
	var label: Label = dialog.get_node("Fields/Status")
	if not _select_id(residents, "e5") or not _select_id(jobs, "job.circulate-air"):
		_fail("Live host lacks the expected worker or job.")
		return
	bridge._submit_work_assignment()
	if not await _until(func(): return not bridge._work_pending and label.text.contains("Assigned: Circulate air")):
		_fail("Live assignment not confirmed: " + label.text)
		return
	if not await _until(func(): return not client._busy and client._queue.is_empty()):
		_fail("Live client did not become idle.")
		return
	bridge._submit_work_assignment()
	if not await _until(func(): return not bridge._work_pending and label.text.contains("Already assigned")):
		_fail("No-op host assignment not confirmed: " + label.text)
		return
	if not _select_id(residents, "e6") or not await _until(func(): return not client._busy and client._queue.is_empty()):
		_fail("Second worker or idle client unavailable.")
		return
	bridge._submit_work_assignment()
	if not await _until(func(): return not bridge._work_pending and label.text.contains("[post-full]")):
		_fail("Occupied post rejection not visible: " + label.text)
		return
	if not _select_id(residents, "e5") or not await _until(func(): return not client._busy and client._queue.is_empty()):
		_fail("Could not prepare disconnect test.")
		return
	var host_url := client.base_url
	client.base_url = "http://127.0.0.1:1"
	bridge._submit_work_assignment()
	if not await _until(func(): return not bridge._work_pending and not client.connected and label.text.contains("unconfirmed")):
		_fail("Lost assignment response was not marked unconfirmed: " + label.text)
		return
	client.base_url = host_url
	client.refresh_snapshot()
	if not await _until(func(): return client.connected and label.text.contains("restored") and label.text.contains("unconfirmed")):
		_fail("Reconnected jobs or unconfirmed prior request missing: " + label.text)
		return
	var e5 := -1
	for i in residents.item_count:
		if residents.get_item_metadata(i) == "e5":
			e5 = i
	if e5 < 0 or not residents.get_item_text(e5).contains("Circulate air"):
		_fail("Reconnected host role is not the confirmed assignment.")
		return
	# Persist and restore the same bunker, then replay an old UI payload through
	# a separate client to prove that no host state changes on epoch rejection.
	dialog.hide()
	client.post_command("reset")
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "reset"):
		_fail("Could not reset the isolated work test bunker.")
		return
	bridge._open_work_dialog()
	await process_frame
	client.post_command("save-checkpoint", {"name":"work-epoch-probe"})
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "save-checkpoint"):
		_fail("Live work checkpoint save was not confirmed.")
		return
	var saved: Dictionary = client.last_snapshot.duplicate(true)
	var old_epoch: Variant = saved.get("sessionEpoch")
	if not old_epoch is String or old_epoch == "":
		_fail("Live work snapshot lacks session epoch.")
		return
	client.post_command("restore-checkpoint", {"name":"work-epoch-probe"})
	if not await _until(func(): return not client._busy and client.last_snapshot.get("command", {}).get("type") == "restore-checkpoint"):
		_fail("Live work checkpoint restore was not confirmed.")
		return
	var restored: Dictionary = client.last_snapshot.duplicate(true)
	if restored.get("bunkerId") != saved.get("bunkerId") or restored.get("sessionEpoch") == old_epoch or not dialog.get_ok_button().disabled:
		_fail("Restore must keep the bunker, rotate its epoch and lock the old work view.")
		return
	var verifier := Last100HostSidecarClient.new()
	verifier.fetch_snapshot_on_ready = false
	root.add_child(verifier)
	verifier.base_url = host_url
	var rejected := {"message":""}
	verifier.command_failed.connect(func(message): rejected.message = message)
	verifier.post_command("assign-job", {"residentId":"e5", "jobId":"job.circulate-air", "expectedBunkerId":saved.bunkerId, "expectedSessionEpoch":old_epoch})
	if not await _until(func(): return rejected.message != "") or not rejected.message.contains("[session-epoch-mismatch]"):
		_fail("Stale work request was not rejected by the host: " + rejected.message)
		return
	client.refresh_snapshot()
	if not await _until(func(): return not client._busy and client.last_snapshot.get("sessionEpoch") == restored.get("sessionEpoch") and not client.last_snapshot.has("command")):
		_fail("Could not inspect restored host after rejected assignment.")
		return
	var checked: Dictionary = client.last_snapshot
	if checked.get("tick") != restored.get("tick") or checked.get("stateHash") != restored.get("stateHash") or checked.get("commandCount") != restored.get("commandCount") or checked.get("work") != restored.get("work"):
		_fail("Rejected stale work request changed tick, hash, command count or jobs.")
		return
	dialog.hide()
	bridge._open_work_dialog()
	await process_frame
	if not _select_id(residents, "e5") or not _select_id(jobs, "job.circulate-air"):
		_fail("Reopened work dialog did not offer the intended assignment.")
		return
	bridge._submit_work_assignment()
	if not await _until(func(): return not bridge._work_pending and client.last_snapshot.get("command", {}).get("type") == "assign-job" and client.last_snapshot.get("command", {}).get("ok") == true):
		_fail("Reopened work assignment was not confirmed: " + label.text)
		return
	var detail: Dictionary = client.last_snapshot.command.detail
	if detail.get("residentId") != "e5" or detail.get("jobId") != "job.circulate-air" or detail.get("appliedToKernel") != true:
		_fail("Reopened assignment did not change the intended job.")
		return
	verifier.queue_free()
	print("PASS live same-bunker restore, stale assignment rejection without mutation, and deliberate reopened assignment.")
	print("PASS live host: assign, no-op, occupied rejection, lost response and reconnect with confirmed role.")
	quit(0)
