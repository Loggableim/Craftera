class_name Last100BunkerInhabitants
extends RefCounted
## Presentation-only sealed crewRoster stand-ins for the bunker cutaway.
## Kenney CC0 Sprite3D bodies + UI strip portraits and local work beats.
## Not kernel residents.

const CREW_DETAIL := preload("res://scripts/crew_detail.gd")
const CREW_RIG_PREVIEW := preload("res://scripts/crew_rig_preview.gd")
const WATER_MACHINE_BEAT := preload("res://scripts/water_machine_beat.gd")

const STRIP_NAME := "InhabitantStrip"
const LIST_NAME := "InhabitantList"
const TITLE_NAME := "InhabitantTitle"
const HOLDER_NAME := "InhabitantBodies"
const MAX_SHOWN := 12
const PIXEL_SIZE := 0.012
const MOBILE_SPRITE_SCALE := 1.20
const CREW_STRIP_LAYER := 14
const CREW_DETAIL_LAYER := 30

## Armed by Seal roster so the next bunker entry plays one job beat.
static var _job_beat_armed: bool = false

## roleTag → preferred bay (falls back to dormitory / generator).
const ROLE_BAY := {
	"scavenge": "room.storage",
	"repair": "room.workshop",
	"grow": "room.hydroponics",
	"guard": "room.security",
	"care": "room.clinic",
}

const ROLE_FALLBACK_BAY := {
	"scavenge": "room.ventilation",
	"repair": "room.generator",
	"grow": "room.water-treatment",
	"guard": "room.dormitory",
	"care": "room.dormitory",
}

const JOB_VERB := {
	"scavenge": "sorting scrap",
	"repair": "patching gear",
	"grow": "tending trays",
	"guard": "watching hatch",
	"care": "checking bunks",
}


static func arm_job_beat() -> void:
	## Call from Seal roster so bunker entry shows one working Bewohner.
	_job_beat_armed = true


static func apply(root: Node) -> void:
	## Paint sealed founding looks into a bottom-left UI strip. Empty roster hides strip.
	if root == null:
		return
	Last100RunState.ensure_loaded()
	if not OS.has_feature("android") and root.has_meta("confirmed_host_work"):
		apply_host_work(root, root.get_meta("confirmed_host_snapshot", {"work": root.get_meta("confirmed_host_work")}))
		return
	var roster: Array = Last100RunState.get_crew_roster()
	var assignments := _mobile_supply_assignments() if OS.has_feature("android") else {}
	_render_crew(root, roster, assignments, OS.has_feature("android"))
	if OS.has_feature("android"):
		_ensure_supply_watch(root)


static func apply_host_work(root: Node, snapshot: Dictionary) -> void:
	## Caller supplies only a confirmed desktop snapshot, including after restore.
	if root == null:
		return
	Last100RunState.ensure_loaded()
	var work: Dictionary = snapshot.get("work", {}) if snapshot.get("work") is Dictionary else {}
	var previous_snapshot: Dictionary = root.get_meta("confirmed_host_snapshot", {})
	var known_pause: Variant = root.get_meta("confirmed_host_pause") if root.has_meta("confirmed_host_pause") else null
	var was_paused: bool = known_pause if known_pause is bool else true
	var previous_context := _host_context(previous_snapshot)
	var same_context := not previous_context.is_empty() and previous_context == _host_context(snapshot)
	var raw_pause: Variant = snapshot.get("paused")
	var host_paused: bool = raw_pause if raw_pause is bool else (was_paused if same_context else true)
	if raw_pause is bool:
		root.set_meta("confirmed_host_pause", raw_pause)
	elif not same_context and root.has_meta("confirmed_host_pause"):
		root.remove_meta("confirmed_host_pause")
	root.set_meta("confirmed_host_work", work.duplicate(true))
	root.set_meta("confirmed_host_snapshot", snapshot.duplicate(true))
	var roster: Array = Last100RunState.get_crew_roster()
	var projected := _desktop_arrival_projection(roster, snapshot)
	var display_roster: Array = projected.roster
	var assignments := _host_work_assignments(display_roster, {"work": projected.work})
	var projection := JSON.stringify([display_roster, assignments])
	var strip := root.get_node_or_null(STRIP_NAME)
	if strip != null:
		var selected := str(strip.get_meta("selected_person", ""))
		if selected.begins_with("host:"):
			var old_roster: Array = strip.get_meta("crew_roster", [])
			var old_index := _unique_crew_index(old_roster, selected)
			var new_index := _unique_crew_index(display_roster, selected)
			if _host_context(previous_snapshot) != _host_context(snapshot) or old_index < 0 or new_index < 0 or old_roster[old_index].get("arrival_id") != display_roster[new_index].get("arrival_id"):
				strip.set_meta("selected_person", "")
	if strip != null and _host_context(previous_snapshot) == _host_context(snapshot) and str(strip.get_meta("host_work_projection", "")) == projection \
			and str(strip.get_meta("supply_projection", "")) == JSON.stringify(assignments) \
			and str(strip.get_meta("roster_projection", "")) == JSON.stringify(display_roster):
		if was_paused != host_paused:
			_apply_dormitory_bodies(root, roster, assignments, false, host_paused)
		return
	_render_crew(root, display_roster, assignments, true, true, roster, host_paused)
	strip = root.get_node_or_null(STRIP_NAME)
	if strip != null:
		strip.set_meta("host_work_projection", projection)


static func _host_context(snapshot: Dictionary) -> Array:
	var defense: Dictionary = snapshot.get("defense", {}) if snapshot.get("defense") is Dictionary else {}
	var bunker: Variant = defense.get("bunkerId", snapshot.get("bunkerId"))
	var epoch: Variant = snapshot.get("sessionEpoch")
	if not bunker is String or bunker.strip_edges().is_empty() or not epoch is String or epoch.strip_edges().is_empty():
		return []
	return [bunker, epoch]


static func _desktop_arrival_projection(local_roster: Array, snapshot: Dictionary) -> Dictionary:
	var roster := local_roster.duplicate(true)
	var work: Dictionary = snapshot.get("work", {}).duplicate(true) if snapshot.get("work") is Dictionary else {}
	var residents: Array = work.get("residents", []) if work.get("residents") is Array else []
	if _host_context(snapshot).is_empty():
		return {"roster": roster, "work": work}
	var host_counts := {}
	var arrival_counts := {}
	var local_ids := {}
	for person in roster:
		if person is Dictionary:
			local_ids[str(person.get("id", ""))] = true
	for row in residents:
		if not row is Dictionary:
			continue
		for pair in [["id", host_counts], ["refugeeArrivalId", arrival_counts]]:
			var value: Variant = row.get(pair[0])
			if value is String and not value.is_empty() and value == value.strip_edges():
				pair[1][value] = int(pair[1].get(value, 0)) + 1
	for row in residents:
		if not row is Dictionary:
			continue
		var host_id: Variant = row.get("id")
		var arrival: Variant = row.get("refugeeArrivalId")
		if not host_id is String or not arrival is String or int(host_counts.get(host_id, 0)) != 1 or int(arrival_counts.get(arrival, 0)) != 1:
			continue
		if row.has("clientResidentId") and row.get("clientResidentId") != null and row.get("clientResidentId") != "":
			continue
		var card_id: String = "host:" + host_id
		if local_ids.has(card_id):
			continue
		roster.append({"id": card_id, "displayName": "Resident " + host_id, "host_arrival": true, "arrival_id": arrival})
		row["clientResidentId"] = card_id
	work["residents"] = residents
	return {"roster": roster, "work": work}


static func _host_work_assignments(roster: Array, snapshot: Dictionary) -> Dictionary:
	var local_counts := {}
	var local_string_ids := {}
	for row in roster:
		if row is Dictionary:
			var local_id := str(row.get("id", ""))
			if not local_id.strip_edges().is_empty():
				local_counts[local_id] = int(local_counts.get(local_id, 0)) + 1
				if row.get("id") is String:
					local_string_ids[local_id] = true
	var work: Dictionary = snapshot.get("work", {}) if snapshot.get("work") is Dictionary else {}
	var residents: Array = work.get("residents", []) if work.get("residents") is Array else []
	var host_counts := {}
	for row in residents:
		if row is Dictionary and row.get("clientResidentId") is String:
			var client_id: String = row["clientResidentId"]
			if not client_id.strip_edges().is_empty():
				host_counts[client_id] = int(host_counts.get(client_id, 0)) + 1
	var jobs := {}
	var job_counts := {}
	var work_jobs: Array = work.get("jobs", []) if work.get("jobs") is Array else []
	for job in work_jobs:
		if job is Dictionary and job.get("id") is String and not str(job["id"]).strip_edges().is_empty():
			var job_id: String = job["id"]
			job_counts[job_id] = int(job_counts.get(job_id, 0)) + 1
			jobs[job_id] = job
	var out := {}
	for person in roster:
		if person is Dictionary:
			out[str(person.get("id", ""))] = {"label": "Host unlinked", "room": "", "active": false}
	for row in residents:
		if not row is Dictionary or not row.get("clientResidentId") is String:
			continue
		var id: String = row["clientResidentId"]
		if id.strip_edges().is_empty() or int(host_counts.get(id, 0)) != 1 or int(local_counts.get(id, 0)) != 1 or not local_string_ids.has(id):
			continue
		var raw_job: Variant = row.get("jobId")
		if raw_job == null or (raw_job is String and raw_job.is_empty()):
			out[id] = {"label": "Unassigned", "room": "", "active": false}
		elif raw_job is String:
			var job_id: String = raw_job
			if int(job_counts.get(job_id, 0)) == 1:
				var job: Dictionary = jobs[job_id]
				var room := str(job.get("roomId", ""))
				var job_name: Variant = job.get("name")
				var label: String = job_name if job_name is String and not job_name.strip_edges().is_empty() else "Job assigned"
				out[id] = {"label": label, "room": room, "active": not room.is_empty(), "host_job": true}
			else:
				# The host confirms an assignment but supplies no usable job details.
				out[id] = {"label": "Job assigned", "room": "", "active": false}
	return out


static func _render_crew(root: Node, roster: Array, assignments: Dictionary, mobile: bool = false, desktop_paged: bool = false, body_roster: Variant = null, host_paused: bool = false) -> void:
	var strip := _ensure_strip(root, mobile, desktop_paged)
	if strip == null:
		return
	strip.set_meta("supply_projection", JSON.stringify(assignments))
	strip.set_meta("roster_projection", JSON.stringify(roster))
	if mobile:
		strip.set_meta("crew_roster", roster.duplicate(true))
		strip.set_meta("crew_assignments", assignments.duplicate(true))
	var list := strip.find_child(LIST_NAME, true, false) as HBoxContainer
	var title := strip.find_child(TITLE_NAME, true, false) as Label
	if list == null:
		return
	for child in list.get_children():
		list.remove_child(child)
		child.queue_free()
	if roster.is_empty():
		strip.set_meta("selected_person", "")
		var detail := strip.find_child("InhabitantDetail", true, false) as Control
		if detail:
			detail.hide()
		strip.visible = false
		if title:
			title.text = "Crew · none sealed"
		_clear_bodies(root)
		return
	strip.visible = true
	if title:
		title.text = "Crew · %s sealed" % str(mini(roster.size(), MAX_SHOWN))
		var leader := Last100RunState.get_crew_leader()
		if not leader.is_empty():
			title.text += " · Leader %s" % str(leader.get("displayName", ""))
	if mobile:
		_render_mobile_cards(strip)
	else:
		var shown := 0
		for row in roster:
			if shown >= MAX_SHOWN:
				break
			if not (row is Dictionary):
				continue
			var person: Dictionary = row
			list.add_child(_make_card(person, assignments.get(str(person.get("id", "")), {})))
			shown += 1
	_apply_dormitory_bodies(root, body_roster if body_roster is Array else roster, assignments, mobile and not desktop_paged, host_paused)
	if mobile and not desktop_paged:
		_fit_mobile_strip(root)


static func _mobile_supply_assignments() -> Dictionary:
	var rows := [
		["Air", "room.ventilation", Last100RunState.ventilation_state()],
		["Water", "room.water-treatment", Last100RunState.water_treatment_state()],
		["Food", "room.hydroponics", Last100RunState.hydroponics_state()],
	]
	var counts := {}
	for row in rows:
		var id := str(row[2].get("operatorId", "")).strip_edges()
		if not id.is_empty():
			counts[id] = int(counts.get(id, 0)) + 1
	var out := {}
	for row in rows:
		var id := str(row[2].get("operatorId", "")).strip_edges()
		if id.is_empty():
			continue
		if int(counts[id]) > 1:
			out[id] = {"label": "Assignment conflict", "room": "", "active": false}
		else:
			var active := bool(row[2].get("active", false))
			out[id] = {"label": str(row[0]) if active else "%s · paused" % str(row[0]), "room": str(row[1]), "active": active}
	return out


static func _ensure_supply_watch(root: Node) -> void:
	var strip := root.get_node_or_null(STRIP_NAME)
	if strip == null or strip.has_node("SupplyAssignmentWatch"):
		return
	var timer := Timer.new()
	timer.name = "SupplyAssignmentWatch"
	timer.wait_time = 0.5
	timer.autostart = true
	timer.process_mode = Node.PROCESS_MODE_ALWAYS
	timer.timeout.connect(_refresh_mobile_supply.bind(root))
	strip.add_child(timer)


static func _refresh_mobile_supply(root: Node) -> void:
	if not is_instance_valid(root):
		return
	var strip := root.get_node_or_null(STRIP_NAME)
	if strip == null:
		return
	var assignments := _mobile_supply_assignments()
	var roster := Last100RunState.get_crew_roster()
	if str(strip.get_meta("supply_projection", "")) == JSON.stringify(assignments) and str(strip.get_meta("roster_projection", "")) == JSON.stringify(roster):
		_fit_mobile_strip(root)
		return
	_render_crew(root, roster, assignments, bool(strip.get_meta("mobile_layout", false)))


static func _make_card(person: Dictionary, assignment: Dictionary = {}, mobile: bool = false, strip: CanvasLayer = null) -> Control:
	var card := VBoxContainer.new()
	card.set_meta("person_id", str(person.get("id", "")))
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if mobile and strip:
		card.mouse_filter = Control.MOUSE_FILTER_STOP
		card.focus_mode = Control.FOCUS_ALL
		card.gui_input.connect(_select_crew_from_input.bind(strip, str(person.get("id", ""))))
	card.add_theme_constant_override("separation", 2)
	card.custom_minimum_size = Vector2(194, 0) if mobile else Vector2(56, 78)
	card.add_child(Last100BewohnerPortrait.make_ui_portrait(person, Vector2(48, 52)))
	var name := Label.new()
	name.text = str(person.get("displayName", "Bewohner"))
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.add_theme_font_size_override("font_size", 26 if mobile else 10)
	if mobile:
		name.clip_text = true
		name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	name.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	name.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(name)
	var role := Label.new()
	role.text = "%s · %s" % [
		str(person.get("archetype", "generalist")),
		str(assignment.get("label", person.get("roleTag", "scavenge"))),
	]
	if mobile:
		role.text = str(assignment.get("label", person.get("roleTag", "scavenge")))
		if strip and not bool(strip.get_meta("desktop_paged", false)) and assignment.is_empty():
			role.text = "Unassigned"
		role.clip_text = true
		role.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	role.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var role_font_size := 26 if mobile else 9
	if mobile and strip and bool(strip.get_meta("desktop_paged", false)):
		# Keep the existing card bounds while fitting ordinary host job names.
		var font: Font = role.get_theme_font("font")
		while role_font_size > 21 and font.get_string_size(role.text, HORIZONTAL_ALIGNMENT_LEFT, -1, role_font_size).x > 194.0:
			role_font_size -= 1
	role.add_theme_font_size_override("font_size", role_font_size)
	role.modulate = Color(0.85, 0.82, 0.72, 1)
	role.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	role.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(role)
	return card


static func _ensure_strip(root: Node, mobile: bool = false, desktop_paged: bool = false) -> CanvasLayer:
	var existing := root.get_node_or_null(STRIP_NAME) as CanvasLayer
	if existing:
		if bool(existing.get_meta("mobile_layout", false)) == mobile and bool(existing.get_meta("desktop_paged", false)) == desktop_paged:
			return existing
		var old_panel := existing.find_child("InhabitantPanel", true, false) as PanelContainer
		var old_viewport := existing.get_viewport()
		if old_viewport and old_panel:
			var old_cb := _layout_strip.bind(old_panel)
			if old_viewport.size_changed.is_connected(old_cb):
				old_viewport.size_changed.disconnect(old_cb)
		root.remove_child(existing)
		existing.queue_free()
	var strip := CanvasLayer.new()
	strip.name = STRIP_NAME
	strip.set_meta("mobile_layout", mobile)
	strip.set_meta("desktop_paged", desktop_paged)
	strip.layer = CREW_STRIP_LAYER
	var panel := PanelContainer.new()
	panel.name = "InhabitantPanel"
	panel.anchor_left = 0.0
	panel.anchor_top = 1.0
	panel.anchor_right = 0.0
	panel.anchor_bottom = 1.0
	if desktop_paged:
		panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
		panel.offset_left = 312.0
		panel.offset_top = -172.0
		panel.offset_right = 732.0
		panel.offset_bottom = -12.0
	else:
		panel.offset_left = 12.0
		panel.offset_top = -350.0 if mobile else -186.0
		panel.offset_right = 460.0
		panel.offset_bottom = -76.0
	var panel_style := StyleBoxFlat.new()
	panel_style.bg_color = Color(0.06, 0.08, 0.09, 0.88)
	panel_style.border_color = Color(0.28, 0.36, 0.38, 0.9)
	panel_style.set_border_width_all(1)
	panel_style.set_corner_radius_all(8)
	panel_style.set_content_margin_all(0)
	panel.add_theme_stylebox_override("panel", panel_style)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 8)
	margin.add_theme_constant_override("margin_right", 8)
	margin.add_theme_constant_override("margin_top", 6)
	margin.add_theme_constant_override("margin_bottom", 6)
	panel.add_child(margin)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 4)
	margin.add_child(column)
	var title := Label.new()
	title.name = TITLE_NAME
	title.text = "Crew · none sealed"
	title.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title.add_theme_font_size_override("font_size", 11)
	title.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	column.add_child(title)
	if mobile:
		title.add_theme_font_size_override("font_size", 16 if desktop_paged else 26)
		title.focus_mode = Control.FOCUS_CLICK
		title.clip_text = true
		title.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		var nav := HBoxContainer.new()
		nav.name = "InhabitantNav"
		nav.add_theme_constant_override("separation", 8)
		column.add_child(nav)
		for spec in [["InhabitantPrev", "‹", -1], ["InhabitantNext", "›", 1]]:
			var button := Button.new()
			button.name = spec[0]
			button.text = spec[1]
			button.custom_minimum_size = Vector2(56, 36) if desktop_paged else Vector2(96, 96)
			button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			button.add_theme_font_size_override("font_size", 20 if desktop_paged else 32)
			button.pressed.connect(_change_crew_page.bind(strip, int(spec[2])))
			nav.add_child(button)
	var list := HBoxContainer.new()
	list.name = LIST_NAME
	list.add_theme_constant_override("separation", 8)
	list.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(list)
	strip.add_child(panel)
	if mobile:
		var detail := CREW_DETAIL.new()
		detail.name = "InhabitantDetail"
		detail.hide()
		detail.close_requested.connect(_close_crew_detail.bind(strip))
		detail.person_requested.connect(_open_crew_detail.bind(strip, false))
		strip.add_child(detail)
		detail.ready.connect(_bind_crew_detail_controller.bind(detail, strip))
	root.add_child(strip)
	_layout_strip(panel)
	var viewport := panel.get_viewport()
	if viewport:
		var layout_cb := _layout_strip.bind(panel)
		if not viewport.size_changed.is_connected(layout_cb):
			viewport.size_changed.connect(layout_cb)
		var exit_cb := _disconnect_strip_resize.bind(viewport, panel)
		if not panel.tree_exiting.is_connected(exit_cb):
			panel.tree_exiting.connect(exit_cb)
	return strip


static func _disconnect_strip_resize(viewport: Variant, panel: Variant) -> void:
	if not is_instance_valid(viewport) or not (viewport is Viewport):
		return
	var cb := _layout_strip.bind(panel)
	if (viewport as Viewport).size_changed.is_connected(cb):
		(viewport as Viewport).size_changed.disconnect(cb)


static func _layout_strip(panel: Variant) -> void:
	if not is_instance_valid(panel) or not (panel is PanelContainer):
		return
	var panel_ctrl := panel as PanelContainer
	var strip := panel_ctrl.get_parent() as CanvasLayer
	if strip and (bool(strip.get_meta("mobile_layout", false)) or bool(strip.get_meta("desktop_paged", false))):
		return
	var viewport := panel_ctrl.get_viewport()
	var size: Vector2 = viewport.get_visible_rect().size if viewport else Vector2(1280.0, 720.0)
	if size.x <= 0.0 or size.y <= 0.0:
		size = Vector2(1280.0, 720.0)
	var phone := (
		Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if phone:
		# Park the decorative crew strip on the right, clear of the bottom
		# scene-flow buttons and the Power/Water/Air toggles.
		panel_ctrl.offset_left = size.x - 584.0
		panel_ctrl.offset_top = -220.0
		panel_ctrl.offset_right = size.x - 12.0
		panel_ctrl.offset_bottom = -104.0
	else:
		# Desktop: also keep the decorative strip clear of the bottom flow bar.
		panel_ctrl.offset_left = size.x - 480.0
		panel_ctrl.offset_top = -220.0
		panel_ctrl.offset_right = size.x - 12.0
		panel_ctrl.offset_bottom = -104.0


static func _change_crew_page(strip: CanvasLayer, delta: int) -> void:
	if not is_instance_valid(strip):
		return
	strip.set_meta("crew_page", int(strip.get_meta("crew_page", 0)) + delta)
	_render_mobile_cards(strip)


static func _unique_crew_index(roster: Array, person_id: String) -> int:
	if person_id.strip_edges().is_empty():
		return -1
	var found := -1
	for index in range(roster.size()):
		var row: Variant = roster[index]
		if row is Dictionary and str(row.get("id", "")) == person_id:
			if found >= 0 or not row.get("id") is String:
				return -1
			found = index
	return found


static func _select_crew_from_input(event: InputEvent, strip: CanvasLayer, person_id: String) -> void:
	if (event is InputEventScreenTouch and event.pressed) or (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or event.is_action_pressed("ui_accept") or (event is InputEventJoypadButton and event.pressed and event.button_index == JOY_BUTTON_A):
		_open_crew_detail(person_id, strip, true)


static func _bind_crew_detail_controller(detail: Control, strip: CanvasLayer) -> void:
	detail.back.gui_input.connect(_crew_back_controller.bind(strip))


static func _open_crew_detail(person_id: String, strip: CanvasLayer, focus_back: bool) -> void:
	var roster: Array = strip.get_meta("crew_roster", [])
	if _unique_crew_index(roster, person_id) < 0:
		return
	strip.set_meta("selected_person", person_id)
	_render_mobile_cards(strip)
	var back := strip.find_child("InhabitantDetailBack", true, false) as Button
	if focus_back and back:
		back.call_deferred("grab_focus")


static func _crew_back_controller(event: InputEvent, strip: CanvasLayer) -> void:
	# Some existing input maps have no controller binding for ui_accept.
	if event is InputEventJoypadButton and event.pressed and event.button_index == JOY_BUTTON_A and not event.is_action("ui_accept"):
		_close_crew_detail(strip)


static func _visible_crew_count(strip: CanvasLayer, roster: Array) -> int:
	return roster.size() if bool(strip.get_meta("desktop_paged", false)) else mini(roster.size(), MAX_SHOWN)


static func _close_crew_detail(strip: CanvasLayer, restore_focus: bool = true) -> void:
	var selected := str(strip.get_meta("selected_person", ""))
	var roster: Array = strip.get_meta("crew_roster", [])
	var index := _unique_crew_index(roster, selected)
	if index >= 0 and index < _visible_crew_count(strip, roster):
		strip.set_meta("crew_page", floori(float(index) / float(int(strip.get_meta("crew_per_page", 2)))))
	strip.set_meta("selected_person", "")
	var detail := strip.get_node("InhabitantDetail") as Control
	detail.hide()
	_render_mobile_cards(strip)
	var list := strip.find_child(LIST_NAME, true, false)
	if restore_focus and list and index >= 0 and index < _visible_crew_count(strip, roster):
		for card in list.get_children():
			if card is Control and str(card.get_meta("person_id", "")) == selected:
				card.call_deferred("grab_focus")
				break


static func _render_mobile_cards(strip: CanvasLayer) -> void:
	var list := strip.find_child(LIST_NAME, true, false) as HBoxContainer
	var title := strip.find_child(TITLE_NAME, true, false) as Label
	var prev := strip.find_child("InhabitantPrev", true, false) as Button
	var next := strip.find_child("InhabitantNext", true, false) as Button
	var nav := strip.find_child("InhabitantNav", true, false) as Control
	var detail := strip.find_child("InhabitantDetail", true, false) as Control
	var overview := strip.find_child("InhabitantPanel", true, false) as Control
	if list == null or prev == null or next == null:
		return
	for child in list.get_children():
		list.remove_child(child)
		child.queue_free()
	var roster: Array = strip.get_meta("crew_roster", [])
	var assignments: Dictionary = strip.get_meta("crew_assignments", {})
	var selected := str(strip.get_meta("selected_person", ""))
	var selected_row := {}
	var selected_index := _unique_crew_index(roster, selected)
	if selected_index >= 0 and selected_index < _visible_crew_count(strip, roster):
		selected_row = roster[selected_index]
	if selected_row.is_empty():
		strip.set_meta("selected_person", "")
	var showing_detail := not selected_row.is_empty()
	var viewport := strip.get_viewport()
	var focus := viewport.gui_get_focus_owner() if viewport else null
	var focus_was_in_detail := detail and detail.visible and focus and detail.is_ancestor_of(focus)
	strip.layer = CREW_DETAIL_LAYER if showing_detail else CREW_STRIP_LAYER
	overview.visible = not showing_detail
	if nav: nav.visible = not showing_detail
	list.visible = not showing_detail
	var total := _visible_crew_count(strip, roster)
	if detail: detail.visible = showing_detail
	if showing_detail and detail:
		var desktop := bool(strip.get_meta("desktop_paged", false))
		var selected_assignment: Dictionary = assignments.get(selected, {})
		var post := _crew_detail_post(selected_row, selected_assignment, desktop)
		var presentations: Array = []
		for row in roster.slice(0, total):
			if row is Dictionary:
				var id := str(row.get("id", ""))
				presentations.append({
					"id": id,
					"name": str(row.get("displayName", "Bewohner")),
					"post": _crew_detail_post(row, assignments.get(id, {}), desktop),
					"selectable": _unique_crew_index(roster, id) >= 0,
				})
		var current_room := str(selected_assignment.get("room", ""))
		detail.display(roster.slice(0, total), selected_row, post, _crew_detail_status(post, selected_assignment, desktop), presentations, _crew_detail_routes(strip, desktop, current_room))
		return
	var per_page := int(strip.get_meta("crew_per_page", 2))
	var pages := maxi(1, ceili(float(total) / float(per_page)))
	var page := clampi(int(strip.get_meta("crew_page", 0)), 0, pages - 1)
	strip.set_meta("crew_page", page)
	prev.disabled = page == 0
	next.disabled = page >= pages - 1
	_update_crew_heading(strip, total, page, per_page)
	if focus_was_in_detail:
		title.call_deferred("grab_focus")
	for index in range(page * per_page, mini(page * per_page + per_page, total)):
		if roster[index] is Dictionary:
			var person: Dictionary = roster[index]
			var card := _make_card(person, assignments.get(str(person.get("id", "")), {}), true, strip)
			card.custom_minimum_size.x = float(strip.get_meta("crew_card_width", 194.0))
			list.add_child(card)

static func _crew_detail_post(person: Dictionary, assignment: Dictionary, desktop: bool) -> String:
	if not desktop and assignment.is_empty():
		return "Unassigned"
	return str(assignment.get("label", person.get("roleTag", "scavenge")))


static func _crew_detail_status(post: String, assignment: Dictionary, desktop: bool) -> String:
	if post == "Unassigned":
		return "No post assigned"
	if desktop:
		return "No confirmed host link" if post == "Host unlinked" else ""
	if assignment.get("active", false):
		return "Ready for the next shift"
	return "Next shift is paused"


static func _crew_detail_routes(strip: CanvasLayer, desktop: bool, current_room: String) -> Array:
	var root := strip.get_parent()
	if desktop:
		var work := root.get_node_or_null("HostReportStub/WorkButton") as Button
		if work and work.is_visible_in_tree() and not work.disabled:
			return [{"label": "Open Work", "open": _open_crew_work.bind(strip, work)}]
		return []
	var actions := root.get_node_or_null("ScavengeDemo")
	if actions == null:
		return []
	var routes: Array = []
	for station in [
		["ventilation_requested", "Air assignments", "room.ventilation"],
		["water_treatment_requested", "Water assignments", "room.water-treatment"],
		["hydroponics_requested", "Food assignments", "room.hydroponics"],
	]:
		var signal_name := StringName(station[0])
		if not actions.has_signal(signal_name) or actions.get_signal_connection_list(signal_name).is_empty():
			continue
		if station[2] == "room.hydroponics" and not Last100RunState.has_built_room(station[2]):
			continue
		var route := {"label": station[1], "open": _open_crew_station.bind(strip, actions, signal_name)}
		if station[2] == current_room:
			route["primary"] = true
			routes.push_front(route)
		else:
			routes.append(route)
	return routes


static func _open_crew_station(strip: CanvasLayer, actions: Node, signal_name: StringName) -> void:
	_close_crew_detail(strip, false)
	actions.emit_signal(signal_name)


static func _open_crew_work(strip: CanvasLayer, work: Button) -> void:
	if is_instance_valid(work) and work.is_visible_in_tree() and not work.disabled:
		_close_crew_detail(strip, false)
		work.pressed.emit()


static func _fit_mobile_strip(root: Node) -> void:
	## Keep the strip wide unless a confirmed mobile worker projects behind it.
	if not is_instance_valid(root):
		return
	var strip := root.get_node_or_null(STRIP_NAME) as CanvasLayer
	var holder := root.get_node_or_null("BunkerShell/InhabitantBodies") as Node3D
	var camera := root.get_viewport().get_camera_3d() if root.get_viewport() else null
	if strip == null or holder == null or camera == null or bool(strip.get_meta("desktop_paged", false)):
		return
	var panel := strip.find_child("InhabitantPanel", true, false) as Control
	var list := strip.find_child(LIST_NAME, true, false) as HBoxContainer
	if panel == null or list == null:
		return
	var assignments: Dictionary = strip.get_meta("crew_assignments", {})
	var roster: Array = strip.get_meta("crew_roster", [])
	var food_summary := ""
	var food_bounds := Rect2()
	var food_matches := 0
	var bounds: Array[Rect2] = []
	for body in holder.get_children():
		var id := str(body.get_meta("person_id", ""))
		var assignment: Dictionary = assignments.get(id, {})
		if str(assignment.get("room", "")).is_empty():
			continue
		var label := body.get_node_or_null("Name") as Label3D
		var sprite := body.get_node_or_null("Sprite") as Sprite3D
		if label:
			var font: Font = label.font if label.font else ThemeDB.fallback_font
			var text_size := font.get_multiline_string_size(label.text, HORIZONTAL_ALIGNMENT_CENTER, -1, label.font_size)
			var pixels := text_size + Vector2.ONE * float(label.outline_size * 2)
			var projected := _crew_projection_envelope(camera, label, pixels * label.pixel_size)
			bounds.append(projected)
			if str(assignment.get("room", "")) == "room.hydroponics":
				var roster_index := _unique_crew_index(roster, id)
				if roster_index >= 0:
					food_matches += 1
					food_summary = "%s · %s" % [str(assignment.get("label", "Food")), str(roster[roster_index].get("displayName", "Bewohner"))]
					food_bounds = projected
		var rig := body.get_node_or_null("CrewRigPreview") as Node3D
		if rig:
			bounds.append(rig.screen_bounds(camera))
		elif sprite and sprite.texture:
			bounds.append(_crew_projection_envelope(camera, sprite, Vector2(sprite.texture.get_size()) * sprite.pixel_size))
	var actions := root.get_node_or_null("ScavengeDemo")
	if food_matches != 1 or actions == null or not _crew_overlaps_action(actions, food_bounds, actions):
		food_summary = ""
	strip.set_meta("food_summary", food_summary)
	var top_left := panel.get_global_rect().position
	var height := maxf(panel.size.y, 280.0)
	var width := 224.0
	for candidate_width in [448.0, 332.0, 224.0]:
		var candidate := Rect2(top_left, Vector2(candidate_width, height))
		var clear := true
		for bound in bounds:
			if candidate.intersects(bound.grow(8.0)):
				clear = false
				break
		if clear:
			width = candidate_width
			break
	var per_page := 1 if width < 300.0 else 2
	var old_per := int(strip.get_meta("crew_per_page", 2))
	var card_width := 150.0 if width == 332.0 else 194.0
	strip.set_meta("crew_card_width", card_width)
	if per_page != old_per:
		var first_index := int(strip.get_meta("crew_page", 0)) * old_per
		var focused := root.get_viewport().gui_get_focus_owner()
		var focused_id := ""
		if focused and focused.get_parent() == list:
			focused_id = str(focused.get_meta("person_id", ""))
			var focused_index := _unique_crew_index(roster, focused_id)
			if focused_index >= 0 and focused_index < _visible_crew_count(strip, roster):
				first_index = focused_index
		strip.set_meta("crew_per_page", per_page)
		strip.set_meta("crew_page", floori(float(first_index) / float(per_page)))
		_render_mobile_cards(strip)
		if not focused_id.is_empty():
			for card in list.get_children():
				if card is Control and str(card.get_meta("person_id", "")) == focused_id:
					card.call_deferred("grab_focus")
					break
	else:
		for card in list.get_children():
			if card is Control:
				card.custom_minimum_size.x = card_width
	panel.offset_right = panel.offset_left + width
	if str(strip.get_meta("selected_person", "")).is_empty():
		var count := _visible_crew_count(strip, roster)
		_update_crew_heading(strip, count, int(strip.get_meta("crew_page", 0)), per_page)


static func _update_crew_heading(strip: CanvasLayer, total: int, page: int, per_page: int) -> void:
	var title := strip.find_child(TITLE_NAME, true, false) as Label
	var prev := strip.find_child("InhabitantPrev", true, false) as Button
	var next := strip.find_child("InhabitantNext", true, false) as Button
	if title == null or prev == null or next == null:
		return
	var summary := str(strip.get_meta("food_summary", ""))
	var pages := maxi(1, ceili(float(total) / float(per_page)))
	if summary.is_empty():
		title.text = "Crew %d–%d / %d" % [page * per_page + 1, mini(page * per_page + per_page, total), total]
		prev.text = "‹"
		next.text = "›"
	else:
		title.text = summary
		prev.text = "‹ %d/%d" % [page + 1, pages]
		next.text = "%d/%d ›" % [page + 1, pages]


static func _crew_overlaps_action(node: Node, projected: Rect2, root: Node) -> bool:
	if node is Control and node.is_visible_in_tree() and (node is BaseButton or node.name == &"MobileActionRail"):
		var rect: Rect2 = node.get_global_rect()
		var ancestor := node.get_parent()
		while ancestor != null and ancestor != root:
			if ancestor is ScrollContainer:
				rect = rect.intersection(ancestor.get_global_rect())
			ancestor = ancestor.get_parent()
		if rect.has_area() and rect.intersects(projected):
			return true
	for child in node.get_children():
		if _crew_overlaps_action(child, projected, root):
			return true
	return false


static func _crew_projection_envelope(camera: Camera3D, item: Node3D, size: Vector2) -> Rect2:
	# A square around the billboard remains conservative during the step tilt.
	var half := maxf(size.x, size.y) * 0.5
	var scale := item.global_basis.get_scale()
	var result := Rect2()
	var first := true
	for x in [-half, half]:
		for y in [-half, half]:
			var world: Vector3 = item.global_position + camera.global_basis.x * x * scale.x + camera.global_basis.y * y * scale.y
			var point := camera.unproject_position(world)
			if first:
				result = Rect2(point, Vector2.ZERO)
				first = false
			else:
				result = result.expand(point)
	return result


static func _clear_bodies(root: Node) -> void:
	var machine := root.get_node_or_null("WaterMachineBeat")
	if machine:
		machine.reset()
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	# A cleared roster must cancel any detached-scene projection.
	if rooms.has_meta("pending_crew_bodies"):
		rooms.remove_meta("pending_crew_bodies")
	# Also remove the legacy dormitory holder when refreshing an existing scene.
	for parent in [rooms.get_parent(), rooms, rooms.get_node_or_null("room.dormitory")]:
		if parent == null:
			continue
		var old: Node = parent.get_node_or_null(HOLDER_NAME)
		if old:
			parent.remove_child(old)
			old.queue_free()


static func _apply_dormitory_bodies(root: Node, roster: Array, assignments: Dictionary = {}, mobile_layout: bool = false, host_paused: bool = false) -> void:
	var rooms := root.get_node_or_null("BunkerShell/Rooms") as Node3D
	if rooms == null:
		return
	# Host snapshots can arrive while the packed scene is still detached. Keep
	# the latest projection and create animated bodies once rooms enter the tree.
	if not rooms.is_inside_tree():
		rooms.set_meta("pending_crew_bodies", [root, roster.duplicate(true), assignments.duplicate(true), mobile_layout, host_paused])
		if not rooms.has_meta("pending_crew_entry"):
			rooms.set_meta("pending_crew_entry", true)
			rooms.tree_entered.connect(func() -> void:
				if not is_instance_valid(rooms):
					return
				rooms.remove_meta("pending_crew_entry")
				var pending: Array = rooms.get_meta("pending_crew_bodies", [])
				rooms.remove_meta("pending_crew_bodies")
				if pending.size() == 5 and is_instance_valid(pending[0]):
					_apply_dormitory_bodies(pending[0], pending[1], pending[2], pending[3], pending[4])
			, CONNECT_ONE_SHOT | CONNECT_DEFERRED)
		return
	# Retain the visible position only for an explicitly safe, same-bay move.
	var previous := {}
	var prior_counts := {}
	var roster_counts := {}
	for row in roster:
		if row is Dictionary and row.get("id") is String and not str(row["id"]).strip_edges().is_empty():
			var row_id: String = row["id"]
			roster_counts[row_id] = int(roster_counts.get(row_id, 0)) + 1
	var old_holder := rooms.get_parent().get_node_or_null(HOLDER_NAME) as Node3D
	var route_context: Array = ["offline"]
	if root.has_meta("confirmed_host_snapshot"):
		route_context = _host_context(root.get_meta("confirmed_host_snapshot"))
	var same_route_context: bool = old_holder != null and not route_context.is_empty() and old_holder.get_meta("crew_route_context", []) == route_context
	if old_holder:
		for old in old_holder.get_children():
			if old is Node3D and old.has_meta("person_id") and old.has_meta("job_room"):
				var old_room: Node3D = old.get_meta("job_room")
				if is_instance_valid(old_room):
					var old_id := str(old.get_meta("person_id"))
					prior_counts[old_id] = int(prior_counts.get(old_id, 0)) + 1
					previous[old_id] = {"room": old_room, "global": old.global_position, "label": str(old.get_meta("assignment_label", "")), "standard_sprite": not old.has_node("CrewRigPreview"), "gallery_route": bool(old.get_meta("crew_gallery_route", false)), "local_beat": bool(old.get_meta("crew_local_beat", false)), "home_global": old_holder.to_global(old.get_meta("home_pos", old.position))}
	_clear_bodies(root)
	if roster.is_empty():
		return
	var holder := Node3D.new()
	holder.name = HOLDER_NAME
	holder.set_meta("crew_route_context", route_context.duplicate())
	rooms.get_parent().add_child(holder)
	var room_counts := {}
	var room_has_post := {}
	var ordered: Array = []
	for assigned in [true, false]:
		for row in roster:
			if row is Dictionary and assignments.has(str(row.get("id", ""))) == assigned:
				ordered.append(row)
	for i in range(mini(ordered.size(), 10)):
		if not ordered[i] is Dictionary:
			continue
		var person: Dictionary = ordered[i]
		var assignment: Dictionary = assignments.get(str(person.get("id", "")), {}).duplicate(true)
		var no_mobile_post := mobile_layout and assignment.is_empty()
		var room: Node3D = null
		var requested := str(assignment.get("room", ""))
		if not requested.is_empty():
			var candidate := rooms.get_node_or_null(requested) as Node3D
			if candidate != null and _room_is_operational(candidate):
				room = candidate
			else:
				assignment["active"] = false
				# A missing local room is not evidence that the host paused a job.
				if not bool(assignment.get("host_job", false)) and not str(assignment.get("label", "")).ends_with(" · paused"):
					assignment["label"] = "%s · paused" % str(assignment.get("label", ""))
		if room == null:
			room = _resolve_job_room(rooms, str(person.get("roleTag", "scavenge")))
		if room == null:
			continue
		var ordinal := int(room_counts.get(room.name, 0))
		room_counts[room.name] = ordinal + 1
		if not assignment.is_empty():
			room_has_post[room.name] = true
		# The leftmost water slot projects under the mobile crew panel. Rotate
		# the four existing in-room slots, keeping every occupant distinct.
		var slot := (ordinal + 2) % 4 if mobile_layout and str(room.name) == "room.water-treatment" else (ordinal % 4)
		var body := _make_sprite_body(person, i, assignment, host_paused, mobile_layout)
		# Separate adjacent labels without moving the resident or changing identity.
		if no_mobile_post:
			# Unassigned founders have no current task; a single centered name
			# fits each slot without the opposing offsets crossing neighboring labels.
			var name_label := body.get_node("Name") as Label3D
			name_label.text = str(person.get("displayName", "Bewohner"))
			if room_has_post.has(room.name):
				name_label.position.x = 0.5
		elif str(room.name) != "room.water-treatment":
			var name_label := body.get_node("Name") as Label3D
			name_label.position.x = -0.5 if slot % 2 == 0 else 0.5
		holder.add_child(body)
		# Four slots fit inside a bay. Front depth avoids the room's door frame.
		var depth := (3.58 if body.has_node("CrewRigPreview") else 3.2) + 0.14 * float(ordinal / 4)
		var room_local := Vector3(-2.25 + float(slot) * 1.5, -1.86, depth)
		var destination := holder.to_local(room.to_global(room_local))
		body.position = destination
		body.set_meta("job_room", room)
		body.set_meta("supply_active", bool(assignment.get("active", false)))
		if mobile_layout and not host_paused and bool(assignment.get("active", false)) and str(room.name) == "room.water-treatment":
			var machine := root.get_node_or_null("WaterMachineBeat")
			if machine == null:
				var filter := room.get_node_or_null("Props/FilterUnit") as CSGBox3D
				if filter:
					machine = WATER_MACHINE_BEAT.new()
					machine.name = "WaterMachineBeat"
					root.add_child(machine)
					machine.configure(filter)
			if machine:
				machine.bind(body)
				body.set_meta("water_machine_beat", machine)
		body.set_meta("assignment_label", str(assignment.get("label", "")))
		body.set_meta("home_pos", destination)
		_start_idle_motion(root, body, i)
		var old: Dictionary = previous.get(str(person.get("id", "")), {})
		var same_bay: bool = not old.is_empty() and old.get("room") == room
		var changed_job := str(old.get("label", "")) != str(assignment.get("label", ""))
		var old_position: Vector3 = holder.to_local(old.get("global", body.global_position))
		var person_id := str(person.get("id", ""))
		var old_room: Node3D = old.get("room") as Node3D
		var route_rooms := ["room.ventilation", "room.water-treatment"]
		var cross_gallery: bool = same_route_context and old_room != null and old_room != room and route_rooms.has(str(old_room.name)) and route_rooms.has(str(room.name)) \
				and int(roster_counts.get(person_id, 0)) == 1 and int(prior_counts.get(person_id, 0)) == 1 \
				and bool(old.get("standard_sprite", false)) and not body.has_node("CrewRigPreview") \
				and absf(old_position.y - destination.y) < 0.01 and absf(old_position.z - destination.z) < 0.01 \
				and absf(destination.z - 3.2) < 0.01
		var same_gallery_post: bool = mobile_layout and route_context == ["offline"] and same_route_context and same_bay \
				and bool(old.get("gallery_route", false)) and bool(old.get("standard_sprite", false)) and not body.has_node("CrewRigPreview") \
				and int(roster_counts.get(person_id, 0)) == 1 and int(prior_counts.get(person_id, 0)) == 1 \
				and str(old.get("label", "")).trim_suffix(" · paused") == str(assignment.get("label", "")).trim_suffix(" · paused") \
				and absf(old_position.y - destination.y) < 0.01 and absf(old_position.z - destination.z) < 0.01
		var same_local_post: bool = mobile_layout and route_context == ["offline"] and same_route_context and same_bay \
				and bool(old.get("local_beat", false)) and bool(old.get("standard_sprite", false)) and not body.has_node("CrewRigPreview") \
				and int(roster_counts.get(person_id, 0)) == 1 and int(prior_counts.get(person_id, 0)) == 1 \
				and str(old.get("label", "")).trim_suffix(" · paused") == str(assignment.get("label", "")).trim_suffix(" · paused") \
				and holder.to_local(old.get("home_global", body.global_position)).distance_to(destination) < 0.01 \
				and absf(old_position.y - destination.y) < 0.01 and absf(old_position.z - destination.z) < 0.01
		if (same_gallery_post or same_local_post) and not host_paused and not bool(assignment.get("active", false)):
			body.position = old_position
			if same_gallery_post:
				body.set_meta("crew_gallery_route", true)
			if same_local_post:
				body.set_meta("crew_local_beat", true)
		if not host_paused and (same_bay or cross_gallery) and changed_job and bool(assignment.get("active", false)) and old_position.distance_to(destination) > 0.05:
			body.position = old_position
			_walk_to_slot(root, rooms, room, body, person, destination)
			if cross_gallery or same_gallery_post:
				body.set_meta("crew_gallery_route", true)
				var route_lifetime := body.create_tween()
				route_lifetime.tween_interval(maxf(0.35, old_position.distance_to(destination) / 2.5))
				route_lifetime.tween_callback(func():
					if is_instance_valid(body):
						body.remove_meta("crew_gallery_route")
				)
			if (cross_gallery or same_gallery_post) and mobile_layout:
				# The moving figure can enter the panel area after the first layout pass.
				var fit := body.create_tween()
				fit.tween_method(func(_progress: float):
					if is_instance_valid(root):
						_fit_mobile_strip(root)
				, 0.0, 1.0, maxf(0.35, old_position.distance_to(destination) / 2.5))
		elif not host_paused and not no_mobile_post and (assignment.is_empty() or bool(assignment.get("active", false))):
			_play_job_beat(root, rooms, room, body, person)
	_job_beat_armed = false


static func _sprite_foot_offset(sprite: Sprite3D) -> Vector2:
	if sprite.texture == null:
		return Vector2.ZERO
	var cache: Dictionary = sprite.get_meta("foot_offsets", {})
	var key := sprite.texture.get_instance_id()
	if cache.has(key):
		return cache[key]
	var image := sprite.texture.get_image()
	var size := sprite.texture.get_size()
	var foot := Vector2(0, -size.y * 0.5)
	if image != null and (not image.is_compressed() or image.decompress() == OK):
		for y in range(image.get_height() - 1, -1, -1):
			var count := 0
			var sum_x := 0.0
			for x in range(image.get_width()):
				if image.get_pixel(x, y).a > 0.01:
					count += 1
					sum_x += float(x) + 0.5
			if count > 0:
				foot = Vector2(sum_x / float(count) - size.x * 0.5, size.y * 0.5 - float(y + 1))
				break
	if sprite.get_meta("crew_field_art", false):
		foot.x = 0.0
	cache[key] = foot
	sprite.set_meta("foot_offsets", cache)
	return foot


static func _set_sprite_lean(sprite: Sprite3D, angle: float) -> void:
	if not is_instance_valid(sprite):
		return
	sprite.rotation.z = angle
	var offset := _sprite_foot_offset(sprite)
	var foot := Vector2(offset.x * sprite.scale.x, offset.y * sprite.scale.y).rotated(angle) * sprite.pixel_size
	sprite.position.x = -foot.x
	sprite.position.y = -foot.y


static func _set_sprite_pose(sprite: Sprite3D, person: Dictionary, pose: String) -> void:
	if not is_instance_valid(sprite):
		return
	var prior: Variant = sprite.get_meta("crew_walk_frames") if sprite.has_meta("crew_walk_frames") else null
	var body := sprite.get_parent()
	var frames: Array[Texture2D] = []
	if pose == "walk" and body and not body.has_node("CrewRigPreview"):
		frames = Last100BewohnerPortrait.walk_frames_for(person)
	var id: Variant = person.get("id")
	var binding: Array = []
	if body and id is String and not id.strip_edges().is_empty() and not frames.is_empty():
		binding = [body.get_instance_id(), id, frames]
	var reuse_walk: bool = not binding.is_empty() and prior is Tween and prior.is_valid() and prior.is_running() \
			and sprite.get_meta("crew_walk_binding", []) == binding
	if not reuse_walk:
		if prior is Tween and prior.is_valid():
			prior.kill()
		if sprite.has_meta("crew_walk_frames"):
			sprite.remove_meta("crew_walk_frames")
		if sprite.has_meta("crew_walk_binding"):
			sprite.remove_meta("crew_walk_binding")
		sprite.texture = Last100BewohnerPortrait.texture_for(person, pose)
		_set_sprite_lean(sprite, sprite.rotation.z)
		if not frames.is_empty():
			var walk := sprite.create_tween().set_loops()
			var frame_seconds := 0.115 if sprite.get_meta("crew_field_art", false) else 0.18
			for frame in frames:
				walk.tween_interval(frame_seconds)
				walk.tween_callback(func():
					if is_instance_valid(sprite):
						sprite.texture = frame
						_set_sprite_lean(sprite, sprite.rotation.z)
				)
			sprite.set_meta("crew_walk_frames", walk)
			if not binding.is_empty():
				sprite.set_meta("crew_walk_binding", binding)
	var machine: Node = body.get_meta("water_machine_beat") if body and body.has_meta("water_machine_beat") else null
	if is_instance_valid(machine):
		machine.phase(body, pose == "work")
	var rig := body.get_node_or_null("CrewRigPreview") as Node3D if body else null
	if rig:
		rig.set_station_phase(pose, bool(body.get_meta("supply_active", false)))


static func _set_sprite_breath(sprite: Sprite3D, width: float) -> void:
	if not is_instance_valid(sprite):
		return
	sprite.scale.x = width
	_set_sprite_lean(sprite, sprite.rotation.z)


static func _walk_to_slot(root: Node, rooms: Node3D, room: Node3D, body: Node3D, person: Dictionary, destination: Vector3) -> void:
	var sprite := body.get_node_or_null("Sprite") as Sprite3D
	var steps: Tween = null
	if sprite:
		_face_walk(sprite, destination.x - body.position.x)
		_set_sprite_pose(sprite, person, "walk")
	if sprite and not sprite.get_meta("crew_field_art", false):
		steps = body.create_tween().set_loops()
		steps.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), -0.16, 0.16, 0.14)
		steps.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), 0.16, -0.16, 0.14)
	var travel := body.create_tween()
	travel.tween_property(body, "position", destination, maxf(0.35, body.position.distance_to(destination) / 2.5)).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	travel.tween_callback(func() -> void:
		if not is_instance_valid(body):
			return
		if steps and steps.is_valid():
			steps.kill()
		if is_instance_valid(sprite):
			_set_sprite_lean(sprite, 0.0)
		_play_job_beat(root, rooms, room, body, person)
	)


static func _face_walk(sprite: Sprite3D, delta_x: float) -> void:
	if sprite.get_meta("crew_field_art", false) and not is_zero_approx(delta_x):
		sprite.flip_h = delta_x < 0.0


static func _make_sprite_body(person: Dictionary, index: int, assignment: Dictionary = {}, host_paused: bool = false, mobile_layout: bool = false) -> Node3D:
	var pivot := Node3D.new()
	pivot.name = "BewohnerBody%s" % str(index + 1)
	pivot.position = Vector3(-1.2 + float(index) * 0.85, 0.55, 0.9)
	var sprite := Sprite3D.new()
	sprite.name = "Sprite"
	sprite.texture = Last100BewohnerPortrait.texture_for(person, "idle")
	sprite.modulate = Last100BewohnerPortrait.modulate_for(person)
	sprite.pixel_size = PIXEL_SIZE
	if Last100BewohnerPortrait.uses_field_art(person):
		sprite.set_meta("crew_field_art", true)
		sprite.pixel_size *= 110.0 / float(Last100BewohnerPortrait.FIELD_FRAME.y)
		sprite.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
	sprite.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sprite.shaded = false
	sprite.alpha_cut = SpriteBase3D.ALPHA_CUT_OPAQUE_PREPASS
	_set_sprite_lean(sprite, 0.0)
	pivot.add_child(sprite)
	var rig := CREW_RIG_PREVIEW.instantiate_for(person)
	if rig:
		rig.freeze_at_start(host_paused)
		sprite.hide()
		pivot.add_child(rig)
	var label := Label3D.new()
	label.name = "Name"
	label.text = "%s\n%s" % [
		str(person.get("displayName", "Bewohner")),
		str(assignment.get("label", person.get("roleTag", "scavenge"))),
	]
	label.font_size = 40
	label.pixel_size = 0.0105
	label.modulate = Color(1, 1, 1, 1)
	label.outline_modulate = Color(0.02, 0.02, 0.025, 1)
	label.outline_size = 6
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = Vector3(0, 2.4, 0)
	# Debug-only pilot uses a taller crop than the production sprites.
	if not rig:
		if Last100BewohnerPortrait._pilot_texture(person, "idle") != null:
			label.position.y += 0.2
		elif mobile_layout:
			sprite.pixel_size *= MOBILE_SPRITE_SCALE
			_set_sprite_lean(sprite, 0.0)
	pivot.add_child(label)
	pivot.set_meta("home_pos", pivot.position)
	pivot.set_meta("person_id", str(person.get("id", "")))
	return pivot


static func _start_idle_motion(_root: Node, body: Node3D, index: int) -> void:
	if body == null:
		return
	var sprite := body.get_node_or_null("Sprite") as Sprite3D
	if sprite == null:
		return
	body.set_meta("motion_index", index)
	var phase := 0.55 + float(index) * 0.17
	# Horizontal breathing keeps the visible sole on the slot line.
	var tween := body.create_tween()
	tween.set_loops()
	tween.tween_method(func(width: float): _set_sprite_breath(sprite, width), 1.0, 1.015, phase).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_method(func(width: float): _set_sprite_breath(sprite, width), 1.015, 1.0, phase).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


static func _start_work_loop(body: Node3D, person: Dictionary, index: int) -> void:
	## Alternate a recognizable role pose with rest; stagger the crew's rhythm.
	var sprite := body.get_node_or_null("Sprite") as Sprite3D
	if sprite == null:
		return
	var tween := body.create_tween().set_loops()
	tween.tween_interval(1.0 + float(index) * 0.45)
	tween.tween_callback(func() -> void:
		if is_instance_valid(sprite):
			_set_sprite_pose(sprite, person, "work")
	)
	# A repeated lean gives the work pose a readable action at bunker scale.
	var role := str(person.get("roleTag", "scavenge"))
	var lean := -0.16 if role == "guard" or role == "care" else 0.16
	for step in range(2):
		tween.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), sprite.rotation.z, lean, 0.20).set_trans(Tween.TRANS_SINE)
		tween.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), lean, -lean * 0.45, 0.20).set_trans(Tween.TRANS_SINE)
	tween.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), -lean * 0.45, 0.0, 0.15).set_trans(Tween.TRANS_SINE)
	tween.tween_interval(0.30)
	tween.tween_callback(func() -> void:
		if is_instance_valid(sprite):
			_set_sprite_pose(sprite, person, "idle")
	)


static func _play_job_beat(_root: Node, rooms: Node3D, dorm: Node3D, body: Node3D, person: Dictionary) -> void:
	## Walk within the assigned bay, work, then start the repeating work loop.
	if rooms == null or dorm == null or body == null:
		return
	# The existing visible slot line is in front of the room frame. Stay on
	# that line on the previously checked side; never invent a cross-room route.
	body.set_meta("crew_local_beat", true)
	var home := body.position
	var holder := body.get_parent() as Node3D
	if holder == null:
		return
	var room_home := dorm.to_local(holder.to_global(home))
	var stride := 0.25
	var dest_local := holder.to_local(dorm.to_global(room_home + Vector3(stride, 0, 0)))
	var sprite := body.get_node_or_null("Sprite") as Sprite3D
	if sprite:
		_face_walk(sprite, dest_local.x - home.x)
		_set_sprite_pose(sprite, person, "walk")
	# Preserve the legacy walk motion for crews using the original art.
	var steps: Tween = null
	if sprite and not sprite.get_meta("crew_field_art", false):
		steps = body.create_tween().set_loops()
		steps.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), -0.16, 0.16, 0.14).set_trans(Tween.TRANS_SINE)
		steps.tween_method(func(angle: float): _set_sprite_lean(sprite, angle), 0.16, -0.16, 0.14).set_trans(Tween.TRANS_SINE)
	var tween := body.create_tween()
	tween.tween_property(body, "position", dest_local, 1.15).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_callback(func() -> void:
		if not is_instance_valid(body):
			return
		if steps and steps.is_valid():
			steps.kill()
		if is_instance_valid(sprite):
			_set_sprite_lean(sprite, 0.0)
			_set_sprite_pose(sprite, person, "work")
	)
	tween.tween_property(body, "scale", Vector3(1.08, 1.08, 1.08), 0.22).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tween.tween_property(body, "scale", Vector3.ONE, 0.28).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_interval(0.85)
	tween.tween_callback(func() -> void:
		if is_instance_valid(sprite):
			_face_walk(sprite, home.x - dest_local.x)
			_set_sprite_pose(sprite, person, "walk")
	)
	tween.tween_property(body, "position", home, 0.65).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	if sprite and not sprite.get_meta("crew_field_art", false):
		tween.parallel().tween_method(func(angle: float): _set_sprite_lean(sprite, angle), 0.0, -0.12, 0.3).set_trans(Tween.TRANS_SINE)
	tween.tween_callback(func() -> void:
		if not is_instance_valid(body):
			return
		if is_instance_valid(sprite):
			_set_sprite_lean(sprite, 0.0)
			_set_sprite_pose(sprite, person, "idle")
		body.remove_meta("crew_local_beat")
		_start_work_loop(body, person, int(body.get_meta("motion_index", 0)))
	)


static func _resolve_job_room(rooms: Node3D, role: String) -> Node3D:
	var preferred := str(ROLE_BAY.get(role, "room.dormitory"))
	var node := rooms.get_node_or_null(preferred) as Node3D
	if node and _room_is_operational(node):
		return node
	var fallback := str(ROLE_FALLBACK_BAY.get(role, "room.ventilation"))
	node = rooms.get_node_or_null(fallback) as Node3D
	if node and _room_is_operational(node):
		return node
	for starter in Last100BunkerBayState.STARTER_ROOM_IDS:
		node = rooms.get_node_or_null(str(starter)) as Node3D
		if node:
			return node
	return null


static func _room_is_operational(room: Node3D) -> bool:
	if Last100BunkerBayState.STARTER_ROOM_IDS.has(str(room.name)):
		return true
	# BayState records this metadata when it applies a host or saved projection.
	var props := room.get_node_or_null("Props") as Node3D
	if props and props.has_meta(Last100BunkerBayState.META_PROPS_VISIBLE):
		return props.visible
	return Last100RunState.get_built_room_ids().has(str(room.name))
