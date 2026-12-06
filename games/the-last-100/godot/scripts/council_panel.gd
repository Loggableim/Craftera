extends Control
## Last 100 council panel: live desktop sidecar trade, refugee gate,
## defense, and save/load. Presentation only; the Node sidecar remains
## authoritative. Android shows the offline-demo message.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const SAVE_SLOT := "ui"

var _sidecar: Last100HostSidecarClient
var _status: Label
var _feedback: Label
var _trade_info: Label
var _refugee_info: Label
var _defense_info: Label
var _labor_info: Label
var _upgrades_info: Label
var _speed_info: Label
var _records_info: Label
var _save_info: Label
var _column: VBoxContainer
var _actions: Array[Button] = []
var _speed_buttons: Dictionary = {}
var _open_trade: Button
var _close_trade: Button
var _admit: Button
var _deny: Button


func _ready() -> void:
	_column = get_node("Center/Panel/Margin/Scroll/Column")
	_build_ui()
	_fit_panel()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_fit_panel):
		viewport.size_changed.connect(_fit_panel)
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CouncilSidecarClient"
	_sidecar.snapshot_received.connect(_on_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	add_child(_sidecar)
	if not _sidecar.is_desktop():
		_status.text = "Desktop sidecar required. Android uses the offline presentation demo."
		_set_actions_enabled(false)


func _build_ui() -> void:
	_add_title("Clan & Gate")
	_add_subtitle(
		"Council desk: Clan Trade, Refugee Gate, Alert/Raid/Repair, Speed & Records, Save/Load. "
		+ "Use Bunker → Assign work for Daily Supplies, Generator, Recruitment, Benchmark, and First-Contact Trade; "
		+ "use Expand / BayMap to build and upgrade rooms."
	)
	_status = _add_label("Connecting to desktop sidecar…", 13, Last100ThemeTokens.GOLD_TEXT)
	_feedback = _add_label("", 12, Last100ThemeTokens.MUTED)

	_add_separator()
	_add_section("Room Upgrades (11 rooms)")
	_add_subtitle(
		"Read-only status from the live bunker. Open Expand / BayMap in the bunker to upgrade all 11 rooms (levels 0–3); "
		+ "open Assign work for Daily Supplies, Generator, Recruitment, Benchmark, and First-Contact Trade."
	)
	_upgrades_info = _add_label("No room upgrade status loaded yet.", 13, Last100ThemeTokens.INK)

	_add_separator()
	_add_section("Crew & jobs")
	_add_subtitle("Quick founder job, lock, and electrical teaching desk (full crew & daily shift controls live in Bunker → Assign work).")
	_labor_info = _add_label("No crew loaded.", 13, Last100ThemeTokens.INK)
	var job_row := _add_row()
	_add_button(job_row, "Generator", func() -> void: _send("job-assign", {"jobId": "job.operate-generator"}))
	_add_button(job_row, "Water", func() -> void: _send("job-assign", {"jobId": "job.treat-water"}))
	_add_button(job_row, "Food", func() -> void: _send("job-assign", {"jobId": "job.grow-food"}))
	var crew_row := _add_row()
	_add_button(crew_row, "Lock job", func() -> void: _send("job-lock", {"locked": true}))
	_add_button(crew_row, "Unlock job", func() -> void: _send("job-lock", {"locked": false}))
	_add_button(crew_row, "Teach electrical", func() -> void: _send("teach-run"))

	_add_separator()
	_add_section("Clan Trade Desk")
	_add_subtitle("Council clan offers with trust & betrayal rolls (separate from Bunker → Assign work → Rival trade first-contact offers).")
	_trade_info = _add_label("No clan offer yet.", 13, Last100ThemeTokens.INK)
	var trade_row := _add_row()
	_open_trade = _add_button(trade_row, "Request offer", func() -> void: _send("trade-offer"))
	_close_trade = _add_button(trade_row, "Accept", func() -> void: _send("trade-accept"))
	_add_button(trade_row, "Reject", func() -> void: _send("trade-reject"))

	_add_separator()
	_add_section("Refugee gate")
	_add_subtitle("Council gate arrival & medical screening (distinct from Bunker → Assign work → Invite travelers).")
	_refugee_info = _add_label("No arrival waiting.", 13, Last100ThemeTokens.INK)
	var gate_row := _add_row()
	_add_button(gate_row, "Next arrival", func() -> void: _send("refugee-arrive"))
	_admit = _add_button(gate_row, "Admit", func() -> void: _send("refugee-decide", {"decision": "admit"}))
	_deny = _add_button(gate_row, "Deny", func() -> void: _send("refugee-decide", {"decision": "deny"}))

	_add_separator()
	_add_section("Defense")
	_add_subtitle("Alert level, raid pressure drills, and bunker integrity repairs.")
	_defense_info = _add_label("Bunker integrity —", 13, Last100ThemeTokens.INK)
	var defense_row := _add_row()
	_add_button(defense_row, "Raise alert", func() -> void: _send("defense-alert", {"delta": 1}))
	_add_button(defense_row, "Raid (20)", func() -> void: _send("defense-raid", {"pressure": 20}))
	_add_button(defense_row, "Repair 2", func() -> void: _send("defense-repair", {"amount": 2}))

	_add_separator()
	_add_section("Speed")
	_add_subtitle("Wall-clock speed presets (manual +1 tick lives on the Bunker HUD).")
	_speed_info = _add_label(
		"1x is free. 2x/5x need an entitlement; store purchase is not integrated.",
		13,
		Last100ThemeTokens.INK,
	)
	var speed_row := _add_row()
	for speed in [1, 2, 5]:
		var speed_button := _add_button(
			speed_row,
			"%sx" % str(speed),
			_on_speed_pressed.bind(speed),
		)
		_speed_buttons[speed] = speed_button

	_add_separator()
	_add_section("Local records")
	_add_subtitle("Archive local survival runs (separate from Bunker → Assign work → Survival benchmark).")
	_records_info = _add_label(
		"No local record yet. Local only; no global leaderboard.",
		13,
		Last100ThemeTokens.INK,
	)
	var records_row := _add_row()
	_add_button(records_row, "Record run", func() -> void: _send("record-run"))

	_add_separator()
	_add_section("Save / load")
	_add_subtitle("Council UI save slot (named manual checkpoints live on the Bunker top bar).")
	_save_info = _add_label("No save yet.", 13, Last100ThemeTokens.INK)
	var save_row := _add_row()
	_add_button(save_row, "Save", func() -> void: _send("save", {"slot": SAVE_SLOT}))
	_add_button(save_row, "Load", func() -> void: _send("load", {"slot": SAVE_SLOT}))

	_add_separator()
	var close_row := _add_row()
	_add_button(close_row, "Back to bunker", _on_close)


func _fit_panel() -> void:
	# Keep the panel inside a 960×540 phone-landscape viewport; the inner
	# ScrollContainer handles the long council content.
	var panel := get_node_or_null("Center/Panel") as Control
	if panel == null:
		return
	var size := get_viewport().get_visible_rect().size
	panel.custom_minimum_size = Vector2(
		minf(660.0, maxf(320.0, size.x - 24.0)),
		minf(620.0, maxf(320.0, size.y - 24.0)),
	)
	var margin := get_node_or_null("Center/Panel/Margin") as MarginContainer
	if margin:
		var pad: int = 12 if size.y < 600.0 else 20
		margin.add_theme_constant_override("margin_left", pad)
		margin.add_theme_constant_override("margin_right", pad)
		margin.add_theme_constant_override("margin_top", 10 if size.y < 600.0 else 16)
		margin.add_theme_constant_override("margin_bottom", 10 if size.y < 600.0 else 16)


func _add_title(text: String) -> void:
	var title := Label.new()
	title.text = text
	title.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	title.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	title.add_theme_font_size_override("font_size", 24)
	_column.add_child(title)


func _add_section(text: String) -> void:
	var title := Label.new()
	title.text = text
	title.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	title.add_theme_color_override("font_color", Last100ThemeTokens.GOLD)
	title.add_theme_font_size_override("font_size", 17)
	_column.add_child(title)


func _add_subtitle(text: String) -> Label:
	return _add_label(text, 12, Last100ThemeTokens.MUTED)


func _add_label(text: String, font_size: int, color: Color) -> Label:
	var label := Label.new()
	label.text = text
	label.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.add_theme_color_override("font_color", color)
	label.add_theme_font_size_override("font_size", font_size)
	_column.add_child(label)
	return label


func _add_row() -> HBoxContainer:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	_column.add_child(row)
	return row


func _add_button(row: HBoxContainer, text: String, handler: Callable) -> Button:
	var button := Button.new()
	button.text = text
	button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	button.custom_minimum_size = Last100ThemeTokens.TOUCH_ACTION_SIZE
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.pressed.connect(handler)
	row.add_child(button)
	_actions.append(button)
	return button


func _add_separator() -> void:
	var line := HSeparator.new()
	_column.add_child(line)


func _set_actions_enabled(enabled: bool) -> void:
	for button in _actions:
		button.disabled = not enabled


func _set_trade_actions(has_offer: bool, decided: bool) -> void:
	if _close_trade:
		_close_trade.disabled = not has_offer or decided


func _set_gate_actions(pending: bool) -> void:
	if _admit:
		_admit.disabled = not pending
	if _deny:
		_deny.disabled = not pending


func _on_speed_pressed(speed: int) -> void:
	_send("speed-select", {"speed": speed})


func _send(type: String, payload: Dictionary = {}) -> void:
	if _sidecar == null:
		return
	if not _sidecar.is_desktop():
		_status.text = "Desktop sidecar required for council commands."
		return
	_feedback.text = "Posting %s…" % type
	_sidecar.post_command(type, payload)


func _as_dict(value: Variant) -> Dictionary:
	return value if value is Dictionary else {}


func _num(value: Variant) -> String:
	if value is int:
		return str(value)
	if value is float and value == floor(value):
		return str(int(value))
	return str(value)


func _on_snapshot(snapshot: Dictionary) -> void:
	_set_actions_enabled(true)
	var tick: int = int(snapshot.get("tick", 0))
	_status.text = "Sidecar connected · tick %s · %s" % [_num(tick), str(snapshot.get("stateHash", "")).substr(0, 12)]
	var feedback: String = str(snapshot.get("feedback", ""))
	_feedback.text = feedback if feedback != "" else ""
	var council := _as_dict(snapshot.get("council", {}))
	_update_room_upgrades(_as_dict(snapshot.get("roomUpgrades", {})))
	_update_labor(_as_dict(snapshot.get("labor", {})))
	_update_trade(_as_dict(council.get("trade", {})))
	_update_refugee(_as_dict(council.get("refugees", {})))
	_update_defense(_as_dict(council.get("defense", {})))
	_update_speed(_as_dict(snapshot.get("speed", {})))
	_update_records(_as_dict(snapshot.get("records", {})))
	_update_save(_as_dict(snapshot.get("save", {})), snapshot)


func _update_room_upgrades(room_upgrades: Dictionary) -> void:
	if _upgrades_info == null:
		return
	var rooms_raw: Variant = room_upgrades.get("rooms", [])
	var rooms: Array = rooms_raw if rooms_raw is Array else []
	if rooms.is_empty():
		var by_room := _as_dict(room_upgrades.get("byRoomId", {}))
		for room_id in by_room:
			rooms.append(by_room[room_id])
	if rooms.is_empty():
		_upgrades_info.text = "Room upgrades unavailable on this sidecar. Open Expand / BayMap in the bunker to build or upgrade rooms."
		return
	var default_max := maxi(1, int(room_upgrades.get("maxLevel", 3)))
	var total_rooms := rooms.size()
	var upgraded_rooms := 0
	var built_rooms := 0
	var ready_rooms := 0
	var total_levels := 0
	var max_total_levels := 0
	var upgraded_list: PackedStringArray = []
	for entry_raw in rooms:
		var entry := _as_dict(entry_raw)
		if entry.is_empty():
			continue
		var max_lv := maxi(1, int(entry.get("maxLevel", default_max)))
		var lv := clampi(int(entry.get("level", 0)), 0, max_lv)
		max_total_levels += max_lv
		total_levels += lv
		if entry.get("built", false) == true:
			built_rooms += 1
		if entry.get("canUpgrade", false) == true:
			ready_rooms += 1
		if lv > 0:
			upgraded_rooms += 1
			var display_name := str(entry.get("name", entry.get("roomId", "Room")))
			upgraded_list.append("%s Lv %d/%d" % [display_name, lv, max_lv])
	var ready_bit := " · %d affordable now" % ready_rooms if ready_rooms > 0 else ""
	var summary := "Upgraded: %d / %d rooms · Total levels: %d / %d · Built: %d / %d%s" % [
		upgraded_rooms, total_rooms, total_levels, max_total_levels, built_rooms, total_rooms, ready_bit,
	]
	if upgraded_list.is_empty():
		_upgrades_info.text = summary + "\nNo rooms upgraded yet. Open Expand / BayMap to upgrade rooms."
	else:
		_upgrades_info.text = summary + "\n" + ", ".join(upgraded_list)


func _update_labor(labor: Dictionary) -> void:
	var founders_raw = labor.get("founders", [])
	var founders: Array = founders_raw if founders_raw is Array else []
	if founders.is_empty():
		_labor_info.text = "No crew loaded."
		return
	var lines: Array[String] = []
	for row_raw in founders:
		var row := _as_dict(row_raw)
		var raw_id: Variant = row.get("id", null)
		var id_text := str(raw_id).strip_edges() if raw_id != null else ""
		if id_text.is_empty():
			id_text = "?"
		var name_text := ""
		for key in ["displayName", "name"]:
			var candidate: Variant = row.get(key, null)
			if candidate != null and not str(candidate).strip_edges().is_empty():
				name_text = str(candidate).strip_edges()
				break
		var who_text := "%s (%s)" % [name_text, id_text] if (not name_text.is_empty() and id_text != "?" and name_text != id_text) else (name_text if not name_text.is_empty() else id_text)
		var raw_arch: Variant = row.get("archetype", null)
		var arch_text := str(raw_arch).strip_edges() if raw_arch != null else ""
		if arch_text.is_empty():
			arch_text = "?"
		var raw_job: Variant = row.get("jobName", null)
		var job_text := str(raw_job).strip_edges() if raw_job != null else ""
		if job_text.is_empty():
			job_text = "Unassigned"
		var lock_text := " · locked" if row.get("locked", false) == true else ""
		lines.append("%s · %s · %s%s" % [
			who_text,
			arch_text,
			job_text,
			lock_text,
		])
	var teaching := _as_dict(labor.get("teaching", {}))
	if not teaching.is_empty():
		lines.append("Teach: %s → %s · %s %s → %s" % [
			str(teaching.get("teacherId", "?")),
			str(teaching.get("learnerId", "?")),
			str(teaching.get("skill", "skill")),
			_num(teaching.get("learnerLevel", "?")),
			_num(int(teaching.get("learnerLevel", 0)) + 1),
		])
	_labor_info.text = "\n".join(lines)


func _update_trade(trade: Dictionary) -> void:
	var offer := _as_dict(trade.get("lastOffer", {}))
	var result := _as_dict(trade.get("lastResult", {}))
	var trust: Variant = trade.get("trust", 0)
	if offer.is_empty():
		_trade_info.text = "No clan offer yet. Request one; honesty is rolled before you accept."
		_set_trade_actions(false, false)
		return
	var lines: Array[String] = []
	lines.append("%s · %s" % [str(offer.get("clanName", "Clan")), str(offer.get("terms", ""))])
	lines.append("Asks %s Gold for: %s" % [
		_num(offer.get("askingGold", "?")),
		_format_offering(offer.get("offering", [])),
	])
	lines.append("Clan trust: %s" % _num(trust))
	if not result.is_empty():
		if result.get("rejected", false) == true:
			lines.append("Rejected.")
		elif result.get("delivered", false) == true:
			lines.append("Accepted · goods delivered. Deal %s." % str(result.get("dealId", "")))
		else:
			lines.append("Accepted · BETRAYED. Gold left, goods never arrived. Deal %s." % str(result.get("dealId", "")))
	_trade_info.text = "\n".join(lines)
	_set_trade_actions(true, not result.is_empty() and result.get("rejected", false) != true)


func _update_refugee(refugees: Dictionary) -> void:
	var pending := _as_dict(refugees.get("pending", {}))
	var result := _as_dict(refugees.get("lastResult", {}))
	if not pending.is_empty():
		var sentences_raw = pending.get("interviewSentences", [])
		var sentences: Array = sentences_raw if sentences_raw is Array else []
		var lines: Array[String] = []
		for sentence_raw in sentences:
			var sentence := _as_dict(sentence_raw)
			lines.append("“%s”" % str(sentence.get("text", "")))
		var medical := _as_dict(pending.get("medical", {}))
		var health := _as_dict(medical.get("health", {}))
		lines.append("Medical: %s" % str(health.get("band", "unknown")))
		lines.append("Hidden intent is already rolled; the interview is not proof.")
		_refugee_info.text = "\n".join(lines)
		_set_gate_actions(true)
		return
	if not result.is_empty():
		var intent := str(result.get("intentId", ""))
		var outcome := "Admitted" if result.get("admitted", false) == true else "Denied"
		var sabotage := " · sabotage scheduled" if result.get("sabotageScheduled", false) == true else ""
		_refugee_info.text = "%s · intent %s%s" % [outcome, intent, sabotage]
	else:
		_refugee_info.text = "No arrival waiting. The hidden intent is rolled on arrival."
	_set_gate_actions(false)


func _update_records(records: Dictionary) -> void:
	var best := _as_dict(records.get("best", {}))
	var top_raw = records.get("top", [])
	var top: Array = top_raw if top_raw is Array else []
	if best.is_empty():
		_records_info.text = "No local record yet. Local only; no global leaderboard."
		return
	var lines: Array[String] = []
	lines.append("Best: %s days (%s ticks) · population %s · %s local record(s) · no global leaderboard" % [
		_num(best.get("survivalDays", 0)),
		_num(best.get("survivalTicks", 0)),
		_num(best.get("population", 0)),
		_num(records.get("count", 0)),
	])
	var rank: int = 1
	for row_raw in top:
		var row := _as_dict(row_raw)
		var seed_value: Variant = row.get("seed", "?")
		var seed_text: String = _num(seed_value) if (seed_value is int or seed_value is float) else str(seed_value)
		lines.append("%s. %s days · seed %s · %s" % [
			_num(rank),
			_num(row.get("survivalDays", 0)),
			seed_text,
			str(row.get("stateHash", "")).substr(0, 8),
		])
		rank += 1
	_records_info.text = "\n".join(lines)


func _update_defense(defense: Dictionary) -> void:
	var integrity := _as_dict(defense.get("integrity", {}))
	var director := _as_dict(defense.get("director", {}))
	var alert := _as_dict(defense.get("alert", {}))
	var lines: Array[String] = []
	lines.append("Integrity: %s / %s" % [_num(integrity.get("value", "—")), _num(integrity.get("max", "—"))])
	lines.append("Alert: %s · director level %s (cap %s)" % [
		_num(alert.get("value", "—")),
		_num(director.get("level", "—")),
		_num(director.get("ceiling", "—")),
	])
	var raid := _as_dict(defense.get("lastRaid", {}))
	if not raid.is_empty():
		lines.append("Last raid: %s damage at pressure %s" % [
			_format_hits(raid.get("hits", [])),
			_num(raid.get("pressure", "?")),
		])
	var sabotage := _as_dict(defense.get("lastSabotage", {}))
	if not sabotage.is_empty():
		lines.append("Last sabotage: %s" % str(sabotage.get("appliedToKernel", false)))
	var pending_raw = defense.get("pendingSabotage", [])
	var pending: Array = pending_raw if pending_raw is Array else []
	if not pending.is_empty():
		lines.append("Sabotage pending: %s" % str(pending.size()))
	_defense_info.text = "\n".join(lines)


func _update_speed(speed: Dictionary) -> void:
	var selected: int = int(speed.get("selected", 1))
	var unlocked2x: bool = speed.get("unlocked2x", false) == true
	var unlocked5x: bool = speed.get("unlocked5x", false) == true
	var factor: Variant = speed.get("wallClockFactor", selected)
	_speed_info.text = "Selected %sx · wall-clock factor %s · 2x %s · 5x %s · store not integrated" % [
		_num(selected),
		_num(factor),
		"unlocked" if (unlocked2x or unlocked5x) else "locked",
		"unlocked" if unlocked5x else "locked",
	]
	if _speed_buttons.has(1):
		_speed_buttons[1].disabled = false
	if _speed_buttons.has(2):
		_speed_buttons[2].disabled = not (unlocked2x or unlocked5x)
	if _speed_buttons.has(5):
		_speed_buttons[5].disabled = not unlocked5x


func _update_save(save: Dictionary, snapshot: Dictionary) -> void:
	var lines: Array[String] = []
	if save.is_empty():
		lines.append("No save yet. Save writes godot/data/live/sidecar_save_ui.json.")
	else:
		lines.append("Path: %s" % str(save.get("path", "")))
		lines.append("Saved tick: %s" % _num(save.get("tick", "—")))
	var command := _as_dict(snapshot.get("command", {}))
	var detail := _as_dict(command.get("detail", {}))
	if command.get("type", "") == "load" and detail.get("loaded", false) == true:
		lines.append("Loaded tick %s · hash %s" % [
			_num(detail.get("tick", "—")),
			str(detail.get("stateHash", "")).substr(0, 12),
		])
	_save_info.text = "\n".join(lines)


func _format_offering(offering: Variant) -> String:
	if not (offering is Array):
		return "—"
	var parts: Array[String] = []
	for line_raw in offering:
		if not (line_raw is Dictionary):
			continue
		var line: Dictionary = line_raw
		parts.append("%s × %s" % [_num(line.get("quantity", "?")), str(line.get("resourceId", "?"))])
	return ", ".join(parts) if not parts.is_empty() else "—"


func _format_hits(hits: Variant) -> String:
	if not (hits is Array):
		return "—"
	var parts: Array[String] = []
	for hit_raw in hits:
		if hit_raw is Dictionary:
			parts.append("%s → %s" % [_num(hit_raw.get("applied", "?")), _num(hit_raw.get("value", "?"))])
	return ", ".join(parts) if not parts.is_empty() else "—"


func _on_sidecar_unavailable(message: String) -> void:
	_status.text = "Sidecar unavailable · %s" % message
	_feedback.text = "Start: node scripts/last100-sidecar.js"
	_set_actions_enabled(false)


func _on_command_failed(message: String) -> void:
	_feedback.text = "Command failed: %s" % message


func _on_close() -> void:
	get_tree().change_scene_to_file(SCENE_BUNKER)


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel"):
		_on_close()
