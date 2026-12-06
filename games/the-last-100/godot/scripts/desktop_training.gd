extends ConfirmationDialog

const LESSON_DIALOG_SIZE := Vector2i(440, 300)
const DialogTheme := preload("res://scripts/desktop_supplies.gd")

@onready var teacher: OptionButton = $Fields/Teacher
@onready var learner: OptionButton = $Fields/Learner
@onready var status: Label = $Fields/Status

var _client: Last100HostSidecarClient
var _work_dialog: ConfirmationDialog
var _open_button: Button
var _training: Dictionary = {}
var _tick: int = 0
var _pending: bool = false
var _needs_refresh := false
var _pending_lesson: Dictionary = {}
var _dialog_bunker_id := ""
var _dialog_session_epoch := ""
var _dialog_bound := false
var _identity_changed := false


func _ready() -> void:
	DialogTheme.apply_teal_dialog_theme(self, [$Fields/TeacherLabel, $Fields/LearnerLabel, status], [teacher, learner, get_ok_button(), get_cancel_button()])


func bind_client(client: Last100HostSidecarClient, work_dialog: ConfirmationDialog) -> void:
	_client = client
	_work_dialog = work_dialog
	_open_button = Button.new()
	_open_button.name = "TeachElectrical"
	_open_button.custom_minimum_size.y = 40
	_open_button.hide()
	_work_dialog.get_node("Fields").add_child(_open_button)
	_open_button.pressed.connect(_open)
	confirmed.connect(_submit)
	_client.snapshot_received.connect(_sync)
	_client.command_failed.connect(_command_failed)
	_client.sidecar_unavailable.connect(_connection_lost)
	_sync(_client.last_snapshot)


func _sync(snapshot: Dictionary) -> void:
	var raw_id: Variant = snapshot.get("bunkerId")
	var incoming_id: String = raw_id if raw_id is String else ""
	var raw_epoch: Variant = snapshot.get("sessionEpoch")
	var incoming_epoch: String = raw_epoch if raw_epoch is String else ""
	if _identity_changed:
		return
	if _dialog_bound and (visible or _pending or _needs_refresh) and (incoming_id != _dialog_bunker_id or incoming_epoch != _dialog_session_epoch):
		_lock_changed_session(_pending or _needs_refresh)
		return
	_training = snapshot.get("training", {})
	_tick = int(snapshot.get("tick", 0))
	var classroom_built: bool = _training.get("classroomBuilt", false)
	var residents: Array = _training.get("residents", [])
	var has_teacher := residents.any(func(row: Dictionary) -> bool: return row.get("canTeach", false))
	var has_learner := residents.any(func(row: Dictionary) -> bool: return not row.get("canTeach", false))
	_open_button.visible = _client.is_desktop() and not _training.is_empty()
	_open_button.disabled = not (classroom_built and has_teacher and has_learner and _client.connected) or _lesson_ticks() < 0
	_open_button.text = "Teach Electrical" if classroom_built else "Build the classroom to teach Electrical"
	_open_button.tooltip_text = "Lesson cost unavailable. Refresh bunker status." if _lesson_ticks() < 0 else ("An electrical expert and a learner are needed." if not (has_teacher and has_learner) else "")
	var command: Dictionary = snapshot.get("command", {})
	if _pending and command.get("type") == "teach-skill":
		_pending = false
		var result: Variant = snapshot.get("lastLesson")
		var detail: Variant = command.get("detail")
		if command.get("ok") == true and _lesson_confirmed(result, detail, snapshot):
			_needs_refresh = false
			status.text = "%s reached %s · %d hours elapsed.\n%s" % [
				_resident_name(result["learnerId"]), str(result["toBand"]).capitalize(), int(result["ticks"]), _next_lesson_cost(),
			]
		else:
			_needs_refresh = true
			status.text = "Lesson unconfirmed. Refreshing bunker state…"
			_client.refresh_snapshot()
	elif _needs_refresh and not _pending and _client.connected and snapshot.get("training") is Dictionary and not _training.is_empty():
		_needs_refresh = false
		status.text = "Current bunker state loaded.\n" + _next_lesson_cost()
	elif visible and command.get("type") == "restore-checkpoint" and command.get("ok") == true:
		status.text = "Bunker restored.\n" + _next_lesson_cost()
	if visible:
		_fill_roster(residents)


func _lock_changed_session(was_pending: bool) -> void:
	_identity_changed = true
	_pending = false
	_needs_refresh = false
	_training = {}
	teacher.clear()
	learner.clear()
	get_ok_button().disabled = true
	status.text = "Bunker changed or session changed. Lesson unconfirmed. Close and reopen." if was_pending else "Bunker changed or session changed. Close and reopen."


func _fill_roster(residents: Array) -> void:
	var selected_teacher := _selected_id(teacher)
	var selected_learner := _selected_id(learner)
	teacher.clear()
	learner.clear()
	for resident: Dictionary in residents:
		var can_teach: bool = resident.get("canTeach", false)
		var options := teacher if can_teach else learner
		var previous_id := selected_teacher if can_teach else selected_learner
		var id: String = resident["id"]
		var name := _resident_name(id)
		options.add_item("%s · %s" % [name, str(resident.get("band", "untrained")).capitalize()])
		var index := options.item_count - 1
		options.set_item_metadata(index, id)
		if id == previous_id:
			options.select(index)
	get_ok_button().disabled = _pending or _needs_refresh or _identity_changed or not _client.connected or _open_button.disabled \
		or teacher.item_count == 0 or learner.item_count == 0


func _resident_name(id: String) -> String:
	for resident: Dictionary in _training.get("residents", []):
		if resident["id"] == id and resident.has("name"):
			return str(resident["name"])
	return "Resident %s" % id.trim_prefix("e")


func _open() -> void:
	_work_dialog.hide()
	if _pending:
		status.text = "Waiting for bunker confirmation…"
		get_ok_button().disabled = true
		popup_centered.call_deferred(LESSON_DIALOG_SIZE)
		return
	var raw_id: Variant = _client.last_snapshot.get("bunkerId")
	var raw_epoch: Variant = _client.last_snapshot.get("sessionEpoch")
	_dialog_bunker_id = raw_id if raw_id is String else ""
	_dialog_session_epoch = raw_epoch if raw_epoch is String else ""
	_dialog_bound = true
	_identity_changed = false
	_sync(_client.last_snapshot)
	status.text = _next_lesson_cost()
	if _needs_refresh:
		status.text = "Lesson unconfirmed. Refresh current bunker state."
	if _pending:
		status.text = "Waiting for bunker confirmation…"
	status.tooltip_text = ""
	_fill_roster(_training.get("residents", []))
	popup_centered.call_deferred(LESSON_DIALOG_SIZE)


func _lesson_ticks() -> int:
	var value: Variant = _training.get("ticks")
	if not (value is int or value is float) or not is_finite(float(value)) or float(value) < 0 or floor(float(value)) != float(value):
		return -1
	return int(value)


func _next_lesson_cost() -> String:
	var ticks := _lesson_ticks()
	return "Next lesson cost unavailable; refresh." if ticks < 0 else "Next lesson: %d hours; daily upkeep applies." % ticks


func _lesson_confirmed(result: Variant, detail: Variant, snapshot: Dictionary) -> bool:
	if not result is Dictionary or not detail is Dictionary or detail.get("appliedToKernel") != true:
		return false
	for key in ["teacherId", "learnerId", "skillId"]:
		if detail.get(key) != _pending_lesson.get(key) or result.get(key) != _pending_lesson.get(key):
			return false
	for key in ["fromBand", "toBand", "ticks"]:
		if result.get(key) == null or result.get(key) != detail.get(key):
			return false
	if result.get("ticks") != _pending_lesson.get("ticks") or snapshot.get("tick") != _pending_lesson.get("expectedTick") + _pending_lesson.get("ticks"):
		return false
	for resident: Dictionary in _training.get("residents", []):
		if resident.get("id") == _pending_lesson.get("learnerId"):
			return resident.get("band") == result.get("toBand")
	return false


func _selected_id(options: OptionButton) -> String:
	return str(options.get_item_metadata(options.selected)) if options.selected >= 0 else ""


func _submit() -> void:
	var teacher_id := _selected_id(teacher)
	var learner_id := _selected_id(learner)
	if get_ok_button().disabled or _identity_changed or _needs_refresh or teacher_id.is_empty() or learner_id.is_empty():
		return
	if _client._busy or not _client._queue.is_empty():
		status.text = "Wait for the current bunker action to finish.\n" + _next_lesson_cost()
		return
	_pending_lesson = {"teacherId": teacher_id, "learnerId": learner_id, "skillId": _training.get("skillId"), "expectedTick": _tick, "ticks": int(_training.get("ticks", 0))}
	_pending = true
	get_ok_button().disabled = true
	status.text = "Waiting for bunker confirmation…"
	status.tooltip_text = ""
	var payload := {
		"teacherId": teacher_id, "learnerId": learner_id,
		"skillId": _training["skillId"], "expectedTick": _tick,
	}
	if _dialog_bunker_id != "":
		payload["expectedBunkerId"] = _dialog_bunker_id
	if _dialog_session_epoch != "":
		payload["expectedSessionEpoch"] = _dialog_session_epoch
	_client.post_command("teach-skill", payload)


func _command_failed(message: String) -> void:
	if not _pending:
		return
	_pending = false
	status.tooltip_text = message
	if message.contains("[session-epoch-mismatch]") or message.contains("[lesson-bunker-mismatch]"):
		_lock_changed_session(true)
		_client.refresh_snapshot()
		return
	if not _client.connected or message.contains("[stale-tick]"):
		_needs_refresh = true
		status.text = "Lesson unconfirmed. Refresh bunker state."
		if _client.connected:
			_client.refresh_snapshot()
	else:
		status.text = _next_lesson_cost() + "\n" + message
	_fill_roster(_training.get("residents", []))


func _connection_lost(_message: String) -> void:
	_pending = false
	_needs_refresh = true
	_open_button.disabled = true
	get_ok_button().disabled = true
	status.text = "Connection lost. The bunker could not confirm the lesson."
