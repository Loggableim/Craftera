class_name Last100BunkerInhabitants
extends RefCounted
## Presentation-only sealed crewRoster stand-ins for the bunker cutaway.
## ColorRect portraits + name/role labels. Not kernel residents / not 3D sprites.

const STRIP_NAME := "InhabitantStrip"
const LIST_NAME := "InhabitantList"
const TITLE_NAME := "InhabitantTitle"
const MAX_SHOWN := 12


static func apply(root: Node) -> void:
	## Paint sealed founding looks into a bottom-left UI strip. Empty roster hides strip.
	if root == null:
		return
	Last100RunState.ensure_loaded()
	var roster: Array = Last100RunState.get_crew_roster()
	var strip := _ensure_strip(root)
	if strip == null:
		return
	var list := strip.find_child(LIST_NAME, true, false) as HBoxContainer
	var title := strip.find_child(TITLE_NAME, true, false) as Label
	if list == null:
		return
	for child in list.get_children():
		child.queue_free()
	if roster.is_empty():
		strip.visible = false
		if title:
			title.text = "Crew · none sealed"
		return
	strip.visible = true
	if title:
		title.text = "Crew · %s sealed" % str(mini(roster.size(), MAX_SHOWN))
	var shown := 0
	for row in roster:
		if shown >= MAX_SHOWN:
			break
		if not (row is Dictionary):
			continue
		list.add_child(_make_card(row as Dictionary))
		shown += 1
	## Also stamp short name labels in the dormitory bay when present.
	_apply_dormitory_labels(root, roster)


static func _ensure_strip(root: Node) -> CanvasLayer:
	var existing := root.get_node_or_null(STRIP_NAME) as CanvasLayer
	if existing:
		return existing
	var strip := CanvasLayer.new()
	strip.name = STRIP_NAME
	strip.layer = 14
	var panel := PanelContainer.new()
	panel.name = "InhabitantPanel"
	panel.anchor_left = 0.0
	panel.anchor_top = 1.0
	panel.anchor_right = 0.0
	panel.anchor_bottom = 1.0
	panel.offset_left = 12.0
	panel.offset_top = -118.0
	panel.offset_right = 420.0
	panel.offset_bottom = -12.0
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
	var list := HBoxContainer.new()
	list.name = LIST_NAME
	list.add_theme_constant_override("separation", 8)
	list.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(list)
	strip.add_child(panel)
	root.add_child(strip)
	return strip


static func _make_card(person: Dictionary) -> Control:
	var card := VBoxContainer.new()
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_theme_constant_override("separation", 2)
	card.custom_minimum_size = Vector2(56, 72)
	card.add_child(_make_portrait(person))
	var name := Label.new()
	name.text = str(person.get("displayName", "Bewohner"))
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	name.add_theme_font_size_override("font_size", 10)
	name.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	name.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(name)
	var role := Label.new()
	role.text = "%s · %s" % [
		str(person.get("archetype", "generalist")),
		str(person.get("roleTag", "scavenge")),
	]
	role.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	role.add_theme_font_size_override("font_size", 9)
	role.modulate = Color(0.85, 0.82, 0.72, 1)
	role.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	role.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(role)
	return card


static func _make_portrait(person: Dictionary) -> Control:
	var box := Control.new()
	box.custom_minimum_size = Vector2(40, 44)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var skin := ColorRect.new()
	skin.position = Vector2(8, 14)
	skin.size = Vector2(24, 26)
	skin.color = Last100RunState.skin_tone_color(int(person.get("skinTone", 2)))
	skin.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var hair := ColorRect.new()
	hair.position = Vector2(9, 6)
	hair.size = Vector2(22, 12)
	hair.color = Last100RunState.hair_tone_color(int(person.get("hairTone", 1)))
	hair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var eye := ColorRect.new()
	eye.position = Vector2(16, 20)
	eye.size = Vector2(8, 6)
	eye.color = Last100RunState.eye_tone_color(int(person.get("eyeTone", 3)))
	eye.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(skin)
	box.add_child(hair)
	box.add_child(eye)
	return box


static func _apply_dormitory_labels(root: Node, roster: Array) -> void:
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	var dorm := rooms.get_node_or_null("room.dormitory") as Node3D
	if dorm == null:
		return
	var holder_name := "InhabitantLabels"
	var old := dorm.get_node_or_null(holder_name)
	if old:
		old.queue_free()
	if roster.is_empty():
		return
	var holder := Node3D.new()
	holder.name = holder_name
	dorm.add_child(holder)
	var count := mini(roster.size(), 4)
	for i in range(count):
		var row: Variant = roster[i]
		if not (row is Dictionary):
			continue
		var person: Dictionary = row as Dictionary
		var label := Label3D.new()
		label.name = "BewohnerLabel%s" % str(i + 1)
		label.text = "%s\n%s" % [
			str(person.get("displayName", "Bewohner")),
			str(person.get("roleTag", "scavenge")),
		]
		label.font_size = 28
		label.modulate = Last100RunState.skin_tone_color(int(person.get("skinTone", 2)))
		label.outline_modulate = Color(0.05, 0.05, 0.06, 0.9)
		label.outline_size = 4
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.position = Vector3(-1.2 + float(i) * 0.85, 1.35, 0.9)
		holder.add_child(label)
		## Cheap Color-ish capsule stand-in under each name.
		var body := MeshInstance3D.new()
		var mesh := CapsuleMesh.new()
		mesh.radius = 0.18
		mesh.height = 0.85
		body.mesh = mesh
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.albedo_color = Last100RunState.skin_tone_color(int(person.get("skinTone", 2)))
		body.material_override = mat
		body.position = Vector3(-1.2 + float(i) * 0.85, 0.55, 0.9)
		holder.add_child(body)
