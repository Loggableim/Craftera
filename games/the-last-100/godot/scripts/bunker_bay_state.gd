class_name Last100BunkerBayState
extends RefCounted
## Projects the visible excavation state from existing room IDs.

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

const CLASSROOM_ROOM_ID := "room.classroom"
# Preserve the existing scene-inspection path used by desktop checkpoint probes.
const RIM_NODE_NAME := "ExpandableBayRim"
const UNBUILT_LIGHT_ENERGY := 0.0

const ROCK_SIZE := Vector3(6.98, 4.05, 6.05)
const META_AUTHORED_VISIBLE := "last100_bay_authored_visible"
# Crew placement reads this marker to distinguish a projected bay from a save fallback.
const META_PROPS_VISIBLE := "last100_bay_props_visible"

static var _rock_material: StandardMaterial3D


static func apply_floor_expansion(root: Node, unlocked: bool) -> void:
	if root == null:
		return
	var shell := root.get_node_or_null("BunkerShell") as Node3D
	if shell == null:
		return
	var expansion := shell.get_node_or_null("FloorExpansion") as Node3D
	if expansion == null:
		return
	expansion.visible = unlocked
	# Preserve authored transforms once; repeated projections must never accumulate.
	for node_name in ["SurfaceLandscape", "RockOverburden", "SteelFrame", "CorridorRail", "CorridorRailUpper"]:
		var node := shell.get_node_or_null(node_name) as CSGBox3D
		if node == null:
			continue
		if not node.has_meta("floor_original_position"):
			node.set_meta("floor_original_position", node.position)
			node.set_meta("floor_original_size", node.size)
		var original_position: Vector3 = node.get_meta("floor_original_position")
		var original_size: Vector3 = node.get_meta("floor_original_size")
		node.position = original_position
		node.size = original_size
		if unlocked:
			if node_name == "SurfaceLandscape" or node_name == "RockOverburden":
				node.position.y += 5.2
			elif node_name == "SteelFrame":
				node.position.y += 2.6
				node.size.y += 5.2
			else:
				# Leave an unobstructed landing at the right of each old deck.
				node.position.x -= 2.75
				node.size.x -= 5.5
	var camera := root.get_node_or_null("CameraRig")
	if camera != null and camera.has_method("set_floor_expanded"):
		camera.call("set_floor_expanded", unlocked)


static func apply_starter_bays(root: Node) -> void:
	apply_bay_progress(root, [])


static func apply_bay_progress(root: Node, built_room_ids: Array) -> void:
	if root == null:
		return
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return

	var built := {}
	for room_id in STARTER_ROOM_IDS:
		built[room_id] = true
	for entry in built_room_ids:
		built[str(entry)] = true

	for child in rooms.get_children():
		var room := child as Node3D
		if room == null or not room.has_node("Shell"):
			continue
		var room_id := str(room.name)
		if room_id == CLASSROOM_ROOM_ID:
			# Android can now construct the annex as well as the desktop host.
			room.visible = built.has(room_id) and (not OS.has_feature("mobile") or OS.has_feature("android"))
			_set_room_contents(room, room.visible)
			continue
		if STARTER_ROOM_IDS.has(room_id) or EXPANDABLE_ROOM_IDS.has(room_id) or room_id.begins_with("room."):
			var operational := built.has(room_id)
			_set_room_contents(room, operational)
			_set_rock_fill(room, not operational)


static func _set_room_contents(room: Node3D, operational: bool) -> void:
	for child in room.get_children():
		var item := child as Node3D
		if item == null or item.name == RIM_NODE_NAME:
			continue
		var is_props := item.name == "Props"
		var visibility_key := META_PROPS_VISIBLE if is_props else META_AUTHORED_VISIBLE
		if (is_props or not operational) and not item.has_meta(visibility_key):
			item.set_meta(visibility_key, item.visible)
		if operational:
			if item.has_meta(visibility_key):
				item.visible = bool(item.get_meta(visibility_key))
				if not is_props:
					item.remove_meta(visibility_key)
		else:
			item.hide()


static func _set_rock_fill(room: Node3D, blocked: bool) -> void:
	var rock := room.get_node_or_null(RIM_NODE_NAME) as CSGBox3D
	if rock == null and blocked:
		rock = CSGBox3D.new()
		rock.name = RIM_NODE_NAME
		rock.size = ROCK_SIZE
		# Fill the whole room envelope, including its front lip and back wall.
		rock.position.z = 0.02
		rock.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		rock.material = _fill_material()
		room.add_child(rock)
	if rock:
		rock.visible = blocked


static func _fill_material() -> StandardMaterial3D:
	if _rock_material == null:
		_rock_material = StandardMaterial3D.new()
		# The unexcavated bays use the same cool slate palette as the bunker shell.
		_rock_material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		_rock_material.albedo_texture = _rock_texture()
		_rock_material.uv1_triplanar = true
		_rock_material.uv1_world_triplanar = true
		_rock_material.uv1_scale = Vector3(0.42, 0.42, 0.42)
	return _rock_material


static func _rock_texture() -> NoiseTexture2D:
	# Keep the fill independent of the legacy, export-excluded room textures.
	# 128x128 with 3 octaves keeps seamless triplanar slate detail at ~6.7x lower CPU cost.
	var grain := FastNoiseLite.new()
	grain.seed = 83
	grain.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	grain.frequency = 0.09
	grain.fractal_octaves = 3
	var colors := Gradient.new()
	colors.colors = PackedColorArray([Color("#202b35"), Color("#52616a")])
	var texture := NoiseTexture2D.new()
	texture.width = 128
	texture.height = 128
	texture.seamless = true
	texture.noise = grain
	texture.color_ramp = colors
	return texture
