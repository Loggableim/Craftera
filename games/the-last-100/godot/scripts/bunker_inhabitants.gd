class_name Last100BunkerInhabitants
extends RefCounted
## Presentation-only sealed crewRoster stand-ins for the bunker cutaway.
## Kenney CC0 Sprite3D bodies + UI strip portraits. Idle bob + one post-Seal job beat.
## Not kernel residents.

const STRIP_NAME := "InhabitantStrip"
const LIST_NAME := "InhabitantList"
const TITLE_NAME := "InhabitantTitle"
const HOLDER_NAME := "InhabitantBodies"
const MAX_SHOWN := 12
const PIXEL_SIZE := 0.012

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
	"scavenge": "room.dormitory",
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
		_clear_bodies(root)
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
	_apply_dormitory_bodies(root, roster)


static func _make_card(person: Dictionary) -> Control:
	var card := VBoxContainer.new()
	card.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_theme_constant_override("separation", 2)
	card.custom_minimum_size = Vector2(56, 78)
	card.add_child(Last100BewohnerPortrait.make_ui_portrait(person, Vector2(48, 52)))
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
	panel.offset_top = -128.0
	panel.offset_right = 460.0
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
	_layout_strip(panel)
	var viewport := panel.get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_strip.bind(panel)):
		viewport.size_changed.connect(_layout_strip.bind(panel))
	return strip


static func _layout_strip(panel: PanelContainer) -> void:
	if panel == null or not is_instance_valid(panel):
		return
	var viewport := panel.get_viewport()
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
		panel.offset_left = size.x - 584.0
		panel.offset_top = -220.0
		panel.offset_right = size.x - 12.0
		panel.offset_bottom = -104.0
	else:
		# Desktop: also keep the decorative strip clear of the bottom flow bar.
		panel.offset_left = size.x - 480.0
		panel.offset_top = -220.0
		panel.offset_right = size.x - 12.0
		panel.offset_bottom = -104.0


static func _clear_bodies(root: Node) -> void:
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	var dorm := rooms.get_node_or_null("room.dormitory") as Node3D
	if dorm == null:
		return
	var old := dorm.get_node_or_null(HOLDER_NAME)
	if old:
		old.queue_free()


static func _apply_dormitory_bodies(root: Node, roster: Array) -> void:
	var rooms := root.get_node_or_null("BunkerShell/Rooms") as Node3D
	if rooms == null:
		return
	var dorm := rooms.get_node_or_null("room.dormitory") as Node3D
	if dorm == null:
		return
	var old := dorm.get_node_or_null(HOLDER_NAME)
	if old:
		old.queue_free()
	if roster.is_empty():
		return
	var holder := Node3D.new()
	holder.name = HOLDER_NAME
	dorm.add_child(holder)
	var count := mini(roster.size(), 4)
	var bodies: Array = []
	for i in range(count):
		var row: Variant = roster[i]
		if not (row is Dictionary):
			continue
		var person: Dictionary = row as Dictionary
		var body := _make_sprite_body(person, i)
		holder.add_child(body)
		bodies.append({"node": body, "person": person, "index": i})
		_start_idle_motion(root, body, i)
	if _job_beat_armed and not bodies.is_empty():
		_job_beat_armed = false
		var pick: Dictionary = bodies[0] as Dictionary
		_play_job_beat(root, rooms, dorm, pick["node"] as Node3D, pick["person"] as Dictionary)


static func _make_sprite_body(person: Dictionary, index: int) -> Node3D:
	var pivot := Node3D.new()
	pivot.name = "BewohnerBody%s" % str(index + 1)
	pivot.position = Vector3(-1.2 + float(index) * 0.85, 0.55, 0.9)
	var sprite := Sprite3D.new()
	sprite.name = "Sprite"
	sprite.texture = Last100BewohnerPortrait.texture_for(person, "idle")
	sprite.modulate = Last100BewohnerPortrait.modulate_for(person)
	sprite.pixel_size = PIXEL_SIZE
	sprite.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sprite.shaded = false
	sprite.alpha_cut = SpriteBase3D.ALPHA_CUT_OPAQUE_PREPASS
	sprite.position = Vector3(0, 0.35, 0)
	pivot.add_child(sprite)
	var label := Label3D.new()
	label.name = "Name"
	label.text = "%s\n%s" % [
		str(person.get("displayName", "Bewohner")),
		str(person.get("roleTag", "scavenge")),
	]
	label.font_size = 26
	label.modulate = Color(0.95, 0.9, 0.78, 1)
	label.outline_modulate = Color(0.05, 0.05, 0.06, 0.9)
	label.outline_size = 4
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.position = Vector3(0, 1.05, 0)
	pivot.add_child(label)
	pivot.set_meta("home_pos", pivot.position)
	pivot.set_meta("person_id", str(person.get("id", "")))
	return pivot


static func _start_idle_motion(_root: Node, body: Node3D, index: int) -> void:
	if body == null:
		return
	var sprite := body.get_node_or_null("Sprite") as Node3D
	if sprite == null:
		sprite = body
	var base_y: float = sprite.position.y
	var phase := 0.55 + float(index) * 0.17
	var amp := 0.035 + float(index % 3) * 0.008
	## Tween owned by body so refresh/free cancels motion cleanly.
	var tween := body.create_tween()
	tween.set_loops()
	tween.tween_property(sprite, "position:y", base_y + amp, phase).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_property(sprite, "position:y", base_y - amp * 0.6, phase).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)


static func _play_job_beat(_root: Node, rooms: Node3D, dorm: Node3D, body: Node3D, person: Dictionary) -> void:
	## One Bewohner walks to a role bay, swaps to work pose, then idles there.
	if rooms == null or dorm == null or body == null:
		return
	var role := str(person.get("roleTag", "scavenge"))
	var target_room := _resolve_job_room(rooms, role)
	var dest_local := _job_destination_in_dorm_space(dorm, target_room, body)
	var sprite := body.get_node_or_null("Sprite") as Sprite3D
	var label := body.get_node_or_null("Name") as Label3D
	var display := str(person.get("displayName", "Bewohner"))
	var verb := str(JOB_VERB.get(role, "working"))
	if label:
		label.text = "%s\n%s…" % [display, verb]
	if sprite:
		sprite.texture = Last100BewohnerPortrait.texture_for(person, "walk")
	var tween := body.create_tween()
	tween.tween_property(body, "position", dest_local, 1.15).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_callback(func() -> void:
		if not is_instance_valid(body):
			return
		if is_instance_valid(sprite):
			sprite.texture = Last100BewohnerPortrait.texture_for(person, "work")
		if is_instance_valid(label):
			label.text = "%s\n%s" % [display, verb]
	)
	tween.tween_property(body, "scale", Vector3(1.08, 1.08, 1.08), 0.22).set_trans(Tween.TRANS_BACK).set_ease(Tween.EASE_OUT)
	tween.tween_property(body, "scale", Vector3.ONE, 0.28).set_trans(Tween.TRANS_SINE).set_ease(Tween.EASE_IN_OUT)
	tween.tween_interval(0.85)
	tween.tween_callback(func() -> void:
		if not is_instance_valid(body):
			return
		if is_instance_valid(sprite):
			sprite.texture = Last100BewohnerPortrait.texture_for(person, "idle")
		if is_instance_valid(label):
			label.text = "%s\n%s" % [display, role]
	)


static func _resolve_job_room(rooms: Node3D, role: String) -> Node3D:
	var preferred := str(ROLE_BAY.get(role, "room.dormitory"))
	var node := rooms.get_node_or_null(preferred) as Node3D
	if node:
		return node
	var fallback := str(ROLE_FALLBACK_BAY.get(role, "room.generator"))
	node = rooms.get_node_or_null(fallback) as Node3D
	if node:
		return node
	return rooms.get_node_or_null("room.dormitory") as Node3D


static func _job_destination_in_dorm_space(dorm: Node3D, target_room: Node3D, body: Node3D) -> Vector3:
	## Convert a point in the target bay into dormitory-local space (holder lives under dorm).
	if target_room == null or dorm == null:
		return body.position + Vector3(0.6, 0, 0.2)
	var world_pt: Vector3 = target_room.global_position + Vector3(0.0, 0.55, 0.85)
	## Prefer staying visible in the cutaway: clamp travel so we don't leave the frame entirely.
	var local := dorm.to_local(world_pt)
	local.y = 0.55
	local.x = clampf(local.x, -2.4, 2.4)
	local.z = clampf(local.z, -0.2, 1.6)
	## If target is far (other floor), nudge within dorm toward the bay's X.
	if absf(local.x - body.position.x) < 0.15 and absf(local.z - body.position.z) < 0.15:
		local = body.position + Vector3(0.75, 0, 0.15)
	return local
