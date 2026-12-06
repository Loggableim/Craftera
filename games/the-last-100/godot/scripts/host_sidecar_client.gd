class_name Last100HostSidecarClient
extends Node
## Desktop-only HTTP client for the Node sidecar on 127.0.0.1.
## Android builds stay on the file/stub bridge. Not a finished bunker.

signal snapshot_received(snapshot: Dictionary)
signal sidecar_unavailable(message: String)
signal command_failed(message: String)

const DEFAULT_URL := "http://127.0.0.1:8765"

var base_url: String = DEFAULT_URL
var fetch_snapshot_on_ready := true
var connected: bool = false
var paused: bool = true
var last_snapshot: Dictionary = {}
var _http: HTTPRequest
var _busy: bool = false
var _queue: Array = []
var _desktop: bool = false


func _ready() -> void:
	_desktop = _is_desktop()
	var env_url := OS.get_environment("LAST100_SIDECAR_URL").strip_edges()
	if env_url != "":
		base_url = env_url.trim_suffix("/")
	_http = HTTPRequest.new()
	_http.timeout = 5.0
	add_child(_http)
	_http.request_completed.connect(_on_request_completed)
	if not _desktop:
		sidecar_unavailable.emit("Android cannot run the desktop sidecar. File/stub bridge only.")
	elif fetch_snapshot_on_ready:
		refresh_snapshot()


func is_desktop() -> bool:
	return _desktop


func refresh_snapshot() -> void:
	if not _desktop:
		return
	_enqueue({"kind": "snapshot", "method": HTTPClient.METHOD_GET, "path": "/snapshot", "body": null})


func post_command(type: String, payload: Dictionary = {}) -> void:
	if not _desktop:
		command_failed.emit("Sidecar commands are desktop-only.")
		return
	var body := payload.duplicate(true)
	body["type"] = type
	_enqueue({"kind": "command", "method": HTTPClient.METHOD_POST, "path": "/command", "body": body})


func advance_tick(ticks: int = 1) -> void:
	post_command("advance", {"ticks": ticks})


func set_paused(want_paused: bool) -> void:
	post_command("pause" if want_paused else "resume")


func accept_crew(template_id: String = "crew.shape.mixed", roster_payload: Dictionary = {}) -> void:
	## Prefer sealed roster residents when provided; templateId remains a Slice A hint.
	var body: Dictionary = {"templateId": template_id}
	if not roster_payload.is_empty():
		for key in roster_payload.keys():
			body[key] = roster_payload[key]
		if not body.has("templateId") or str(body.get("templateId", "")) == "":
			body["templateId"] = template_id
	post_command("accept-crew", body)


# Capture only the pre-play GET; command replies are not a new game context.
func reward_binding(snapshot: Dictionary) -> Dictionary:
	var tick: Variant = snapshot.get("tick")
	var paused: Variant = snapshot.get("paused")
	if snapshot.get("ok") != true or snapshot.has("command") or not paused is bool \
			or not (tick is int or tick is float) or not is_finite(float(tick)) or tick < 0 or tick != floor(tick):
		return {"valid": false}
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	if snapshot.has("sessionEpoch") and (not raw_epoch is String or raw_epoch.is_empty()):
		return {"valid": false}
	var raw_id: Variant = snapshot.get("bunkerId")
	if raw_id != null and (not raw_id is String or raw_id.is_empty()):
		return {"valid": false}
	return {"valid": true, "bunkerId": raw_id if raw_id is String else "", "sessionEpoch": raw_epoch if raw_epoch is String else ""}


# False means no POST was enqueued. The caller reports an unconfirmed grant.
func apply_minigame_reward(minigame_id: String, score: int, binding: Variant = null) -> bool:
	# Preserve the published two-argument API until every caller is migrated.
	if binding == null:
		post_command("minigame-reward", {"result": {"minigameId": minigame_id, "score": score}})
		return _desktop
	if not _desktop or not binding is Dictionary or binding.get("valid") != true or not binding.get("sessionEpoch") is String or not binding.get("bunkerId") is String:
		return false
	var payload := {"result": {"minigameId": minigame_id, "score": score}}
	var epoch: String = binding.sessionEpoch
	if epoch != "":
		payload["expectedSessionEpoch"] = epoch
	post_command("minigame-reward", payload)
	return true


func reward_confirmed(snapshot: Dictionary, binding: Dictionary, minigame_id: String, score: int) -> bool:
	if binding.get("valid") != true or not binding.get("sessionEpoch") is String or not binding.get("bunkerId") is String or snapshot.get("ok") != true:
		return false
	var epoch: String = binding.sessionEpoch
	if (epoch != "" and snapshot.get("sessionEpoch") != epoch) or (epoch == "" and snapshot.has("sessionEpoch")):
		return false
	var bunker: String = binding.bunkerId
	var reply_bunker: Variant = snapshot.get("bunkerId")
	if reply_bunker != null and not reply_bunker is String:
		return false
	if (reply_bunker if reply_bunker is String else "") != bunker:
		return false
	var command: Variant = snapshot.get("command")
	if not command is Dictionary or command.get("type") != "minigame-reward" or command.get("ok") != true:
		return false
	var detail: Variant = command.get("detail")
	return detail is Dictionary and detail.get("appliedToKernel") == true and detail.get("minigameId") == minigame_id \
		and detail.get("score") == score and detail.get("rewards") is Dictionary


func expand_spend(room_id: String) -> void:
	post_command("expand-spend", {"roomId": room_id})


func upgrade_room(room_id: String, expected_level: int = -1, expected_bunker_id: String = "", expected_epoch: String = "") -> void:
	var payload := {"roomId": room_id}
	if expected_level >= 0:
		payload["expectedLevel"] = expected_level
	if expected_bunker_id != "":
		payload["expectedBunkerId"] = expected_bunker_id
	if expected_epoch != "":
		payload["expectedSessionEpoch"] = expected_epoch
	post_command("upgrade-room", payload)


func event_draw(event_id: String = "") -> void:
	var payload := {}
	if event_id.strip_edges() != "":
		payload["eventId"] = event_id.strip_edges()
	post_command("event-draw", payload)


func event_choose(choice_id: String, occurrence_id: String = "", event_id: String = "") -> void:
	var payload := {"choiceId": choice_id}
	if occurrence_id.strip_edges() != "":
		payload["occurrenceId"] = occurrence_id.strip_edges()
	elif event_id.strip_edges() != "":
		payload["eventId"] = event_id.strip_edges()
	post_command("event-choose", payload)


func event_advance_day(days: int = 1) -> void:
	post_command("event-advance-day", {"days": days})


func fetch_pending_event() -> void:
	if not _desktop:
		return
	_enqueue({"kind": "event", "method": HTTPClient.METHOD_GET, "path": "/event", "body": null})


func _is_desktop() -> bool:
	if OS.has_feature("android") or OS.has_feature("ios"):
		return false
	var name := OS.get_name()
	return name == "Windows" or name == "Linux" or name == "macOS" or name == "FreeBSD"


func _enqueue(job: Dictionary) -> void:
	_queue.append(job)
	_pump()


func _pump() -> void:
	if _busy or _queue.is_empty():
		return
	var job_raw: Variant = _queue.pop_front()
	if not (job_raw is Dictionary):
		return
	var job: Dictionary = job_raw as Dictionary
	_busy = true
	var headers: PackedStringArray = PackedStringArray()
	var body_text: String = ""
	if job.get("body") != null:
		headers = PackedStringArray(["Content-Type: application/json"])
		body_text = JSON.stringify(job["body"])
	var err: Error = _http.request(
		"%s%s" % [base_url, str(job.get("path", "/"))],
		headers,
		int(job.get("method", HTTPClient.METHOD_GET)),
		body_text
	)
	if err != OK:
		_busy = false
		connected = false
		var kind: String = str(job.get("kind", "request"))
		var msg: String = "Could not reach sidecar %s (err %s). Run: node scripts/last100-sidecar.js" % [kind, str(err)]
		if kind == "snapshot" or kind == "event":
			sidecar_unavailable.emit(msg)
		else:
			command_failed.emit(msg)
		_pump()
		return
	# Stash active kind on the node for the completion callback.
	set_meta("_active_kind", str(job.get("kind", "request")))


func _on_request_completed(result: int, response_code: int, _headers: PackedStringArray, body: PackedByteArray) -> void:
	var kind: String = str(get_meta("_active_kind", "request"))
	_busy = false
	if result != HTTPRequest.RESULT_SUCCESS:
		connected = false
		var msg: String = "Sidecar %s failed (result %s, HTTP %s). Desktop demo needs node scripts/last100-sidecar.js on 127.0.0.1." % [kind, str(result), str(response_code)]
		if kind == "snapshot" or kind == "event":
			sidecar_unavailable.emit(msg)
		else:
			command_failed.emit(msg)
		_pump()
		return
	var parsed: Variant = JSON.parse_string(body.get_string_from_utf8())
	if not (parsed is Dictionary):
		connected = false
		var msg := "Sidecar returned an invalid response (HTTP %s)." % str(response_code)
		if kind == "snapshot" or kind == "event":
			sidecar_unavailable.emit(msg)
		else:
			command_failed.emit(msg)
		_pump()
		return
	var data: Dictionary = parsed as Dictionary
	if data.get("ok", true) == false and data.has("error"):
		var err_obj: Variant = data.get("error", {})
		var err_code: String = ""
		var err_msg: String = "sidecar error"
		if err_obj is Dictionary:
			err_code = str((err_obj as Dictionary).get("code", "")).strip_edges()
			var raw_msg: Variant = (err_obj as Dictionary).get("message", "sidecar error")
			err_msg = str(raw_msg) if raw_msg != null else "sidecar error"
		elif typeof(err_obj) == TYPE_STRING and str(err_obj) != "":
			err_msg = str(err_obj)
		# Readable for the bunker bridge label: [code] message
		if err_code != "":
			err_msg = "[%s] %s" % [err_code, err_msg]
		# Soft-fail paused advances without dropping the connection.
		if err_code == "paused":
			command_failed.emit(err_msg)
			_pump()
			return
		if kind == "snapshot" or kind == "event":
			connected = false
			sidecar_unavailable.emit(err_msg)
		else:
			connected = response_code < 500
			command_failed.emit(err_msg)
		_pump()
		return
	if response_code < 200 or response_code >= 300:
		connected = false
		var msg := "Sidecar %s failed (HTTP %s)." % [kind, str(response_code)]
		if kind == "snapshot" or kind == "event":
			sidecar_unavailable.emit(msg)
		else:
			command_failed.emit(msg)
		_pump()
		return
	connected = true
	paused = bool(data.get("paused", paused))
	last_snapshot = data
	snapshot_received.emit(data)
	_pump()
