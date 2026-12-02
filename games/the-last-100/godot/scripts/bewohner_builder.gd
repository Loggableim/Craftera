extends Node
## Presentation-only Bewohner look editor for a selected founding hire.
## Procedural ColorRect swatches — no third-party character meshes.
## Writes Last100RunState.crewRoster via the crew accept stub. Never kernel.

const TIP_EDIT := "Presentation Bewohner look. Saves to local run state. Not kernel residents."

var _panel: Control
var _preview_skin: ColorRect
var _preview_hair: ColorRect
var _preview_eye_l: ColorRect
var _preview_eye_r: ColorRect
var _name_edit: LineEdit
var _summary: Label
var _archetype_button: Button
var _role_button: Button
var _skin_button: Button
var _hair_button: Button
var _eye_button: Button
var _save_button: Button
var _person: Dictionary = {}
var _bridge: Label
var _crew_stub: Node


func _ready() -> void:
	_panel = _find("BewohnerBuilderPanel") as Control
	_bridge = _find("BridgeLabel") as Label
	_crew_stub = get_parent().find_child("CrewAcceptStub", true, false) if get_parent() else null
	if _panel == null:
		return
	_preview_skin = _panel.find_child("PreviewSkin", true, false) as ColorRect
	_preview_hair = _panel.find_child("PreviewHair", true, false) as ColorRect
	_preview_eye_l = _panel.find_child("PreviewEyeL", true, false) as ColorRect
	_preview_eye_r = _panel.find_child("PreviewEyeR", true, false) as ColorRect
	_name_edit = _panel.find_child("NameEdit", true, false) as LineEdit
	_summary = _panel.find_child("SummaryLabel", true, false) as Label
	_archetype_button = _panel.find_child("ArchetypeButton", true, false) as Button
	_role_button = _panel.find_child("RoleButton", true, false) as Button
	_skin_button = _panel.find_child("SkinButton", true, false) as Button
	_hair_button = _panel.find_child("HairButton", true, false) as Button
	_eye_button = _panel.find_child("EyeButton", true, false) as Button
	_save_button = _panel.find_child("SaveLookButton", true, false) as Button
	_wire_buttons()
	if _crew_stub and _crew_stub.has_signal("roster_selection_changed"):
		if not _crew_stub.roster_selection_changed.is_connected(_on_roster_selection):
			_crew_stub.roster_selection_changed.connect(_on_roster_selection)
	_load_person()
	_paint()


func _wire_buttons() -> void:
	## Archetype is locked at hire time (creation-point cost). Role + tones edit freely.
	if _archetype_button:
		_archetype_button.disabled = true
		_archetype_button.tooltip_text = "Archetype locked at hire (costs creation points). Hire via Add generalist / Add expert."
		_archetype_button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	for entry in [
		{"button": _role_button, "fn": _on_cycle_role},
		{"button": _skin_button, "fn": _on_cycle_skin},
		{"button": _hair_button, "fn": _on_cycle_hair},
		{"button": _eye_button, "fn": _on_cycle_eye},
		{"button": _save_button, "fn": _on_save},
	]:
		var button: Button = entry["button"] as Button
		if button == null:
			continue
		button.disabled = false
		button.tooltip_text = TIP_EDIT
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
		if not button.pressed.is_connected(entry["fn"]):
			button.pressed.connect(entry["fn"])
	if _name_edit:
		_name_edit.editable = true
		_name_edit.placeholder_text = "Display name"
		_name_edit.tooltip_text = TIP_EDIT
		if not _name_edit.text_submitted.is_connected(_on_name_submitted):
			_name_edit.text_submitted.connect(_on_name_submitted)
		if not _name_edit.focus_exited.is_connected(_on_name_focus_exit):
			_name_edit.focus_exited.connect(_on_name_focus_exit)


func _on_roster_selection(person: Dictionary) -> void:
	if person.is_empty():
		return
	_person = person.duplicate(true)
	_paint()


func _load_person() -> void:
	Last100RunState.ensure_loaded()
	_person = Last100RunState.ensure_starter_bewohner()


func _paint() -> void:
	if _person.is_empty():
		return
	var skin_i: int = int(_person.get("skinTone", 2))
	var hair_i: int = int(_person.get("hairTone", 1))
	var eye_i: int = int(_person.get("eyeTone", 3))
	if _preview_skin:
		_preview_skin.color = Last100RunState.skin_tone_color(skin_i)
	if _preview_hair:
		_preview_hair.color = Last100RunState.hair_tone_color(hair_i)
	if _preview_eye_l:
		_preview_eye_l.color = Last100RunState.eye_tone_color(eye_i)
	if _preview_eye_r:
		_preview_eye_r.color = Last100RunState.eye_tone_color(eye_i)
	if _name_edit and _name_edit.text != str(_person.get("displayName", "")):
		_name_edit.text = str(_person.get("displayName", "Ash"))
	if _archetype_button:
		var arch := str(_person.get("archetype", "generalist"))
		var cost := Last100RunState.archetype_cost(arch)
		_archetype_button.text = "Archetype: %s (%s pts)" % [arch, str(cost)]
	if _role_button:
		_role_button.text = "Role: %s" % str(_person.get("roleTag", "scavenge"))
	if _skin_button:
		_skin_button.text = "Skin %s" % str(skin_i + 1)
	if _hair_button:
		_hair_button.text = "Hair %s" % str(hair_i + 1)
	if _eye_button:
		_eye_button.text = "Eyes %s" % str(eye_i + 1)
	if _summary:
		_summary.text = "%s · %s · %s · %s pts · look local (not kernel)" % [
			str(_person.get("displayName", "Ash")),
			str(_person.get("archetype", "generalist")),
			str(_person.get("roleTag", "scavenge")),
			str(Last100RunState.archetype_cost(str(_person.get("archetype", "generalist")))),
		]


func _sync_name_from_edit() -> void:
	if _name_edit == null:
		return
	var text := _name_edit.text.strip_edges()
	if text == "":
		text = "Bewohner"
	_person["displayName"] = text


func _on_name_submitted(_text: String) -> void:
	_sync_name_from_edit()
	_paint()


func _on_name_focus_exit() -> void:
	_sync_name_from_edit()
	_paint()


func _on_cycle_role() -> void:
	var cur := str(_person.get("roleTag", "scavenge"))
	var idx := Last100RunState.ROLE_TAGS.find(cur)
	idx = (idx + 1) % Last100RunState.ROLE_TAGS.size()
	_person["roleTag"] = Last100RunState.ROLE_TAGS[idx]
	_paint()


func _on_cycle_skin() -> void:
	_person["skinTone"] = (int(_person.get("skinTone", 0)) + 1) % Last100RunState.SKIN_TONES.size()
	_paint()


func _on_cycle_hair() -> void:
	_person["hairTone"] = (int(_person.get("hairTone", 0)) + 1) % Last100RunState.HAIR_TONES.size()
	_paint()


func _on_cycle_eye() -> void:
	_person["eyeTone"] = (int(_person.get("eyeTone", 0)) + 1) % Last100RunState.EYE_TONES.size()
	_paint()


func _on_save() -> void:
	_sync_name_from_edit()
	if _crew_stub and _crew_stub.has_method("apply_look_update"):
		_crew_stub.call("apply_look_update", _person)
	else:
		_person = Last100RunState.upsert_bewohner(_person)
	_paint()
	if _bridge:
		_bridge.text = "Saved Bewohner look for %s (presentation crewRoster). Not founding-crew rules / not kernel." % str(_person.get("displayName", ""))


func _find(node_name: String) -> Node:
	var root: Node = get_parent()
	if root == null:
		return null
	return root.find_child(node_name, true, false)
