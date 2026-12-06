extends Node
## QA-only entrypoint. This scene is outside normal payload (tools/* excluded).
## It requires a fresh, isolated persistent localhost sidecar.
const JOB := "job.circulate-air"
const DEADLINE_MS := 15000
var client: Last100HostSidecarClient
var start_ms := 0
var phase := "snapshot"
var initial: Dictionary = {}
var resident_id := ""

func _ready() -> void:
	if OS.get_environment("LAST100_SIDECAR_URL").strip_edges().is_empty():
		_fail("LAST100_SIDECAR_URL is required")
		return
	start_ms = Time.get_ticks_msec()
	client = Last100HostSidecarClient.new()
	client.fetch_snapshot_on_ready = false
	add_child(client)
	client.snapshot_received.connect(_snapshot)
	client.sidecar_unavailable.connect(_fail)
	client.command_failed.connect(_fail)
	client.refresh_snapshot()

func _process(_delta: float) -> void:
	if phase != "done" and Time.get_ticks_msec() - start_ms > DEADLINE_MS:
		_fail("Timed out waiting for a confirmed host result")

func _snapshot(snapshot: Dictionary) -> void:
	if phase == "snapshot":
		if snapshot.get("ok") != true or int(snapshot.get("commandCount", -1)) != 0 or not snapshot.get("bunkerId") is String or str(snapshot.get("bunkerId", "")).is_empty() or not snapshot.get("sessionEpoch") is String or str(snapshot.get("sessionEpoch", "")).is_empty() or not snapshot.get("stateHash") is String:
			_fail("Expected fresh persistent sidecar snapshot")
			return
		var work: Variant = snapshot.get("work")
		if not work is Dictionary or not work.get("residents") is Array or not work.get("jobs") is Array:
			_fail("Host work projection missing")
			return
		var available := false
		for job in work.jobs:
			if job is Dictionary and job.get("id") == JOB:
				available = true
		for row in work.residents:
			if row is Dictionary and row.get("jobId") == JOB:
				available = false
			if row is Dictionary and row.get("jobId") == null and row.get("id") is String and resident_id.is_empty():
				resident_id = row.id
		if not available or resident_id.is_empty():
			_fail("Fresh fixture has no free resident or ventilation slot")
			return
		initial = snapshot.duplicate(true)
		phase = "command"
		client.post_command("assign-job", {"residentId": resident_id, "jobId": JOB, "expectedBunkerId": initial.bunkerId, "expectedSessionEpoch": initial.sessionEpoch})
		return
	if phase != "command":
		_fail("Unexpected additional host reply")
		return
	var command: Variant = snapshot.get("command")
	var detail: Variant = command.get("detail") if command is Dictionary else null
	var matched := false
	for row in snapshot.get("work", {}).get("residents", []):
		if row is Dictionary and row.get("id") == resident_id and row.get("jobId") == JOB:
			matched = true
	if not command is Dictionary or command.get("type") != "assign-job" or command.get("ok") != true or not detail is Dictionary or detail.get("residentId") != resident_id or detail.get("jobId") != JOB or detail.get("appliedToKernel") != true or not matched or snapshot.get("bunkerId") != initial.bunkerId or snapshot.get("sessionEpoch") != initial.sessionEpoch or int(snapshot.get("commandCount", -1)) != 1 or snapshot.get("stateHash") == initial.stateHash:
		_fail("Host reply did not confirm the intended mutation")
		return
	phase = "done"
	print("WINDOWS_QA_CONFIRMED ", JSON.stringify({"bunkerId": snapshot.bunkerId, "sessionEpoch": snapshot.sessionEpoch, "residentId": resident_id, "jobId": JOB, "beforeHash": initial.stateHash, "afterHash": snapshot.stateHash, "commandCount": snapshot.commandCount}))
	get_tree().quit(0)

func _fail(message: String) -> void:
	if phase == "done":
		return
	phase = "done"
	push_error("WINDOWS_QA_FAIL: " + message)
	get_tree().quit(1)
