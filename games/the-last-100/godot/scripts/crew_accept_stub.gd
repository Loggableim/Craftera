extends Node
## godot-presentation founding-crew screen.
## Compose a starting Bewohner roster with creation-point costs (not gold).
## Costs mirror content/founding-crew.json: generalist 8, expert 25, budget 100, min 4.
## Presentation-only — does not call JS founding-crew rules unless Accept uses sidecar.
## File/stub by default. Desktop Accept hits the localhost sidecar.
## Android cannot run the sidecar.

signal roster_selection_changed(person: Dictionary)

const DEFAULT_TEMPLATE := "crew.shape.mixed"
const TUTORIAL_HELP := preload("res://scripts/optional_tutorial_help.gd")
const GENERALIST_ART := "res://assets/ui/generated/crew/generalist.png"
const EXPERT_ART := "res://assets/ui/generated/crew/expert.png"
const TIP_LIVE := "Confirm this crew for your bunker."
const TIP_OFF := "Connect to the bunker to confirm this crew."

## Presentation name pool (no third-party art).
const NAME_POOL := [
	"Ash", "Rook", "Mira", "Holt", "Sable", "Quin", "Ivy", "Moss",
	"Reed", "Nyx", "Bram", "Vera", "Joss", "Kite", "Lumen", "Pike",
]

var _sidecar: Last100HostSidecarClient
var _label: Label
var _shell: Node
var _accept_button: Button
var _leader_picker: OptionButton
var _next_button: Button
var _roster_list: VBoxContainer
var _points_remaining: int = Last100RunState.FOUNDING_BUDGET
var _crew_size: int = 0
var _members: Array = []
var _roster: Array = []
var _selected_id: String = ""
var _generalist_button: Button
var _expert_button: Button
var _body_scroll: ScrollContainer
var _section_bar: HBoxContainer
var _compare_label: Label
var _touch_height := 64.0
var _readable_font_size := 18


func _ready() -> void:
	var background := _find("CrewBackground") as TextureRect
	var background_path := "res://assets/ui/generated/crew/background.jpg"
	if background and ResourceLoader.exists(background_path):
		background.texture = load(background_path) as Texture2D
	var column := _find("Column") as VBoxContainer
	var card := _find("SelectedCard") as Control
	var title := column.get_node_or_null("Title") if column else null
	if column and card and title:
		column.move_child(card, title.get_index() + 1)
	_shell = _find("CrewBuilderShell")
	_label = _find("BridgeLabel") as Label
	_accept_button = _find("AcceptCrewButton") as Button
	if _shell:
		_roster_list = _shell.find_child("RosterList", true, false) as VBoxContainer
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "CrewSidecarClient"
	add_child(_sidecar)
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	_sidecar.command_failed.connect(_on_command_failed)
	_set_accept_enabled(false)
	if _accept_button and not _accept_button.pressed.is_connected(_on_accept_pressed):
		_accept_button.pressed.connect(_on_accept_pressed)
	_wire_presentation_adds()
	_wire_roster_actions()
	_setup_small_screen_navigation()
	var help := TUTORIAL_HELP.new()
	add_child(help)
	help.install(_find("Nav") as Control, "tutorial_crew")
	_load_or_seed_roster()
	call_deferred("_clean_look_panel")
	if OS.has_feature("android"):
		_enable_offline_leader_picker()
	_paint_crew()


func _setup_small_screen_navigation() -> void:
	_body_scroll = _find("BodyScroll") as ScrollContainer
	var outer := _find("Outer") as VBoxContainer
	var column := _find("Column") as VBoxContainer
	var panel := _find("Panel") as Control
	if _body_scroll == null or outer == null or column == null:
		return
	if panel:
		panel.custom_minimum_size = Vector2.ZERO
	_body_scroll.custom_minimum_size = Vector2.ZERO
	_body_scroll.follow_focus = true
	# A single vertical scroller lets touch drags cross the roster boundary.
	var roster_scroll := _find("RosterScroll") as ScrollContainer
	if roster_scroll:
		roster_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		roster_scroll.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		roster_scroll.mouse_filter = Control.MOUSE_FILTER_PASS
	_compare_label = Label.new()
	_compare_label.name = "CrewComparison"
	_compare_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_compare_label.text = "Generalist · 8 pts · scavenge · leader: +2 food, −2 power\nExpert · 25 pts · repair · leader: −2 food, +1 spare part\nEach: 1 food + 1 water daily · leader effect once per new run"
	_compare_label.add_theme_font_size_override("font_size", 18)
	_compare_label.add_theme_color_override("font_color", Color("f6e8c5"))
	column.add_child(_compare_label)
	var title := _find("Title") as Control
	column.move_child(_compare_label, (title.get_index() + 1) if title else 0)
	# Put recruitment first in the scroller so the next action is visible on entry.
	if _shell and _shell.get_parent() == column:
		column.move_child(_shell, (title.get_index() + 1) if title else 0)
		var body := _shell.get_node_or_null("Body")
		var actions := body.get_node_or_null("Actions") if body else null
		if actions:
			body.move_child(actions, 0)
	_section_bar = HBoxContainer.new()
	_section_bar.name = "CrewSections"
	_section_bar.add_theme_constant_override("separation", 6)
	outer.add_child(_section_bar)
	outer.move_child(_section_bar, _body_scroll.get_index())
	for spec in [["Crew", "RosterList"], ["Recruit", "Actions"], ["Compare", "CrewComparison"], ["Edit name", "BewohnerBuilderPanel"]]:
		var button := Button.new()
		button.name = "Section" + str(spec[0]).replace(" ", "")
		button.text = str(spec[0])
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.pressed.connect(_scroll_to_section.bind(str(spec[1])))
		_section_bar.add_child(button)
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_on_crew_viewport_changed):
		viewport.size_changed.connect(_on_crew_viewport_changed)
	call_deferred("_layout_small_screen")


func _on_crew_viewport_changed() -> void:
	# The scene-flow parent also responds to resize; apply after its layout.
	call_deferred("_layout_small_screen")


func _layout_small_screen() -> void:
	var viewport := get_viewport()
	if viewport == null:
		return
	var window := get_window()
	var pixels_y := float(window.size.y) if window and window.size.y > 0 else viewport.get_visible_rect().size.y
	_touch_height = clampf(ceil(48.0 * viewport.get_visible_rect().size.y / maxf(pixels_y, 1.0)), 64.0, 100.0)
	_readable_font_size = maxi(18, ceili(13.0 * viewport.get_visible_rect().size.y / maxf(pixels_y, 1.0)))
	_apply_crew_safe_area(Rect2(DisplayServer.get_display_safe_area()), Vector2(DisplayServer.screen_get_size()))
	var panel := _find("Panel") as Control
	if panel:
		panel.custom_minimum_size = Vector2.ZERO
	if _body_scroll:
		_body_scroll.custom_minimum_size = Vector2.ZERO
	for control_name in ["LeaderPicker", "BackButton", "NextButton", "GeneralistButton", "ExpertButton", "RemoveLastButton", "SealRosterButton", "TemplateScavengerButton", "TemplateMixedButton", "NameEdit", "SkinButton", "HairButton", "EyeButton", "ArchetypeButton", "RoleButton", "SaveLookButton", "AcceptCrewButton"]:
		var control := _find(control_name) as Control
		if control:
			control.custom_minimum_size.y = _touch_height
	if _section_bar:
		for button in _section_bar.get_children():
			(button as Control).custom_minimum_size.y = _touch_height
	_apply_readable_fonts(get_parent().get_node_or_null("Screen"))
	if _leader_picker:
		_leader_picker.get_popup().add_theme_font_size_override("font_size", _readable_font_size)
	_resize_roster_scroll()


func _apply_readable_fonts(node: Node) -> void:
	if node == null:
		return
	if node is Label or node is Button or node is LineEdit:
		var control := node as Control
		# Preserve larger authored headings without freezing size after rotation.
		if not control.has_meta("crew_base_font_size"):
			control.set_meta("crew_base_font_size", control.get_theme_font_size("font_size"))
		control.add_theme_font_size_override("font_size", maxi(_readable_font_size, int(control.get_meta("crew_base_font_size"))))
	for child in node.get_children():
		_apply_readable_fonts(child)


func _apply_crew_safe_area(safe_area: Rect2, physical_screen: Vector2) -> void:
	var center := get_parent().get_node_or_null("Screen/Center") as Control
	var viewport := get_viewport()
	if center == null or viewport == null:
		return
	var insets := Vector4.ZERO
	if physical_screen.x > 0.0 and physical_screen.y > 0.0:
		var bounded := safe_area.intersection(Rect2(Vector2.ZERO, physical_screen))
		if bounded.size.x > 0.0 and bounded.size.y > 0.0:
			var ratio := viewport.get_visible_rect().size / physical_screen
			insets = Vector4(bounded.position.x * ratio.x, bounded.position.y * ratio.y,
				(physical_screen.x - bounded.end.x) * ratio.x, (physical_screen.y - bounded.end.y) * ratio.y)
	center.offset_left = 16.0 + insets.x
	center.offset_top = 12.0 + insets.y
	center.offset_right = -16.0 - insets.z
	center.offset_bottom = -12.0 - insets.w


func _resize_roster_scroll() -> void:
	var scroll := _find("RosterScroll") as ScrollContainer
	if scroll:
		scroll.custom_minimum_size.y = maxf(_touch_height, float(_roster.size()) * (_touch_height + 4.0))


func _scroll_to_section(node_name: String) -> void:
	if _body_scroll == null:
		return
	var target := _find(node_name) as Control
	if target:
		var delta := target.get_global_rect().position.y - _body_scroll.get_global_rect().position.y
		_body_scroll.scroll_vertical = maxi(0, _body_scroll.scroll_vertical + roundi(delta))


func _enable_offline_leader_picker() -> void:
	_leader_picker = _find("LeaderPicker") as OptionButton
	_next_button = _find("NextButton") as Button
	_leader_picker.get_popup().add_theme_font_size_override("font_size", _readable_font_size)
	_leader_picker.item_selected.connect(_on_leader_selected)
	_leader_picker.show()
	var body := _shell.get_node("Body")
	var actions := body.get_node("Actions")
	body.move_child(actions, 0)
	_paint_leader_picker()
	_set_offline_copy()
	call_deferred("_set_offline_copy")


func _set_offline_copy() -> void:
	var note := _find("Note") as Label
	if note:
		note.text = "Choose a leader and at least %d survivors. %d crew points are separate from gold.\nStarting policy: repair −2 food, +1 spare part; generalist +2 food, −2 power. Applied once on entry." % [Last100RunState.FOUNDING_MIN_SIZE, Last100RunState.FOUNDING_BUDGET]
		var policy: Variant = Last100RunState.flags.get("founding-policy-v1", null)
		if policy is Dictionary and str(policy.get("status", "")) == "committed":
			var role := str(policy.get("role", ""))
			note.text = "Starting policy already applied: %s. Changing the leader will not apply it again." % ("repair: −2 food, +1 spare part" if role == "repair" else "generalist: +2 food, −2 power")
			note.text += "\nCrew: The parts have their own ration now." if role == "repair" else "\nCrew: Dinner won the budget meeting."
		elif policy == null:
			note.text = "Existing run: no starting policy is applied. Choose a leader and at least %d survivors." % Last100RunState.FOUNDING_MIN_SIZE
	var hint := _find("CostHint") as Label
	if hint:
		hint.text = "Generalist: scavenging · %d points. Expert: repair · %d points. Each survivor uses %d food and %d water per day." % [Last100RunState.GENERALIST_COST, Last100RunState.EXPERT_COST, Last100RunState.ADVANCE_FOOD_PER_MOUTH, Last100RunState.ADVANCE_WATER_PER_MOUTH]
		hint.add_theme_font_size_override("font_size", _readable_font_size)
	if _label:
		_label.text = "Crew ready to edit: %d survivors · %d crew points left." % [_crew_size, _points_remaining]


func _paint_leader_picker() -> void:
	if _leader_picker == null:
		return
	_generalist_button.text = "Recruit generalist · 8"
	_expert_button.text = "Recruit expert · 25"
	var leader_id := Last100RunState.crew_leader_id
	_leader_picker.clear()
	_leader_picker.add_item("Choose a leader")
	_leader_picker.set_item_disabled(0, true)
	var selected := 0
	for person: Dictionary in _roster:
		var person_id := str(person.get("id", ""))
		var name := str(person.get("displayName", "Survivor"))
		var index := _leader_picker.item_count
		var policy: Variant = Last100RunState.flags.get("founding-policy-v1", null)
		var role := str(person.get("roleTag", "scavenge"))
		var effect := _leader_effect(role)
		if not (policy is Dictionary and str(policy.get("status", "")) == "pending"):
			effect = role
		_leader_picker.add_item("%s · %s" % [name, effect])
		_leader_picker.set_item_metadata(index, person_id)
		if person_id == leader_id:
			selected = index
	_leader_picker.select(selected)
	_leader_picker.disabled = _roster.is_empty()
	var can_enter := selected > 0 and _crew_size >= Last100RunState.FOUNDING_MIN_SIZE
	_next_button.disabled = not can_enter
	if _crew_size < Last100RunState.FOUNDING_MIN_SIZE:
		_next_button.text = "Recruit at least 4 survivors"
	elif selected == 0:
		_next_button.text = "Choose your leader first"
	else:
		_next_button.text = "Enter bunker"
	_next_button.tooltip_text = "Enter the bunker with your founding crew."


func _on_leader_selected(index: int) -> void:
	var id := str(_leader_picker.get_item_metadata(index))
	if not Last100RunState.set_crew_leader(id):
		if _label:
			_label.text = "Leader selection could not be saved. Try again."
		_paint_leader_picker()
		return
	_selected_id = id
	_paint_crew()


func commit_offline_founding() -> bool:
	# This gate is called by the existing navigation handler before scene change.
	var result: Dictionary = Last100RunState.commit_founding_policy()
	if not bool(result.get("ok", false)):
		var reason := str(result.get("reason", "Could not save your starting policy. Try again."))
		if _label:
			_label.text = reason
		var note := _find("Note") as Label
		if note:
			note.text = reason
		return false
	return true


func _set_accept_enabled(enabled: bool) -> void:
	if _accept_button == null:
		return
	_accept_button.disabled = not enabled
	_accept_button.tooltip_text = TIP_LIVE if enabled else TIP_OFF
	_accept_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


func _wire_presentation_adds() -> void:
	if _shell == null:
		return
	_generalist_button = _shell.find_child("GeneralistButton", true, false) as Button
	_expert_button = _shell.find_child("ExpertButton", true, false) as Button
	if _generalist_button: _generalist_button.text = "Recruit generalist · 8"
	if _expert_button: _expert_button.text = "Recruit expert · 25"
	if _generalist_button and not _generalist_button.pressed.is_connected(_on_add_generalist):
		_generalist_button.pressed.connect(_on_add_generalist)
	if _expert_button and not _expert_button.pressed.is_connected(_on_add_expert):
		_expert_button.pressed.connect(_on_add_expert)
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)


func _wire_roster_actions() -> void:
	if _shell == null:
		return
	Last100CrewBinder.set_roster_action_buttons(_shell, true)
	var seal := _shell.find_child("SealRosterButton", true, false) as Button
	if seal: seal.text = "Save crew"
	_shell.tooltip_text = "Choose and recruit your founding crew."
	_connect_shell_button("RemoveLastButton", _on_remove_last)
	_connect_shell_button("SealRosterButton", _on_seal_roster)
	_connect_shell_button("TemplateScavengerButton", _on_preset_scavenger)
	_connect_shell_button("TemplateMixedButton", _on_preset_mixed)


func _connect_shell_button(node_name: String, callable: Callable) -> void:
	var button := _shell.find_child(node_name, true, false) as Button
	if button and not button.pressed.is_connected(callable):
		button.pressed.connect(callable)


func _load_or_seed_roster() -> void:
	Last100RunState.ensure_loaded()
	var saved: Array = Last100RunState.get_crew_roster()
	if not saved.is_empty():
		_roster = []
		for row in saved:
			if row is Dictionary:
				_roster.append((row as Dictionary).duplicate(true))
		_rebuild_aggregates_from_roster()
		if _label:
			_label.text = "Crew loaded · %s survivors." % str(_roster.size())
		return
	## Seed recommended scavenger team (4× generalist = 32 pts).
	if not OS.has_feature("android"):
		_apply_file_crew_seed()
	if _roster.is_empty():
		_apply_preset_counts({"generalist": 4})
		if _label:
			_label.text = "Starting crew: 4 generalists · 32 points."


func _apply_file_crew_seed() -> void:
	## Prefer live intro-flow for aggregate display; still expand into individuals when empty.
	var loaded: Dictionary = Last100HostFileBridge.load_crew()
	var data_raw: Variant = loaded.get("data", {})
	var data: Dictionary = data_raw if data_raw is Dictionary else {}
	if _label:
		_label.text = "Choose your crew within the point budget."
	if bool(loaded.get("ok", false)) and _roster.is_empty():
		_ingest_crew_dict(data)
		## Expand aggregate members into individuals when roster empty.
		if _roster.is_empty() and not _members.is_empty():
			var counts := {}
			for entry in _members:
				if entry is Dictionary:
					counts[str(entry.get("archetype", ""))] = int(entry.get("count", 0))
			_apply_preset_counts(counts)


func _ingest_crew_dict(data: Dictionary) -> void:
	var points_raw: Variant = data.get("pointsRemaining", Last100RunState.FOUNDING_BUDGET)
	if points_raw is int:
		_points_remaining = points_raw
	elif points_raw is float:
		_points_remaining = int(points_raw)
	else:
		_points_remaining = Last100RunState.FOUNDING_BUDGET
	var size_raw: Variant = data.get("crewSize", 0)
	if size_raw is int:
		_crew_size = size_raw
	elif size_raw is float:
		_crew_size = int(size_raw)
	else:
		_crew_size = 0
	var members_raw: Variant = data.get("members", [])
	_members = []
	if members_raw is Array:
		for entry in members_raw:
			if entry is Dictionary:
				_members.append({
					"archetype": str(entry.get("archetype", "")),
					"count": int(entry.get("count", 0)),
				})


func _rebuild_aggregates_from_roster() -> void:
	var counts := {"generalist": 0, "expert": 0}
	for row in _roster:
		if not row is Dictionary:
			continue
		var arch := str((row as Dictionary).get("archetype", "generalist"))
		counts[arch] = int(counts.get(arch, 0)) + 1
	_members = []
	for arch in ["generalist", "expert"]:
		if int(counts.get(arch, 0)) > 0:
			_members.append({"archetype": arch, "count": int(counts[arch])})
	_crew_size = _roster.size()
	_points_remaining = Last100RunState.FOUNDING_BUDGET - _spent()


func _spent() -> int:
	var total := 0
	for row in _roster:
		if row is Dictionary:
			total += Last100RunState.archetype_cost(str((row as Dictionary).get("archetype", "generalist")))
	return total


func _paint_crew() -> void:
	_rebuild_aggregates_from_roster()
	if _shell == null:
		return
	Last100CrewBinder.apply_crew_snapshot(_shell, {
		"pointsRemaining": _points_remaining,
		"spent": _spent(),
		"budget": Last100RunState.FOUNDING_BUDGET,
		"crewSize": _crew_size,
		"members": _members,
	})
	Last100CrewBinder.set_presentation_add_buttons(_shell, true)
	Last100CrewBinder.set_roster_action_buttons(_shell, true)
	_paint_leader_picker()
	_paint_roster_list()
	_emit_selection()


func _paint_roster_list() -> void:
	if _roster_list == null:
		return
	for child in _roster_list.get_children():
		_roster_list.remove_child(child)
		child.queue_free()
	for row in _roster:
		if not row is Dictionary:
			continue
		var person: Dictionary = row as Dictionary
		var row_btn := Button.new()
		row_btn.add_theme_font_size_override("font_size", _readable_font_size)
		row_btn.custom_minimum_size = Vector2(48, _touch_height)
		row_btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row_btn.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		var arch := str(person.get("archetype", "generalist"))
		var cost := Last100RunState.archetype_cost(arch)
		row_btn.text = "%s · %s · %s · %spts" % [
			str(person.get("displayName", "Bewohner")),
			arch,
			str(person.get("roleTag", "scavenge")),
			str(cost),
		]
		row_btn.tooltip_text = "Select to view details and change appearance."
		var person_id := str(person.get("id", ""))
		if _leader_picker and person_id == Last100RunState.crew_leader_id:
			row_btn.text = "Leader · %s" % row_btn.text
		if person_id == _selected_id:
			row_btn.modulate = Color(1.0, 0.92, 0.7, 1.0)
		row_btn.pressed.connect(_on_select_person.bind(person_id))
		## Mini Kenney CC0 portrait (Last100BewohnerPortrait) via HBox.
		var wrap := HBoxContainer.new()
		wrap.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		wrap.add_theme_constant_override("separation", 6)
		wrap.add_child(Last100BewohnerPortrait.make_ui_portrait(person, Vector2(40, 48)))
		wrap.add_child(row_btn)
		_roster_list.add_child(wrap)
	_resize_roster_scroll()


func _emit_selection() -> void:
	if _roster.is_empty():
		_selected_id = ""
		_paint_selected({})
		roster_selection_changed.emit({})
		return
	var selected: Dictionary = {}
	for row in _roster:
		if row is Dictionary and str((row as Dictionary).get("id", "")) == _selected_id:
			selected = (row as Dictionary).duplicate(true)
			break
	if selected.is_empty():
		selected = (_roster[0] as Dictionary).duplicate(true)
		_selected_id = str(selected.get("id", ""))
	_paint_selected(selected)
	roster_selection_changed.emit(selected)


func _leader_effect(role: String) -> String:
	match role:
		"repair":
			return "repair · −2 food, +1 spare part"
		"scavenge":
			return "scavenge · +2 food, −2 power"
		_:
			return "choose repair or scavenge for a starting policy"


func _paint_selected(person: Dictionary) -> void:
	var portrait := _find("PortraitAnchor") as Control
	var role_art := _find("ArchetypeArt") as TextureRect
	var heading := _find("SelectedHeading") as Label
	var stats := _find("SelectedStats") as Label
	var effect := _find("SelectedEffect") as Label
	var meter := _find("BudgetMeter") as ProgressBar
	var caption := _find("BudgetCaption") as Label
	if portrait:
		for child in portrait.get_children():
			portrait.remove_child(child)
			child.queue_free()
		if not person.is_empty():
			portrait.add_child(Last100BewohnerPortrait.make_ui_portrait(person, Vector2(40, 48)))
	if role_art:
		var art_path := EXPERT_ART if str(person.get("archetype", "generalist")) == "expert" else GENERALIST_ART
		role_art.texture = load(art_path) as Texture2D if not person.is_empty() and ResourceLoader.exists(art_path) else null
	if meter:
		meter.max_value = Last100RunState.FOUNDING_BUDGET
		meter.value = _spent()
	if caption:
		caption.text = "%d / %d crew points spent · %d left" % [_spent(), Last100RunState.FOUNDING_BUDGET, _points_remaining]
	if person.is_empty():
		if heading: heading.text = "Choose a survivor"
		if stats: stats.text = "Recruit someone to start your crew."
		if effect: effect.text = ""
		return
	var arch := str(person.get("archetype", "generalist"))
	var role := str(person.get("roleTag", "scavenge"))
	if heading:
		heading.text = "%s  ·  %s" % [str(person.get("displayName", "Survivor")), arch.capitalize()]
	if stats:
		stats.text = "%d points to recruit  |  %d food + %d water / day" % [Last100RunState.archetype_cost(arch), Last100RunState.ADVANCE_FOOD_PER_MOUTH, Last100RunState.ADVANCE_WATER_PER_MOUTH]
	if effect:
		if OS.has_feature("android"):
			var policy: Variant = Last100RunState.flags.get("founding-policy-v1", null)
			if policy is Dictionary and str(policy.get("status", "")) == "pending":
				effect.text = "If chosen as leader, once: %s" % _leader_effect(role)
			elif policy is Dictionary and str(policy.get("status", "")) == "committed":
				effect.text = "Starting policy already applied. Changing leader will not apply it again."
			else:
				effect.text = "Existing run: no starting policy is available."
		else:
			effect.text = "Electrical skill: %d / 100 in the desktop bunker.\nRole: %s · jobs are assigned separately." % [85 if arch == "expert" else 10, role.capitalize()]


func _clean_look_panel() -> void:
	var panel := _find("BewohnerBuilderPanel") as Control
	if panel == null:
		return
	panel.tooltip_text = "Edit the selected survivor."
	var title := panel.get_node_or_null("Body/Title") as Label
	if title: title.text = "EDIT APPEARANCE"
	var summary := panel.find_child("SummaryLabel", true, false) as Label
	if summary: summary.hide()
	for node_name in ["NameEdit", "SkinButton", "HairButton", "EyeButton", "RoleButton", "SaveLookButton"]:
		var control := panel.find_child(node_name, true, false) as Control
		if control: control.tooltip_text = "Edit the selected survivor."
	var save := panel.find_child("SaveLookButton", true, false) as Button
	if save and not save.pressed.is_connected(_on_look_saved):
		save.pressed.connect(_on_look_saved)


func _on_look_saved() -> void:
	call_deferred("_show_look_saved")


func _show_look_saved() -> void:
	if _label: _label.text = "Appearance saved."


func _on_select_person(person_id: String) -> void:
	_selected_id = person_id
	_paint_roster_list()
	_emit_selection()


func _next_name() -> String:
	var names := {}
	for person: Dictionary in _roster:
		names[str(person.get("displayName", "")).to_lower()] = true
	for candidate: String in NAME_POOL:
		if not names.has(candidate.to_lower()):
			return candidate
	return "Survivor %d" % (_roster.size() + 1)


func _next_recruit_id() -> String:
	var ids := {}
	for person: Dictionary in _roster:
		ids[str(person.get("id", ""))] = true
	var index := _roster.size() + 1
	while ids.has("bewohner.%d" % index):
		index += 1
	return "bewohner.%d" % index


func _add_presentation_member(archetype: String, cost: int) -> void:
	if _points_remaining < cost:
		if _label:
			_label.text = "Need %s crew points; %s left." % [str(cost), str(_points_remaining)]
		return
	var person := {
		"id": _next_recruit_id(),
		"displayName": _next_name(),
		"archetype": archetype,
		"roleTag": "scavenge" if archetype == "generalist" else "repair",
		"skinTone": (_roster.size() * 2) % Last100RunState.SKIN_TONES.size(),
		"hairTone": (_roster.size() * 3) % Last100RunState.HAIR_TONES.size(),
		"eyeTone": (_roster.size() + 3) % Last100RunState.EYE_TONES.size(),
		"creationPointCost": cost,
	}
	_roster.append(person)
	_selected_id = str(person["id"])
	_persist_roster(false)
	_paint_crew()
	if _label:
		_label.text = "Recruited %s (%s, %s points). %s crew points left." % [
			str(person["displayName"]),
			archetype,
			str(cost),
			str(_points_remaining),
		]


func _on_add_generalist() -> void:
	_add_presentation_member("generalist", Last100RunState.GENERALIST_COST)


func _on_add_expert() -> void:
	_add_presentation_member("expert", Last100RunState.EXPERT_COST)


func _on_remove_last() -> void:
	if _roster.is_empty():
		if _label:
			_label.text = "Roster empty — nothing to remove."
		return
	var removed: Dictionary = _roster.pop_back()
	if str(removed.get("id", "")) == _selected_id:
		_selected_id = ""
	_persist_roster(false)
	_paint_crew()
	if _label:
		_label.text = ("Removed %s. Points returned; %s crew points left." if _leader_picker else "Removed %s. Refunded creation points. Remaining %s.") % [
			str(removed.get("displayName", "Bewohner")),
			str(_points_remaining),
		]


func _on_seal_roster() -> void:
	if _roster.size() < Last100RunState.FOUNDING_MIN_SIZE:
		if _label:
			_label.text = ("Recruit at least %s survivors; you have %s." if _leader_picker else "Need at least %s Bewohner (have %s). Seal blocked.") % [
				str(Last100RunState.FOUNDING_MIN_SIZE),
				str(_roster.size()),
			]
		return
	_persist_roster(true)
	## Arm one dormitory job beat for the next bunker cutaway entry.
	Last100BunkerInhabitants.arm_job_beat()
	_paint_crew()
	if _label:
		_label.text = "Crew of %s saved · %s / %s points spent." % [
			str(_roster.size()),
			str(_spent()),
			str(Last100RunState.FOUNDING_BUDGET),
		]


func _on_preset_scavenger() -> void:
	_apply_preset_counts({"generalist": 4})
	if _label:
		_label.text = "Crew preset: 4 generalists · 32 points."


func _on_preset_mixed() -> void:
	_apply_preset_counts({"expert": 2, "generalist": 6})
	if _label:
		_label.text = "Crew preset: 2 experts and 6 generalists · 98 points."


func _apply_preset_counts(counts: Dictionary) -> void:
	_roster = []
	for arch in ["expert", "generalist"]:
		var n: int = int(counts.get(arch, 0))
		for _i in range(n):
			var cost := Last100RunState.archetype_cost(arch)
			_roster.append({
				"id": "bewohner.%s" % str(_roster.size() + 1),
				"displayName": _next_name(),
				"archetype": arch,
				"roleTag": "repair" if arch == "expert" else "scavenge",
				"skinTone": (_roster.size() * 2) % Last100RunState.SKIN_TONES.size(),
				"hairTone": (_roster.size() * 3) % Last100RunState.HAIR_TONES.size(),
				"eyeTone": (_roster.size() + 3) % Last100RunState.EYE_TONES.size(),
				"creationPointCost": cost,
			})
	if not _roster.is_empty():
		_selected_id = str((_roster[0] as Dictionary).get("id", ""))
	Last100RunState.set_crew_roster(_roster, false)
	_paint_crew()


func _persist_roster(force_save_message: bool) -> void:
	Last100RunState.set_crew_roster(_roster)
	_rebuild_aggregates_from_roster()
	if force_save_message:
		pass


func apply_look_update(person: Dictionary) -> void:
	## Called by Bewohner look editor when the selected hire is customized.
	if person.is_empty():
		return
	var id := str(person.get("id", ""))
	if id == "":
		return
	## Keep hire archetype (and cost) stable — look panel may not reclass for free.
	for i in range(_roster.size()):
		var row: Variant = _roster[i]
		if row is Dictionary and str((row as Dictionary).get("id", "")) == id:
			var kept_arch := str((row as Dictionary).get("archetype", "generalist"))
			var next: Dictionary = person.duplicate(true)
			next["id"] = id
			next["archetype"] = kept_arch
			next["creationPointCost"] = Last100RunState.archetype_cost(kept_arch)
			_roster[i] = Last100RunState.upsert_bewohner(next)
			_selected_id = id
			## upsert already saved; keep in-memory roster aligned
			_persist_roster(false)
			_paint_crew()
			return


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	_set_accept_enabled(true)
	var crew_raw: Variant = snapshot.get("crew", {})
	var crew: Dictionary = crew_raw if crew_raw is Dictionary else {}
	## Keep local roster as the presentation source of truth; only refresh labels from sidecar notes.
	if _label:
		var cmd_raw: Variant = snapshot.get("command", {})
		var accepted: bool = cmd_raw is Dictionary and str((cmd_raw as Dictionary).get("type", "")) == "accept-crew"
		var size: Variant = crew.get("crewSize", _crew_size)
		if accepted:
			_label.text = "Crew confirmed · %s survivors." % str(size)
		else:
			_label.text = "Crew ready · %s / %s points spent." % [
				str(_spent()),
				str(Last100RunState.FOUNDING_BUDGET),
			]
	_paint_crew()


func _on_sidecar_unavailable(message: String) -> void:
	_set_accept_enabled(false)
	if _label and message != "":
		_label.text = "Crew saved locally. Connect to the bunker to confirm it."


func _on_command_failed(message: String) -> void:
	if _sidecar == null or not _sidecar.connected:
		_set_accept_enabled(false)
	if _label:
		_label.text = "Could not confirm crew: %s" % message


func _on_accept_pressed() -> void:
	if _sidecar == null or not _sidecar.is_desktop() or not _sidecar.connected:
		_set_accept_enabled(false)
		if _label:
			_label.text = "Connect to the bunker to confirm this crew. You can still save your roster."
		return
	_persist_roster(true)
	var payload: Dictionary = Last100RunState.founding_accept_payload(DEFAULT_TEMPLATE)
	var template := str(payload.get("templateId", DEFAULT_TEMPLATE))
	var residents_raw: Variant = payload.get("residents", [])
	var resident_count := 0
	if residents_raw is Array:
		resident_count = (residents_raw as Array).size()
	if _label:
		if resident_count > 0:
			_label.text = "Confirming crew of %s…" % str(resident_count)
		else:
			_label.text = "Confirming the selected crew…"
	_sidecar.accept_crew(template, payload)


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)
