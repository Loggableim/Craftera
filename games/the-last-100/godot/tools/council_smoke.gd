extends SceneTree
## Headless council UI smoke.
## Loads the real panel, talks to a running desktop sidecar, posts a trade
## offer/accept through the panel's own handler, and checks the rendered label.

var _panel: Control


func _initialize() -> void:
	_run()


func _run() -> void:
	var packed: PackedScene = load("res://scenes/council_panel.tscn")
	if packed == null:
		_fail("load")
		return
	_panel = packed.instantiate()
	if _panel == null:
		_fail("instantiate")
		return
	get_root().add_child(_panel)
	await process_frame
	await process_frame
	var sidecar: Node = _panel.get("_sidecar")
	if sidecar == null:
		_fail("sidecar client missing")
		return
	if not await _wait_for_snapshot(sidecar):
		_fail("initial snapshot timeout")
		return
	if not bool(sidecar.call("is_desktop")):
		_fail("not a desktop feature set")
		return

	_panel.call("_send", "job-assign", {"jobId": "job.operate-generator"})
	if not await _wait_for_command(sidecar, "job-assign"):
		_fail("job-assign timeout")
		return
	var job_snapshot: Dictionary = sidecar.get("last_snapshot")
	var job_command := _as_dict(job_snapshot.get("command", {}))
	var job_detail := _as_dict(job_command.get("detail", {}))
	if job_detail.get("assigned", false) != true:
		_fail("job-assign failed: %s" % str(job_detail))
		return
	var labor_label: Label = _panel.get("_labor_info")
	if labor_label == null or not ("generator" in labor_label.text.to_lower()):
		_fail("labor label did not render")
		return

	_panel.call("_send", "job-lock", {"locked": true})
	if not await _wait_for_command(sidecar, "job-lock"):
		_fail("job-lock timeout")
		return
	var lock_snapshot: Dictionary = sidecar.get("last_snapshot")
	var lock_command := _as_dict(lock_snapshot.get("command", {}))
	var lock_detail := _as_dict(lock_command.get("detail", {}))
	if lock_detail.get("locked", false) != true:
		_fail("job-lock failed: %s" % str(lock_detail))
		return

	_panel.call("_send", "teach-run", {})
	if not await _wait_for_command(sidecar, "teach-run"):
		_fail("teach-run timeout")
		return
	var teach_snapshot: Dictionary = sidecar.get("last_snapshot")
	var teach_command := _as_dict(teach_snapshot.get("command", {}))
	var teach_detail := _as_dict(teach_command.get("detail", {}))
	if int(teach_detail.get("levelGain", 0)) < 1:
		_fail("teach-run did not raise the learner: %s" % str(teach_detail))
		return

	_panel.call("_send", "trade-offer", {})
	if not await _wait_for_command(sidecar, "trade-offer"):
		_fail("trade-offer timeout")
		return
	var offered: Dictionary = sidecar.get("last_snapshot")
	var offered_council := _as_dict(offered.get("council", {}))
	var offered_trade := _as_dict(offered_council.get("trade", {}))
	if _as_dict(offered_trade.get("lastOffer", {})).is_empty():
		_fail("trade offer missing from snapshot")
		return

	_panel.call("_send", "trade-accept", {})
	if not await _wait_for_command(sidecar, "trade-accept"):
		_fail("trade-accept timeout")
		return
	var accepted: Dictionary = sidecar.get("last_snapshot")
	var command := _as_dict(accepted.get("command", {}))
	var detail := _as_dict(command.get("detail", {}))
	if detail.get("accepted", false) != true:
		_fail("trade not accepted: %s" % str(detail))
		return
	var label: Label = _panel.get("_trade_info")
	if label == null or not ("Clan" in label.text or "BETRAYED" in label.text or "delivered" in label.text):
		_fail("trade label did not render: %s" % (label.text if label != null else "missing"))
		return

	_panel.call("_send", "refugee-arrive", {})
	if not await _wait_for_command(sidecar, "refugee-arrive"):
		_fail("refugee-arrive timeout")
		return
	var arrived: Dictionary = sidecar.get("last_snapshot")
	var arrived_council := _as_dict(arrived.get("council", {}))
	var arrived_refugees := _as_dict(arrived_council.get("refugees", {}))
	if _as_dict(arrived_refugees.get("pending", {})).is_empty():
		_fail("refugee preview missing from snapshot")
		return
	var gate_label: Label = _panel.get("_refugee_info")
	if gate_label == null or not ("Medical" in gate_label.text):
		_fail("refugee label did not render")
		return
	_panel.call("_send", "refugee-decide", {"decision": "deny"})
	if not await _wait_for_command(sidecar, "refugee-decide"):
		_fail("refugee-decide timeout")
		return
	var decided: Dictionary = sidecar.get("last_snapshot")
	var decided_command := _as_dict(decided.get("command", {}))
	var decided_detail := _as_dict(decided_command.get("detail", {}))
	if str(decided_detail.get("decision", "")) != "denied":
		_fail("refugee decision mismatch: %s" % str(decided_detail))
		return

	_panel.call("_send", "defense-raid", {"pressure": 20})
	if not await _wait_for_command(sidecar, "defense-raid"):
		_fail("defense-raid timeout")
		return
	var raided: Dictionary = sidecar.get("last_snapshot")
	var raid_command := _as_dict(raided.get("command", {}))
	var raid_detail := _as_dict(raid_command.get("detail", {}))
	var raid_integrity := _as_dict(raid_detail.get("integrity", {}))
	if float(raid_integrity.get("value", 100)) >= 100.0:
		_fail("raid did not reduce integrity: %s" % str(raid_detail))
		return
	var defense_label: Label = _panel.get("_defense_info")
	if defense_label == null or not ("Integrity" in defense_label.text):
		_fail("defense label did not render")
		return

	_panel.call("_send", "speed-select", {"speed": 1})
	if not await _wait_for_command(sidecar, "speed-select"):
		_fail("speed-select timeout")
		return
	var speed_snapshot: Dictionary = sidecar.get("last_snapshot")
	var speed_command := _as_dict(speed_snapshot.get("command", {}))
	var speed_detail := _as_dict(speed_command.get("detail", {}))
	if int(speed_detail.get("selected", 0)) != 1:
		_fail("speed selection mismatch: %s" % str(speed_detail))
		return
	var speed_label: Label = _panel.get("_speed_info")
	if speed_label == null or not ("Selected" in speed_label.text):
		_fail("speed label did not render")
		return

	_panel.call("_send", "record-run", {})
	if not await _wait_for_command(sidecar, "record-run"):
		_fail("record-run timeout")
		return
	var record_snapshot: Dictionary = sidecar.get("last_snapshot")
	var record_command := _as_dict(record_snapshot.get("command", {}))
	var record_detail := _as_dict(record_command.get("detail", {}))
	if record_detail.get("recorded", false) != true:
		_fail("record-run did not report recorded: %s" % str(record_detail))
		return
	var records_label: Label = _panel.get("_records_info")
	if records_label == null or not ("Best" in records_label.text):
		_fail("records label did not render")
		return

	_panel.call("_send", "save", {"slot": "ui"})
	if not await _wait_for_command(sidecar, "save"):
		_fail("save timeout")
		return
	var saved: Dictionary = sidecar.get("last_snapshot")
	var save_command := _as_dict(saved.get("command", {}))
	var save_detail := _as_dict(save_command.get("detail", {}))
	if save_detail.get("saved", false) != true:
		_fail("save did not report saved: %s" % str(save_detail))
		return
	var save_label: Label = _panel.get("_save_info")
	if save_label == null or not ("Saved tick" in save_label.text or "Path" in save_label.text):
		_fail("save label did not render")
		return

	print("COUNCIL_SMOKE_OK tick=%s deal=%s betrayed=%s refugee=%s integrity=%s speed=%s record=%s save=%s job=%s teach=%s label=%s" % [
		str(accepted.get("tick", "?")),
		str(detail.get("dealId", "?")),
		str(detail.get("betrayed", "?")),
		str(decided_detail.get("decision", "?")),
		_num(raid_integrity.get("value", "?")),
		str(speed_detail.get("selected", "?")),
		str(record_detail.get("recordId", "?")),
		str(save_detail.get("saved", "?")),
		str(job_detail.get("jobId", "?")),
		_num(teach_detail.get("levelGain", "?")),
		label.text.replace("\n", " | "),
	])
	quit(0)


func _as_dict(value: Variant) -> Dictionary:
	return value if value is Dictionary else {}


func _num(value: Variant) -> String:
	if value is int:
		return str(value)
	if value is float and value == floor(value):
		return str(int(value))
	return str(value)


func _wait_for_snapshot(sidecar: Node) -> bool:
	for _i in range(80):
		var snap := _as_dict(sidecar.get("last_snapshot"))
		if not snap.is_empty():
			return true
		await create_timer(0.1).timeout
	return false


func _wait_for_command(sidecar: Node, command_type: String) -> bool:
	for _i in range(80):
		var snap := _as_dict(sidecar.get("last_snapshot"))
		var command := _as_dict(snap.get("command", {}))
		if str(command.get("type", "")) == command_type:
			return true
		await create_timer(0.1).timeout
	return false


func _fail(message: String) -> void:
	print("COUNCIL_SMOKE_FAIL %s" % message)
	quit(1)
