class_name Last100BunkerProps
extends RefCounted
## Curated CC0 Kenney / KayKit props for the bunker cutaway (presentation only).
## Prefer imported .glb/.gltf when Godot has written import sidecars; otherwise
## retint existing CSG crates/barrels with looted albedos and add a few BoxMesh
## MeshInstance3D stand-ins. Phone-safe: few instances. appliedToKernel false.

const KENNEY_FACTORY := "res://assets/props/3d/kenney-factory/"
const KAYKIT := "res://assets/props/3d/kaykit/"
const QUATERNIUS := "res://assets/props/3d/quaternius-scifi/"
const KAYKIT_FURNITURE := "res://assets/props/3d/kaykit-furniture/"
const MAT_INDUSTRIAL := "res://materials/industrial_tiles.tres"
const MAT_FACTORY_STEEL := "res://materials/factory_steel_loot.tres"
const MAT_KAYKIT_CRATE := "res://materials/kaykit_crate.tres"

## room id -> mesh placements (imported packs when available)
const MESH_PLACEMENTS := {
	"room.generator": [
		{"file": "box-small.glb", "pack": "kenney", "pos": Vector3(2.05, -1.55, 1.15), "scale": 0.55},
		{"file": "machine-connection-pipe.glb", "pack": "kenney", "pos": Vector3(1.85, -0.2, -0.35), "scale": 0.28},
		{"file": "hopper-square.glb", "pack": "kenney", "pos": Vector3(-2.1, -1.55, 1.1), "scale": 0.4},
	],
	"room.storage": [
		{"file": "box-large.glb", "pack": "kenney", "pos": Vector3(1.85, -1.55, -0.55), "scale": 0.5},
		{"file": "box-wide.glb", "pack": "kenney", "pos": Vector3(-1.9, -1.55, 0.95), "scale": 0.45},
		{"file": "containers_A.gltf", "pack": "kaykit", "pos": Vector3(0.35, -1.55, 1.35), "scale": 1.6},
		{"file": "Prop_Crate3.gltf", "pack": "quaternius", "pos": Vector3(-0.85, -1.55, -1.1), "scale": 0.55},
		{"file": "Prop_Barrel_Large.gltf", "pack": "quaternius", "pos": Vector3(2.35, -1.55, 1.15), "scale": 0.5},
	],
	"room.workshop": [
		{"file": "box-long.glb", "pack": "kenney", "pos": Vector3(1.55, -1.55, 0.85), "scale": 0.42},
		{"file": "machine.glb", "pack": "kenney", "pos": Vector3(2.05, -1.55, -0.55), "scale": 0.35},
		{"file": "pipe-large-long.glb", "pack": "kenney", "pos": Vector3(-2.35, 0.35, -0.85), "scale": 0.22},
		{"file": "cog-a.glb", "pack": "kenney", "pos": Vector3(-1.55, -0.85, 1.05), "scale": 0.45},
		{"file": "lever-double.glb", "pack": "kenney", "pos": Vector3(1.35, -1.15, 1.15), "scale": 0.38},
		{"file": "Prop_Vent_Small.gltf", "pack": "quaternius", "pos": Vector3(-1.85, -1.35, 0.35), "scale": 0.45},
	],
	"room.canteen": [
		{"file": "cargo_A_packed.gltf", "pack": "kaykit", "pos": Vector3(1.55, -1.55, 1.35), "scale": 1.4},
		{"file": "containers_B.gltf", "pack": "kaykit", "pos": Vector3(-2.15, -1.55, 1.2), "scale": 1.35},
		{"file": "box-small.glb", "pack": "kenney", "pos": Vector3(1.9, -1.45, -1.55), "scale": 0.4},
		{"file": "shelf_B_large.gltf", "pack": "furniture", "pos": Vector3(0.1, -1.85, 0.15), "scale": 0.7},
		{"file": "chair_A.gltf", "pack": "furniture", "pos": Vector3(0.65, -1.85, 0.45), "scale": 0.7},
	],
	"room.clinic": [
		{"file": "containers_C.gltf", "pack": "kaykit", "pos": Vector3(-2.2, -1.55, 1.25), "scale": 1.3},
		{"file": "box-wide.glb", "pack": "kenney", "pos": Vector3(1.55, -1.55, 1.35), "scale": 0.38},
		{"file": "cone.glb", "pack": "kenney", "pos": Vector3(0.55, -1.55, 1.55), "scale": 0.42},
		{"file": "bed_single_A.gltf", "pack": "furniture", "pos": Vector3(0.2, -1.85, -0.65), "scale": 0.65},
	],
	"room.security": [
		{"file": "containers_D.gltf", "pack": "kaykit", "pos": Vector3(-1.85, -1.55, 1.35), "scale": 1.35},
		{"file": "cone.glb", "pack": "kenney", "pos": Vector3(1.65, -1.55, 1.55), "scale": 0.45},
		{"file": "button-floor-square.glb", "pack": "kenney", "pos": Vector3(0.0, -1.82, 0.15), "scale": 0.55},
		{"file": "lever-double.glb", "pack": "kenney", "pos": Vector3(2.05, -1.15, 0.85), "scale": 0.36},
		{"file": "Prop_Computer.gltf", "pack": "quaternius", "pos": Vector3(-0.65, -1.55, 0.55), "scale": 0.5},
	],
}

## CSG node names that receive looted albedo materials (always works without .import).
const CSG_ALBEDO_TARGETS := {
	"room.generator": {
		"SpareCrate": MAT_KAYKIT_CRATE,
		"FloorGrate": MAT_FACTORY_STEEL,
	},
	"room.storage": {
		"Crate0": MAT_KAYKIT_CRATE,
		"Crate1": MAT_FACTORY_STEEL,
		"Crate2": MAT_INDUSTRIAL,
		"Crate5": MAT_FACTORY_STEEL,
		"Crate7": MAT_KAYKIT_CRATE,
		"Barrel0": MAT_FACTORY_STEEL,
		"Barrel1": MAT_INDUSTRIAL,
	},
	"room.workshop": {
		"PartsBin": MAT_KAYKIT_CRATE,
		"ToolCabinet": MAT_FACTORY_STEEL,
		"WorkbenchTop": MAT_INDUSTRIAL,
	},
	"room.canteen": {
		"ServingCounter": MAT_FACTORY_STEEL,
		"KitchenStack": MAT_KAYKIT_CRATE,
		"ShelfBoard": MAT_INDUSTRIAL,
	},
	"room.clinic": {
		"SupplyShelf": MAT_FACTORY_STEEL,
		"FloorMat": MAT_INDUSTRIAL,
	},
	"room.security": {
		"AmmoCrate": MAT_KAYKIT_CRATE,
		"WeaponLocker": MAT_FACTORY_STEEL,
		"SideLocker": MAT_INDUSTRIAL,
	},
}

## Primitive MeshInstance3D stand-ins when glTF/GLB is not yet importable.
const STANDIN_PLACEMENTS := {
	"room.generator": [
		{"kind": "box", "name": "LootStandinCrate", "pos": Vector3(2.2, -1.45, 1.4), "size": Vector3(0.9, 0.7, 0.9), "mat": MAT_KAYKIT_CRATE},
	],
	"room.storage": [
		{"kind": "box", "name": "LootStandinBayCrate", "pos": Vector3(0.2, -1.35, -0.2), "size": Vector3(1.1, 0.85, 1.1), "mat": MAT_FACTORY_STEEL},
		{"kind": "cylinder", "name": "LootStandinBarrel", "pos": Vector3(2.55, -1.15, 0.55), "radius": 0.38, "height": 1.15, "mat": MAT_INDUSTRIAL},
	],
	"room.workshop": [
		{"kind": "box", "name": "LootStandinParts", "pos": Vector3(-2.35, -1.35, 0.85), "size": Vector3(0.85, 0.75, 0.85), "mat": MAT_KAYKIT_CRATE},
	],
	"room.canteen": [
		{"kind": "box", "name": "LootStandinPantry", "pos": Vector3(1.7, -1.4, 1.4), "size": Vector3(0.95, 0.8, 0.95), "mat": MAT_KAYKIT_CRATE},
	],
	"room.clinic": [
		{"kind": "box", "name": "LootStandinMedCrate", "pos": Vector3(-2.15, -1.4, 1.25), "size": Vector3(0.9, 0.75, 0.9), "mat": MAT_FACTORY_STEEL},
	],
	"room.security": [
		{"kind": "box", "name": "LootStandinAmmo", "pos": Vector3(1.85, -1.4, 1.35), "size": Vector3(0.85, 0.65, 0.7), "mat": MAT_KAYKIT_CRATE},
	],
}


static func apply(root: Node) -> void:
	if root == null:
		return
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	if rooms == null:
		return
	_apply_csg_albedos(rooms)
	## Per-room: meshes when imports exist, otherwise MeshInstance stand-ins.
	for room_id in MESH_PLACEMENTS.keys():
		if not _apply_mesh_pack(rooms, room_id):
			_apply_standins_for_room(rooms, room_id)


static func _apply_csg_albedos(rooms: Node) -> void:
	for room_id in CSG_ALBEDO_TARGETS.keys():
		var room: Node = rooms.get_node_or_null(room_id)
		if room == null:
			continue
		var props: Node = room.get_node_or_null("Props")
		if props == null:
			continue
		var map: Dictionary = CSG_ALBEDO_TARGETS[room_id]
		for node_name in map.keys():
			var target: Node = props.get_node_or_null(node_name)
			if target == null:
				continue
			var mat_path: String = str(map[node_name])
			if not ResourceLoader.exists(mat_path):
				continue
			var mat: Material = load(mat_path) as Material
			if mat == null:
				continue
			if target is CSGShape3D:
				(target as CSGShape3D).material = mat
			elif target is MeshInstance3D:
				(target as MeshInstance3D).material_override = mat


static func _apply_mesh_pack(rooms: Node, room_id: String) -> bool:
	var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
	if room == null:
		return false
	var props: Node3D = room.get_node_or_null("Props") as Node3D
	if props == null:
		props = Node3D.new()
		props.name = "Props"
		room.add_child(props)
	var holder := props.get_node_or_null("LootedMeshes") as Node3D
	if holder == null:
		holder = Node3D.new()
		holder.name = "LootedMeshes"
		props.add_child(holder)
	var placed := false
	for spec in MESH_PLACEMENTS[room_id]:
		if _try_instance(holder, spec):
			placed = true
	return placed


static func _try_instance(parent: Node3D, spec: Dictionary) -> bool:
	var file: String = str(spec.get("file", ""))
	if file.is_empty():
		return false
	var pack: String = str(spec.get("pack", "kenney"))
	var base: String = KENNEY_FACTORY
	match pack:
		"kaykit":
			base = KAYKIT
		"quaternius":
			base = QUATERNIUS
		"furniture":
			base = KAYKIT_FURNITURE
		_:
			base = KENNEY_FACTORY
	var path: String = base + file
	if not ResourceLoader.exists(path):
		var alt := path
		if path.ends_with(".gltf"):
			alt = path.get_basename() + ".glb"
		elif path.ends_with(".glb"):
			alt = path.get_basename() + ".gltf"
		if ResourceLoader.exists(alt):
			path = alt
		else:
			return false
	var packed: Resource = load(path)
	if packed == null:
		return false
	var node: Node3D = null
	if packed is PackedScene:
		node = (packed as PackedScene).instantiate() as Node3D
	elif packed is Mesh:
		var mi := MeshInstance3D.new()
		mi.mesh = packed as Mesh
		node = mi
	if node == null:
		return false
	node.name = "Loot_%s" % file.get_basename()
	node.position = spec.get("pos", Vector3.ZERO)
	var sc: float = float(spec.get("scale", 0.3))
	node.scale = Vector3(sc, sc, sc)
	parent.add_child(node)
	return true


static func _apply_standins_for_room(rooms: Node, room_id: String) -> void:
	if not STANDIN_PLACEMENTS.has(room_id):
		return
	var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
	if room == null:
		return
	var props: Node3D = room.get_node_or_null("Props") as Node3D
	if props == null:
		return
	var holder := props.get_node_or_null("LootedMeshes") as Node3D
	if holder == null:
		holder = Node3D.new()
		holder.name = "LootedMeshes"
		props.add_child(holder)
	for spec in STANDIN_PLACEMENTS[room_id]:
		_add_standin(holder, spec)


static func _add_standin(parent: Node3D, spec: Dictionary) -> void:
	var name: String = str(spec.get("name", "LootStandin"))
	if parent.get_node_or_null(name) != null:
		return
	var mi := MeshInstance3D.new()
	mi.name = name
	mi.position = spec.get("pos", Vector3.ZERO)
	var kind: String = str(spec.get("kind", "box"))
	if kind == "cylinder":
		var cyl := CylinderMesh.new()
		cyl.top_radius = float(spec.get("radius", 0.4))
		cyl.bottom_radius = float(spec.get("radius", 0.4))
		cyl.height = float(spec.get("height", 1.0))
		cyl.radial_segments = 12
		mi.mesh = cyl
	else:
		var box := BoxMesh.new()
		box.size = spec.get("size", Vector3.ONE)
		mi.mesh = box
	var mat_path: String = str(spec.get("mat", MAT_FACTORY_STEEL))
	if ResourceLoader.exists(mat_path):
		mi.material_override = load(mat_path) as Material
	parent.add_child(mi)


## Soft generator spark / smoke for AmbientPulse — charcoal/steel, not neon.
static func attach_ambient_spark(root: Node) -> void:
	if root == null:
		return
	if root.get_node_or_null("AmbientSpark") != null:
		return
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	var anchor: Node3D = null
	if rooms:
		var gen: Node = rooms.get_node_or_null("room.generator")
		if gen:
			anchor = gen.get_node_or_null("Props/SparksLamp") as Node3D
			if anchor == null:
				anchor = gen as Node3D
	var host := Node3D.new()
	host.name = "AmbientSpark"
	root.add_child(host)
	if anchor and anchor.is_inside_tree():
		host.global_position = anchor.global_position + Vector3(0.05, 0.12, 0.05)
	elif anchor:
		host.position = anchor.position + Vector3(0.05, 0.12, 0.05)
	else:
		host.position = Vector3(0, 0.5, 0)
	var particles := CPUParticles3D.new()
	particles.name = "Sparks"
	particles.amount = 10
	particles.lifetime = 0.7
	particles.preprocess = 0.2
	particles.emitting = true
	particles.explosiveness = 0.05
	particles.randomness = 0.55
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 35.0
	particles.gravity = Vector3(0, -0.4, 0)
	particles.initial_velocity_min = 0.15
	particles.initial_velocity_max = 0.55
	particles.scale_amount_min = 0.04
	particles.scale_amount_max = 0.09
	particles.color = Color(0.85, 0.72, 0.42, 0.75)
	var spark_path := "res://assets/effects/spark_05.png"
	if not ResourceLoader.exists(spark_path):
		spark_path = "res://assets/effects/spark_01.png"
	if ResourceLoader.exists(spark_path):
		var mat := StandardMaterial3D.new()
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.albedo_texture = load(spark_path) as Texture2D
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		particles.material_override = mat
	host.add_child(particles)
