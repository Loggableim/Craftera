extends AcceptDialog

const DialogTheme := preload("res://scripts/desktop_supplies.gd")

@onready var status: Label = $Fields/Status
@onready var ranking_scroll: ScrollContainer = $Fields/RankingScroll
@onready var ranking: Label = $Fields/RankingScroll/Ranking
@onready var submit: Button = $Fields/Submit
@onready var refresh: Button = $Fields/Refresh

var _client: Node
var _launcher_client: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _bunker_id: String = ""
var _ranking_waiting: bool = false
var _benchmark_state: String = ""
var _benchmark_version: String = ""
var _expected_hash: String = ""
var _session_epoch: String = ""
var _submitting: bool = false
var _confirmed_status: String = ""
var _confirmed_bunker_id: String = ""
var _pending_poll := Timer.new()

func bind_client(source: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_launcher_client = source
	_work_dialog = work_dialog
	_open_button = Button.new()
	_open_button.name = "SurvivalBenchmark"
	_open_button.text = "Survival benchmark"
	_open_button.custom_minimum_size.y = 40
	_work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)
	_client = Last100HostSidecarClient.new()
	_client.name = "BenchmarkClient"
	_client.fetch_snapshot_on_ready = false
	add_child(_client)
	_client.snapshot_received.connect(_sync)
	_client.command_failed.connect(_failed)
	_client.sidecar_unavailable.connect(_failed)
	source.snapshot_received.connect(_launcher_sync)
	source.sidecar_unavailable.connect(_launcher_failed)
	_launcher_sync(source.last_snapshot)

func _ready() -> void:
	DialogTheme.apply_teal_dialog_theme(self, [$Fields/Explanation, status, ranking], [submit, refresh, get_ok_button()])
	_pending_poll.one_shot = true
	_pending_poll.wait_time = 0.75
	_pending_poll.timeout.connect(_refresh_pending_snapshot)
	add_child(_pending_poll)
	visibility_changed.connect(_schedule_pending_poll)
	submit.pressed.connect(_submit)
	refresh.pressed.connect(_refresh)
	about_to_popup.connect(_fit_window.call_deferred)
	get_viewport().size_changed.connect(_fit_window)

func _fit_window() -> void:
	if not visible:
		return
	var bounds := get_parent().get_viewport().get_visible_rect().size
	var scale := maxf(float(get_parent().get_viewport().get_window().size.y) / bounds.y, 0.01)
	var font_size := maxi(16, ceili(13.0 / scale))
	var button_height := maxf(40.0, ceilf(48.0 / scale))
	for control in [$Fields/Explanation, status, ranking, submit, refresh, get_ok_button()]:
		control.add_theme_font_size_override("font_size", font_size)
	for button in [submit, refresh, get_ok_button()]:
		button.custom_minimum_size.y = button_height
	size = Vector2i(int(minf(760, bounds.x - 40)), int(minf(560, bounds.y - 60)))
	position = Vector2i((bounds - Vector2(size)) * 0.5)

func _launcher_sync(snapshot: Dictionary) -> void:
	if _open_button:
		_open_button.visible = _launcher_client.is_desktop()
		_open_button.disabled = not _launcher_client.connected or not (snapshot.get("benchmark") is Dictionary)
		_open_button.tooltip_text = "Requires a compatible connected desktop bunker." if _open_button.disabled else ""

func _launcher_failed(_message: String) -> void:
	if _open_button:
		_open_button.disabled = true

func _open() -> void:
	_work_dialog.hide()
	_bunker_id = str(_launcher_client.last_snapshot.get("bunkerId", ""))
	if _bunker_id == "<null>":
		_bunker_id = ""
	if _confirmed_bunker_id != _bunker_id:
		_confirmed_status = ""
		_confirmed_bunker_id = ""
	ranking.text = "Local ranking: loading…"
	ranking_scroll.scroll_vertical = 0
	_sync(_launcher_client.last_snapshot)
	popup_centered.call_deferred(Vector2i(500, 368))
	_refresh()

func _refresh() -> void:
	if _submitting or _ranking_waiting or not _client or not _client.is_desktop():
		return
	_pending_poll.stop()
	status.text = "Last confirmed: %s\nRefreshing bunker status…" % _confirmed_status if _confirmed_status != "" and _confirmed_bunker_id == _bunker_id else "Refreshing bunker status…"
	submit.disabled = true
	_client.refresh_snapshot()
	_request_ranking()


func _request_ranking() -> void:
	if _ranking_waiting:
		return
	_ranking_waiting = true
	ranking.text = "Refreshing local ranking…"
	_client.post_command("benchmark-ranking")


func _schedule_pending_poll() -> void:
	if visible and _benchmark_state == "pending" and not _ranking_waiting:
		if _pending_poll.is_stopped():
			_pending_poll.start()
	else:
		_pending_poll.stop()


func _refresh_pending_snapshot() -> void:
	if visible and _benchmark_state == "pending" and not _ranking_waiting and not _submitting and _client and _client.connected:
		_client.refresh_snapshot()


func _sync(snapshot: Dictionary) -> void:
	if _submitting and snapshot.get("command", {}).get("type") != "submit-benchmark":
		return
	var raw_id: Variant = snapshot.get("bunkerId")
	var id: String = str(raw_id) if raw_id is String else ""
	if _bunker_id == "" and id != "":
		_bunker_id = id
	if _bunker_id != "" and id != _bunker_id:
		_pending_poll.stop()
		_benchmark_state = ""
		_ranking_waiting = false
		_submitting = false
		_expected_hash = ""
		_confirmed_status = ""
		_confirmed_bunker_id = ""
		status.text = "Bunker changed. Close and reopen to view its benchmark."
		submit.disabled = true
		ranking.text = "Local ranking hidden because the bunker changed."
		return
	var benchmark: Variant = snapshot.get("benchmark")
	var epoch: Variant = snapshot.get("sessionEpoch")
	if not (benchmark is Dictionary) or id == "":
		_pending_poll.stop()
		_benchmark_state = ""
		_ranking_waiting = false
		_submitting = false
		status.text = "Survival benchmark unavailable for this bunker or sidecar."
		submit.disabled = true
		return
	var submission_reply := _submitting
	if submission_reply:
		_submitting = false
		if snapshot.get("command", {}).get("ok") != true or epoch != _session_epoch or benchmark.get("checkpointHash") != _expected_hash or benchmark.get("status") not in ["pending", "failed", "completed"]:
			status.text = "Submission unconfirmed. Refresh to check the saved benchmark."
			submit.disabled = true
			return
	var state: String = str(benchmark.get("status", "unavailable"))
	var population: int = int(benchmark.get("population", 0))
	var was_pending := _benchmark_state == "pending"
	_benchmark_state = state
	_benchmark_version = benchmark.get("version") if benchmark.get("version") is String else ""
	var lines: String = ""
	match state:
		"eligible": lines += "Ready to submit."
		"ineligible": lines += "Exactly 100 living residents are required."
		"pending": lines += "Submission recorded; survival test is running."
		"failed": lines += "The recorded test failed. Retry the same saved bunker copy." if benchmark.get("retryable") == true else "The recorded test failed. Refresh to check its status."
		"completed":
			var result: Variant = benchmark.get("result", {})
			var ticks: Variant = result.get("survivalTicks") if result is Dictionary else null
			if ticks == null:
				ticks = benchmark.get("survivalTicks")
			lines += "Confirmed survival: %d ticks (archived)." % int(ticks) if ticks is int or ticks is float else "Archived result; survival ticks unavailable."
		_: lines += "Survival benchmark unavailable."
	lines += "\nBunker %s · Population %d / 100" % [_short_id(id), population]
	status.text = lines
	if state == "completed":
		_confirmed_status = lines
		_confirmed_bunker_id = id
	else:
		_confirmed_status = ""
		_confirmed_bunker_id = ""
	var retryable: bool = state == "failed" and benchmark.get("retryable") == true and not str(benchmark.get("checkpointHash", "")).is_empty()
	var candidate: Variant = benchmark.get("checkpointHash") if retryable else snapshot.get("stateHash")
	_expected_hash = candidate if candidate is String and candidate.length() == 64 else ""
	_session_epoch = epoch if epoch is String else ""
	submit.text = "Retry saved benchmark" if retryable else "Submit bunker copy"
	var board: Variant = snapshot.get("benchmarkRanking")
	if board is Dictionary:
		_ranking_waiting = false
		_show_ranking(board)
	elif visible and state == "completed" and (was_pending or submission_reply):
		_request_ranking()
	submit.disabled = not _client or not _client.connected or _ranking_waiting or _expected_hash.is_empty() or _session_epoch.is_empty() or (not retryable and (state != "eligible" or population != 100))
	_schedule_pending_poll()

func _show_ranking(board: Dictionary) -> void:
	if board.get("scope") != "local" or not (board.get("entries") is Array):
		ranking.text = "Local ranking unavailable."
		return
	var lines: PackedStringArray = ["Local ranking · %s" % str(board.get("version", "unknown version"))]
	var board_version: Variant = board.get("version")
	if _benchmark_state == "completed" and _benchmark_version != "" and board_version is String and board_version != "" and board_version != _benchmark_version:
		lines.append("Archived result: %s" % _benchmark_version)
		lines.append("Different rules; not ranked here.")
	if _benchmark_state == "pending":
		lines.append("Test running; result appears after completion.")
	var shown := 0
	for row: Variant in board["entries"]:
		if row is Dictionary and row.get("bunkerId") is String and (row.get("rank") is int or row.get("rank") is float) and (row.get("survivalTicks") is int or row.get("survivalTicks") is float):
			lines.append("Rank %d · Bunker %s · %d ticks%s" % [row["rank"], _short_id(row["bunkerId"]), row["survivalTicks"], " · YOUR BUNKER" if row["bunkerId"] == _bunker_id else ""])
			shown += 1
	if shown == 0:
		lines.append("No completed entries for these rules.")
	ranking.text = "\n".join(lines)

func _short_id(id: String) -> String:
	return id if id.length() <= 18 else "%s…%s" % [id.left(10), id.right(6)]

func _submit() -> void:
	if submit.disabled or _submitting or _bunker_id.is_empty() or not _client or not _client.connected:
		return
	_submitting = true
	submit.disabled = true
	status.text = "Retrying the saved bunker copy; waiting for confirmation…" if _benchmark_state == "failed" else "Submitting the frozen bunker copy…"
	_client.post_command("submit-benchmark", {
		"expectedBunkerId": _bunker_id,
		"expectedSessionEpoch": _session_epoch,
		"expectedCheckpointHash": _expected_hash,
	})

func _failed(_message: String) -> void:
	_pending_poll.stop()
	_submitting = false
	if _ranking_waiting:
		ranking.text = "Local ranking unavailable on this sidecar."
		_ranking_waiting = false
	if _confirmed_status != "" and _confirmed_bunker_id == _bunker_id:
		status.text = "Last confirmed: %s\nRefresh failed. Try again when connected." % _confirmed_status
	else:
		status.text = "Bunker status could not be confirmed. Refresh when connected."
	submit.disabled = true
