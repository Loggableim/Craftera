class_name Last100BunkerBayState
extends RefCounted
## godot-presentation bay visuals for THE LAST 100.
## Starter rooms stay lit; expandable bays read as empty until built.
## Aligns with content/rooms.json startingPresent and design/PROGRESSION_ARC.md.
## Does not invent construction progress or call the JavaScript kernel.
## No floating PLACEHOLDER Label3D captions.

const STARTER_ROOM_IDS := [
	"room.generator",
	"room.water-treatment",
	"room.ventilation",
	"room.dormitory",
]

const EXPANDABLE_ROOM_IDS := [
	"room.storage",
	"room.workshop",
	"room.canteen",
	"room.hydroponics",
	"room.clinic",
	"room.security",
]

const RIM_NODE_NAME := "ExpandableBayRim"
const META_LIGHT_ENERGY := "last100_bay_light_energy"
const META_LIGHT_VISIBLE := "last100_bay_light_visible"
const META_PROPS_VISIBLE := "last100_bay_props_visible"

static var _dim_overlay_material: StandardMaterial3D


static func apply_starter_bays(root: Node) -> void:
	apply_bay_progress(root, [])


static func apply_bay_progress(root: Node, built_room_ids: Array) -> void:
	var rooms := _rooms_root(root)
	if rooms == null:
		return
	var built := {}
	for room_id in STARTER_ROOM_IDS:
		built[str(room_id)] = true
	for entry in built_room_ids:
		var room_id := str(entry)
		if room_id != "":
			built[room_id] = true
	for child in rooms.get_children():
		if not child is Node3D:
			continue
		var room := child as Node3D
		var operational: bool = built.has(str(room.name))
		if EXPANDABLE_ROOM_IDS.has(str(room.name)) or STARTER_ROOM_IDS.has(str(room.name)):
			_apply_room(room, operational)
		elif not operational:
			# Unknown later rooms stay dim if present in the tree.
			_apply_room(room, false)


static func _rooms_root(root: Node) -> Node:
	if root == null:
		return null
	return root.get_node_or_null("BunkerShell/Rooms")


static func _apply_room(room: Node3D, operational: bool) -> void:
	_set_shell_darken(room, operational)
	_set_lights(room, operational)
	_set_props(room, operational)
	_set_rim(room, operational)


static func _set_shell_darken(room: Node3D, operational: bool) -> void:
	# Node3D has no CanvasItem modulate; darken Shell geometry via material_overlay.
	var shell := room.get_node_or_null("Shell")
	if shell == null:
		return
	_set_geometry_darken(shell, operational)


static func _set_geometry_darken(node: Node, operational: bool) -> void:
	if node is GeometryInstance3D:
		var geometry := node as GeometryInstance3D
		geometry.material_overlay = null if operational else _dim_overlay()
	for child in node.get_children():
		_set_geometry_darken(child, operational)


static func _dim_overlay() -> StandardMaterial3D:
	if _dim_overlay_material == null:
		_dim_overlay_material = StandardMaterial3D.new()
		_dim_overlay_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_dim_overlay_material.albedo_color = Color(0.2, 0.22, 0.26, 0.78)
		_dim_overlay_material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		_dim_overlay_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	return _dim_overlay_material


static func _set_lights(room: Node3D, operational: bool) -> void:
	for node in room.get_children():
		if not node is OmniLight3D:
			continue
		var light := node as OmniLight3D
		if not light.has_meta(META_LIGHT_ENERGY):
			light.set_meta(META_LIGHT_ENERGY, light.light_energy)
			light.set_meta(META_LIGHT_VISIBLE, light.visible)
		if operational:
			light.visible = bool(light.get_meta(META_LIGHT_VISIBLE))
			light.light_energy = float(light.get_meta(META_LIGHT_ENERGY))
		else:
			light.visible = false
			light.light_energy = 0.0


static func _set_props(room: Node3D, operational: bool) -> void:
	var props := room.get_node_or_null("Props") as Node3D
	if props == null:
		return
	if not props.has_meta(META_PROPS_VISIBLE):
		props.set_meta(META_PROPS_VISIBLE, props.visible)
	props.visible = bool(props.get_meta(META_PROPS_VISIBLE)) if operational else false


static func _set_rim(room: Node3D, operational: bool) -> void:
	var existing := room.get_node_or_null(RIM_NODE_NAME) as CSGBox3D
	if operational:
		if existing:
			existing.visible = false
		return
	if existing == null:
		existing = CSGBox3D.new()
		existing.name = RIM_NODE_NAME
		existing.size = Vector3(6.95, 3.85, 0.06)
		existing.position = Vector3(0.0, 0.0, 2.92)
		var material := StandardMaterial3D.new()
		material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		material.albedo_color = Color(0.55, 0.6, 0.68, 0.35)
		material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		existing.material = material
		room.add_child(existing)
	existing.visible = true
