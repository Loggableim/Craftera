class_name Last100BunkerProps
extends RefCounted
## Curated CC0 Kenney / KayKit / Quaternius props for the bunker cutaway (presentation only).
## Prefer imported .glb/.gltf when Godot has written import sidecars; otherwise
## retint existing CSG crates/barrels with looted albedos and add a few BoxMesh
## MeshInstance3D stand-ins. Phone-safe: few instances. appliedToKernel false.

const KENNEY_FACTORY := "res://assets/props/3d/kenney-factory/"
const KAYKIT := "res://assets/props/3d/kaykit/"
const QUATERNIUS := "res://assets/props/3d/quaternius-scifi/"
const KAYKIT_FURNITURE := "res://assets/props/3d/kaykit-furniture/"
const MODERN_INTERIOR := "res://assets/props/3d/modern-interior/"
const MAT_INDUSTRIAL := "res://materials/industrial_tiles.tres"
const MAT_FACTORY_STEEL := "res://materials/factory_steel_loot.tres"
const MAT_KAYKIT_CRATE := "res://materials/kaykit_crate.tres"

## room id -> mesh placements (imported packs when available)
const MESH_PLACEMENTS := {
	"room.generator": [
		{"file": "box-small.glb", "pack": "kenney", "pos": Vector3(2.05, -1.55, 1.15), "scale": 0.55},
		{"file": "machine-connection-pipe.glb", "pack": "kenney", "pos": Vector3(1.85, -0.2, -0.35), "scale": 0.28},
		{"file": "hopper-square.glb", "pack": "kenney", "pos": Vector3(-2.1, -1.55, 1.1), "scale": 0.4},
		{"file": "machine-fortified.glb", "pack": "kenney", "pos": Vector3(-1.65, -1.55, -0.85), "scale": 0.32},
		{"file": "cog-b.glb", "pack": "kenney", "pos": Vector3(0.85, -0.95, 1.25), "scale": 0.4},
		{"file": "lever-single.glb", "pack": "kenney", "pos": Vector3(2.15, -1.15, 0.35), "scale": 0.36},
		{"file": "Prop_Light_Floor.gltf", "pack": "quaternius", "pos": Vector3(-0.35, -1.82, 1.45), "scale": 0.55},
		{"file": "hopper-high-square.glb", "pack": "kenney", "pos": Vector3(-2.2, -1.55, -1.35), "scale": 0.32},
		{"file": "cog-e.glb", "pack": "kenney", "pos": Vector3(1.15, -0.65, -1.25), "scale": 0.38},
		{"file": "floor.glb", "pack": "kenney", "pos": Vector3(0.05, -1.85, -0.55), "scale": 0.42},
		{"file": "pipe-large.glb", "pack": "kenney", "pos": Vector3(-0.25, 0.35, -1.25), "scale": 0.24},
		{"file": "pipe-large-bend.glb", "pack": "kenney", "pos": Vector3(1.45, 0.15, 0.65), "scale": 0.24},
		{"file": "button-floor-round.glb", "pack": "kenney", "pos": Vector3(-1.05, -1.82, 0.35), "scale": 0.48},
	],
	"room.storage": [
		{"file": "box-large.glb", "pack": "kenney", "pos": Vector3(1.85, -1.55, -0.55), "scale": 0.5},
		{"file": "box-wide.glb", "pack": "kenney", "pos": Vector3(-1.9, -1.55, 0.95), "scale": 0.45},
		{"file": "containers_A.gltf", "pack": "kaykit", "pos": Vector3(0.35, -1.55, 1.35), "scale": 1.6},
		{"file": "Prop_Crate3.gltf", "pack": "quaternius", "pos": Vector3(-0.85, -1.55, -1.1), "scale": 0.55},
		{"file": "Prop_Barrel_Large.gltf", "pack": "quaternius", "pos": Vector3(2.35, -1.55, 1.15), "scale": 0.5},
		{"file": "Prop_Crate4.gltf", "pack": "quaternius", "pos": Vector3(1.15, -1.55, 1.45), "scale": 0.5},
		{"file": "Prop_Clamp.gltf", "pack": "quaternius", "pos": Vector3(-2.25, -1.35, -0.35), "scale": 0.45},
		{"file": "cargo_B_packed.gltf", "pack": "kaykit", "pos": Vector3(-0.15, -1.55, -1.35), "scale": 1.35},
		{"file": "door-wide-open.glb", "pack": "kenney", "pos": Vector3(-2.45, -1.55, -1.35), "scale": 0.34},
	],
	"room.workshop": [
		{"file": "box-long.glb", "pack": "kenney", "pos": Vector3(1.55, -1.55, 0.85), "scale": 0.42},
		{"file": "machine.glb", "pack": "kenney", "pos": Vector3(2.05, -1.55, -0.55), "scale": 0.35},
		{"file": "pipe-large-long.glb", "pack": "kenney", "pos": Vector3(-2.35, 0.35, -0.85), "scale": 0.22},
		{"file": "cog-a.glb", "pack": "kenney", "pos": Vector3(-1.55, -0.85, 1.05), "scale": 0.45},
		{"file": "lever-double.glb", "pack": "kenney", "pos": Vector3(1.35, -1.15, 1.15), "scale": 0.38},
		{"file": "Prop_Vent_Small.gltf", "pack": "quaternius", "pos": Vector3(-1.85, -1.35, 0.35), "scale": 0.45},
		{"file": "machine-bed.glb", "pack": "kenney", "pos": Vector3(-0.55, -1.55, -1.15), "scale": 0.32},
		{"file": "hopper-round.glb", "pack": "kenney", "pos": Vector3(2.25, -1.55, 1.15), "scale": 0.35},
		{"file": "cog-c.glb", "pack": "kenney", "pos": Vector3(0.55, -0.75, 1.25), "scale": 0.38},
		{"file": "Prop_AccessPoint.gltf", "pack": "quaternius", "pos": Vector3(-2.15, -1.55, 1.25), "scale": 0.45},
		{"file": "door-wide-half.glb", "pack": "kenney", "pos": Vector3(2.45, -1.55, -1.35), "scale": 0.34},
		{"file": "pipe-large-curve.glb", "pack": "kenney", "pos": Vector3(0.75, 0.45, -1.05), "scale": 0.22},
		{"file": "pipe-large-bump.glb", "pack": "kenney", "pos": Vector3(-1.15, 0.25, 0.55), "scale": 0.24},
		{"file": "button-floor-square-small.glb", "pack": "kenney", "pos": Vector3(0.35, -1.82, 0.25), "scale": 0.48},
	],
	"room.canteen": [
		{"file": "cargo_A_packed.gltf", "pack": "kaykit", "pos": Vector3(1.55, -1.55, 1.35), "scale": 1.4},
		{"file": "containers_B.gltf", "pack": "kaykit", "pos": Vector3(-2.15, -1.55, 1.2), "scale": 1.35},
		{"file": "box-small.glb", "pack": "kenney", "pos": Vector3(1.9, -1.45, -1.55), "scale": 0.4},
		{"file": "shelf_B_large.gltf", "pack": "furniture", "pos": Vector3(0.1, -1.85, 0.15), "scale": 0.7},
		{"file": "chair_A.gltf", "pack": "furniture", "pos": Vector3(0.65, -1.85, 0.45), "scale": 0.7},
		{"file": "cabinet_medium.gltf", "pack": "furniture", "pos": Vector3(-1.35, -1.85, -1.15), "scale": 0.65},
		{"file": "shelf_B_large_decorated.gltf", "pack": "furniture", "pos": Vector3(2.05, -1.85, -0.55), "scale": 0.6},
		{"file": "door.glb", "pack": "kenney", "pos": Vector3(-2.45, -1.55, -0.15), "scale": 0.36},
		{"file": "tv.glb", "pack": "modern", "pos": Vector3(2.35, -1.35, 1.25), "scale": 0.45},
		{"file": "side_table.glb", "pack": "modern", "pos": Vector3(1.75, -1.85, 1.45), "scale": 0.55},
		{"file": "clock.glb", "pack": "modern", "pos": Vector3(-0.35, 0.55, -2.55), "scale": 0.4},
		{"file": "vase_1.glb", "pack": "modern", "pos": Vector3(1.85, -1.55, 1.55), "scale": 0.35},
	],
	"room.clinic": [
		{"file": "containers_C.gltf", "pack": "kaykit", "pos": Vector3(-2.2, -1.55, 1.25), "scale": 1.3},
		{"file": "box-wide.glb", "pack": "kenney", "pos": Vector3(1.55, -1.55, 1.35), "scale": 0.38},
		{"file": "cone.glb", "pack": "kenney", "pos": Vector3(0.55, -1.55, 1.55), "scale": 0.42},
		{"file": "bed_single_A.gltf", "pack": "furniture", "pos": Vector3(0.2, -1.85, -0.65), "scale": 0.65},
		{"file": "cabinet_medium_decorated.gltf", "pack": "furniture", "pos": Vector3(2.05, -1.85, -0.85), "scale": 0.6},
		{"file": "door.glb", "pack": "kenney", "pos": Vector3(-2.35, -1.55, -1.25), "scale": 0.36},
	],
	"room.security": [
		{"file": "containers_D.gltf", "pack": "kaykit", "pos": Vector3(-1.85, -1.55, 1.35), "scale": 1.35},
		{"file": "cone.glb", "pack": "kenney", "pos": Vector3(1.65, -1.55, 1.55), "scale": 0.45},
		{"file": "button-floor-square.glb", "pack": "kenney", "pos": Vector3(0.0, -1.82, 0.15), "scale": 0.55},
		{"file": "lever-double.glb", "pack": "kenney", "pos": Vector3(2.05, -1.15, 0.85), "scale": 0.36},
		{"file": "Prop_Computer.gltf", "pack": "quaternius", "pos": Vector3(-0.65, -1.55, 0.55), "scale": 0.5},
		{"file": "button-floor-round-small.glb", "pack": "kenney", "pos": Vector3(1.05, -1.82, -0.55), "scale": 0.5},
		{"file": "lever-single.glb", "pack": "kenney", "pos": Vector3(-2.15, -1.15, 0.65), "scale": 0.34},
		{"file": "Prop_AccessPoint.gltf", "pack": "quaternius", "pos": Vector3(0.85, -1.55, 1.35), "scale": 0.42},
		{"file": "door-wide-closed.glb", "pack": "kenney", "pos": Vector3(2.35, -1.55, -1.25), "scale": 0.34},
	],
	"room.dormitory": [
		{"file": "cabinet_medium.gltf", "pack": "furniture", "pos": Vector3(2.35, -1.85, 1.15), "scale": 0.65},
		{"file": "chair_A.gltf", "pack": "furniture", "pos": Vector3(2.55, -1.85, -0.35), "scale": 0.65},
		{"file": "box-small.glb", "pack": "kenney", "pos": Vector3(-2.55, -1.55, 1.35), "scale": 0.38},
		{"file": "shelf_B_large_decorated.gltf", "pack": "furniture", "pos": Vector3(-2.45, -1.85, -1.25), "scale": 0.55},
		{"file": "lights.gltf", "pack": "kaykit", "pos": Vector3(0.15, 0.85, 0.55), "scale": 1.1},
		{"file": "door.glb", "pack": "kenney", "pos": Vector3(0.05, -1.55, -1.55), "scale": 0.36},
		{"file": "side_table.glb", "pack": "modern", "pos": Vector3(0.55, -1.85, 1.45), "scale": 0.55},
		{"file": "ground_lamp.glb", "pack": "modern", "pos": Vector3(-2.85, -1.85, 0.65), "scale": 0.42},
		{"file": "clock.glb", "pack": "modern", "pos": Vector3(-3.0, 0.45, 1.15), "scale": 0.4},
		{"file": "book.glb", "pack": "modern", "pos": Vector3(0.7, -1.45, 1.5), "scale": 0.35},
		{"file": "vase_0.glb", "pack": "modern", "pos": Vector3(0.35, -1.55, 1.55), "scale": 0.32},
	],
	"room.water-treatment": [
		{"file": "pipe-large-valve.glb", "pack": "kenney", "pos": Vector3(0.15, -0.55, 0.85), "scale": 0.3},
		{"file": "hopper-round.glb", "pack": "kenney", "pos": Vector3(2.15, -1.55, 1.15), "scale": 0.38},
		{"file": "machine-window.glb", "pack": "kenney", "pos": Vector3(-2.25, -1.55, 1.05), "scale": 0.32},
		{"file": "cog-d.glb", "pack": "kenney", "pos": Vector3(1.35, -0.85, -1.15), "scale": 0.4},
		{"file": "cone.glb", "pack": "kenney", "pos": Vector3(-1.15, -1.55, 1.45), "scale": 0.4},
		{"file": "Prop_Barrel_Large.gltf", "pack": "quaternius", "pos": Vector3(2.35, -1.55, -0.85), "scale": 0.48},
		{"file": "pipe-large-junction.glb", "pack": "kenney", "pos": Vector3(-0.85, 0.15, -1.05), "scale": 0.24},
		{"file": "pipe-glass-large-valve.glb", "pack": "kenney", "pos": Vector3(-1.85, -0.35, 0.55), "scale": 0.26},
		{"file": "pipe-glass-large-bend.glb", "pack": "kenney", "pos": Vector3(1.55, 0.15, 0.25), "scale": 0.24},
		{"file": "hopper-high-round.glb", "pack": "kenney", "pos": Vector3(0.85, -1.55, 1.35), "scale": 0.32},
		{"file": "pipe-glass-large-cross.glb", "pack": "kenney", "pos": Vector3(0.45, 0.35, -0.55), "scale": 0.22},
		{"file": "pipe-glass-large-side.glb", "pack": "kenney", "pos": Vector3(-2.05, 0.15, -0.65), "scale": 0.24},
		{"file": "pipe-glass-large-junction.glb", "pack": "kenney", "pos": Vector3(1.95, 0.25, -0.15), "scale": 0.22},
	],
	"room.hydroponics": [
		{"file": "shelf_B_large.gltf", "pack": "furniture", "pos": Vector3(2.25, -1.85, 1.05), "scale": 0.6},
		{"file": "cargo_B_packed.gltf", "pack": "kaykit", "pos": Vector3(-2.25, -1.55, 1.25), "scale": 1.25},
		{"file": "box-wide.glb", "pack": "kenney", "pos": Vector3(1.85, -1.55, -1.25), "scale": 0.4},
		{"file": "Prop_Crate4.gltf", "pack": "quaternius", "pos": Vector3(-1.85, -1.55, -1.15), "scale": 0.48},
		{"file": "lights.gltf", "pack": "kaykit", "pos": Vector3(0.0, 0.95, 0.35), "scale": 1.15},
		{"file": "Prop_Light_Floor.gltf", "pack": "quaternius", "pos": Vector3(0.55, -1.82, 1.35), "scale": 0.5},
		{"file": "pipe-glass-large.glb", "pack": "kenney", "pos": Vector3(-0.55, 0.25, -0.85), "scale": 0.24},
		{"file": "pipe-glass-large-curve.glb", "pack": "kenney", "pos": Vector3(1.15, 0.35, 0.95), "scale": 0.22},
		{"file": "floor.glb", "pack": "kenney", "pos": Vector3(0.15, -1.85, -0.25), "scale": 0.4},
		{"file": "cyling_lamp.glb", "pack": "modern", "pos": Vector3(-1.15, 1.15, 0.55), "scale": 0.4},
		{"file": "ground_lamp.glb", "pack": "modern", "pos": Vector3(2.45, -1.85, -0.35), "scale": 0.4},
		{"file": "side_table.glb", "pack": "modern", "pos": Vector3(-0.85, -1.85, 1.45), "scale": 0.5},
		{"file": "vase_0.glb", "pack": "modern", "pos": Vector3(-0.75, -1.55, 1.55), "scale": 0.32},
		{"file": "vase_1.glb", "pack": "modern", "pos": Vector3(0.95, -1.55, -1.45), "scale": 0.3},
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
	"room.dormitory": {
		"LockerRow": MAT_FACTORY_STEEL,
		"Footlocker": MAT_KAYKIT_CRATE,
		"PersonalCrate": MAT_INDUSTRIAL,
		"KitCrate": MAT_KAYKIT_CRATE,
	},
	"room.water-treatment": {
		"FilterUnit": MAT_FACTORY_STEEL,
		"FloorCrate": MAT_KAYKIT_CRATE,
		"GaugePanel": MAT_INDUSTRIAL,
	},
	"room.hydroponics": {
		"RackFrame0": MAT_FACTORY_STEEL,
		"RackFrame1": MAT_INDUSTRIAL,
		"RackFrame2": MAT_KAYKIT_CRATE,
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
	"room.dormitory": [
		{"kind": "box", "name": "LootStandinLocker", "pos": Vector3(2.4, -1.35, 1.2), "size": Vector3(0.7, 1.1, 0.55), "mat": MAT_FACTORY_STEEL},
	],
	"room.water-treatment": [
		{"kind": "cylinder", "name": "LootStandinValve", "pos": Vector3(0.15, -0.55, 0.85), "radius": 0.35, "height": 0.55, "mat": MAT_FACTORY_STEEL},
		{"kind": "box", "name": "LootStandinFilterCrate", "pos": Vector3(2.15, -1.4, 1.15), "size": Vector3(0.85, 0.75, 0.85), "mat": MAT_KAYKIT_CRATE},
	],
	"room.hydroponics": [
		{"kind": "box", "name": "LootStandinGrowCrate", "pos": Vector3(-2.15, -1.4, 1.2), "size": Vector3(0.9, 0.7, 0.9), "mat": MAT_KAYKIT_CRATE},
	],
}

## Wall-mounted extinguisher stand-ins for rooms that host fire-prone devices.
const EXTINGUISHER_PLACEMENTS := {
	"room.generator": Vector3(-2.35, -0.85, 1.55),
	"room.water-treatment": Vector3(2.25, -0.85, 1.45),
	"room.ventilation": Vector3(-2.15, -0.75, 1.35),
	"room.workshop": Vector3(2.25, -0.95, 1.45),
	"room.canteen": Vector3(-2.35, -0.95, 1.55),
	"room.clinic": Vector3(2.15, -0.85, 1.45),
	"room.security": Vector3(-2.05, -0.85, 1.55),
}

## CC0 extinguisher mesh (ArishDev via GAS); fall back to stand-in CSG if missing.
const EXTINGUISHER_MESH_CANDIDATES := [
	"res://assets/props/3d/arishdev/fire-extinguisher.glb",
	"res://assets/props/3d/kenney-factory/fire-extinguisher.glb",
	"res://assets/props/3d/kaykit/fire_extinguisher.gltf",
	"res://assets/props/3d/quaternius-scifi/Prop_Fire_Extinguisher.gltf",
]


const INCREMENTAL_PREFETCH_WINDOW := 2
const INCREMENTAL_FRAME_BUDGET_USEC := 4000
const INCREMENTAL_HIDDEN_MAX_PER_FRAME := 4
const INCREMENTAL_CSG_ROOMS_PER_FRAME := 2
const AMBIENT_SPARK_CANDIDATES := [
	"res://assets/effects/spark_05.png",
	"res://assets/effects/spark_01.png",
	"res://assets/effects/cs5475/hit-spark-24.png",
]
const AMBIENT_SMOKE_CANDIDATES := [
	"res://assets/effects/smokeGrey0.png",
	"res://assets/effects/smoke_07.png",
	"res://assets/effects/blackSmoke00.png",
]


static func _first_existing_path(candidates: Array) -> String:
	for candidate in candidates:
		var path := str(candidate)
		if ResourceLoader.exists(path):
			return path
	return ""


static func _request_threaded_if_needed(path: String, type_hint: String = "") -> int:
	if path.is_empty():
		return ERR_INVALID_PARAMETER
	var status := ResourceLoader.load_threaded_get_status(path)
	if status == ResourceLoader.THREAD_LOAD_IN_PROGRESS or status == ResourceLoader.THREAD_LOAD_LOADED:
		return OK
	if not ResourceLoader.exists(path, type_hint):
		return ERR_FILE_NOT_FOUND
	return ResourceLoader.load_threaded_request(path, type_hint)


static func _get_threaded_or_load(path: String, type_hint: String = "") -> Resource:
	if path.is_empty():
		return null
	if ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_LOADED:
		return ResourceLoader.load_threaded_get(path)
	if ResourceLoader.exists(path, type_hint):
		return load(path)
	return null


static func apply(root: Node) -> void:
	if root == null:
		return
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	if rooms == null:
		return
	_apply_csg_albedos(rooms)
	## Per-room: imported meshes when available, plus stand-ins so phone APKs
	## still read industrial dressing if a glTF/GLB import is empty or tiny.
	for room_id in MESH_PLACEMENTS.keys():
		_apply_mesh_pack(rooms, room_id)
		_apply_standins_for_room(rooms, room_id)
	_apply_extinguishers(rooms)


const SUPPORT_UPGRADE_ART := {
	"room.storage": "storage-upgrade-overlay.png",
	"room.workshop": "workshop-upgrade-overlay.png",
	"room.canteen": "canteen-upgrade-overlay.png",
	"room.clinic": "clinic-upgrade-overlay.png",
	"room.security": "security-upgrade-overlay.png",
	"room.classroom": "classroom-upgrade-overlay.png",
	"room.dormitory": "dormitory-upgrade-overlay.png",
	"room.generator": "generator-upgrade-overlay.png",
	"room.ventilation": "ventilation-upgrade-overlay.png",
	"room.water-treatment": "water-stage-overlay.png",
	"room.hydroponics": "hydroponics-upgrade-v2.png",
}
static var _support_art_cache: Dictionary = {}


static func support_upgrade_path(room_id: String, stage: int = 1) -> String:
	if not SUPPORT_UPGRADE_ART.has(room_id):
		return ""
	if stage > 1:
		var candidate := "res://assets/bunker/rooms/%s-stage%d.png" % [room_id.trim_prefix("room."), stage]
		if ResourceLoader.exists(candidate, "Texture2D") or FileAccess.file_exists(candidate):
			return candidate
	return "res://assets/bunker/rooms/" + SUPPORT_UPGRADE_ART[room_id]


static func support_upgrade_texture(room_id: String, stage: int = 1) -> Texture2D:
	var path := support_upgrade_path(room_id, stage)
	if path.is_empty():
		return null
	if not _support_art_cache.has(path):
		var texture: Texture2D = load(path) as Texture2D if ResourceLoader.exists(path) else null
		if texture == null and FileAccess.file_exists(path):
			var source := Image.load_from_file(ProjectSettings.globalize_path(path))
			if source and not source.is_empty():
				texture = ImageTexture.create_from_image(source)
		_support_art_cache[path] = texture
	return _support_art_cache[path]


static func preload_support_upgrade_art(root: Node) -> void:
	var paths: Array[String] = []
	var seen := {}
	for room_id in SUPPORT_UPGRADE_ART:
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		var level := 0
		if room_id == "room.dormitory":
			level = int(Last100RunState.dormitory_state().level)
		elif room_id in Last100RunState.SUPPLY_ROOMS:
			level = Last100RunState.supply_room_level(room_id)
		elif Last100RunState.has_built_room(room_id):
			level = Last100RunState.support_room_level(room_id)
		if level <= 0:
			continue
		for stage in range(1, level + 1):
			var path := support_upgrade_path(room_id, stage)
			if path.is_empty() or _support_art_cache.has(path) or seen.has(path) or not ResourceLoader.exists(path, "Texture2D"):
				continue
			seen[path] = true
			var requested := _request_threaded_if_needed(path, "Texture2D")
			if requested == OK or requested == ERR_BUSY:
				paths.append(path)
	for path in paths:
		while is_instance_valid(root) and root.is_inside_tree() and ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			await root.get_tree().process_frame
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		if ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_LOADED:
			_support_art_cache[path] = ResourceLoader.load_threaded_get(path) as Texture2D


static func apply_room_backdrops(root: Node) -> void:
	if not is_instance_valid(root) or not root.is_inside_tree():
		return
	if root.has_meta("backdrops_loading_complete"):
		return
	if root.has_meta("_backdrops_loading_active"):
		while is_instance_valid(root) and root.is_inside_tree() and root.has_meta("_backdrops_loading_active") and not root.has_meta("backdrops_loading_complete"):
			await root.get_tree().process_frame
		return
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	root.set_meta("_backdrops_loading_active", true)
	var entries: Array[Dictionary] = []
	for room_id in SUPPORT_UPGRADE_ART:
		var room := rooms.get_node_or_null(room_id) as Node3D
		if room == null:
			continue
		var path := "res://assets/bunker/rooms/backdrops/%s.png" % room_id.trim_prefix("room.")
		if not ResourceLoader.exists(path, "Texture2D"):
			continue
		var built: bool = room_id in ["room.dormitory", "room.generator", "room.ventilation", "room.water-treatment"] or Last100RunState.has_built_room(room_id)
		entries.append({"room": room, "path": path, "built": built})
	# Keep at most 2 backdrops decoding in parallel to avoid ResourceLoader mutex contention.
	var prefetch_idx := 0
	while prefetch_idx < mini(2, entries.size()):
		_request_threaded_if_needed(entries[prefetch_idx].path, "Texture2D")
		prefetch_idx += 1
	var frame_start := Time.get_ticks_usec()
	var hidden_this_frame := 0
	for i in range(entries.size()):
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		while prefetch_idx < mini(i + 2, entries.size()):
			_request_threaded_if_needed(entries[prefetch_idx].path, "Texture2D")
			prefetch_idx += 1
		var entry: Dictionary = entries[i]
		var path: String = entry.path
		var req := _request_threaded_if_needed(path, "Texture2D")
		if req != OK and req != ERR_BUSY:
			continue
		while is_instance_valid(root) and root.is_inside_tree() and ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			await root.get_tree().process_frame
			frame_start = Time.get_ticks_usec()
			hidden_this_frame = 0
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		if ResourceLoader.load_threaded_get_status(path) != ResourceLoader.THREAD_LOAD_LOADED:
			continue
		var texture := ResourceLoader.load_threaded_get(path) as Texture2D
		if texture == null:
			continue
		var room: Node3D = entry.room
		if not is_instance_valid(room):
			continue
		var sprite := room.get_node_or_null("RoomBackdrop") as Sprite3D
		if sprite == null:
			sprite = Sprite3D.new()
			sprite.name = "RoomBackdrop"
			room.add_child(sprite)
		var built: bool = entry.built
		sprite.texture = texture
		# Write backdrop depth so later transparent upgrades sort in front of it.
		sprite.alpha_cut = SpriteBase3D.ALPHA_CUT_DISCARD
		sprite.position = Vector3(0, -0.2, 2.9)
		sprite.pixel_size = 6.7 / float(texture.get_width())
		sprite.shaded = false
		sprite.visible = built
		if not built:
			sprite.set_meta(Last100BunkerBayState.META_AUTHORED_VISIBLE, true)
			hidden_this_frame += 1
			if hidden_this_frame >= 2 or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
				await root.get_tree().process_frame
				frame_start = Time.get_ticks_usec()
				hidden_this_frame = 0
		else:
			await root.get_tree().process_frame
			frame_start = Time.get_ticks_usec()
			hidden_this_frame = 0
	if is_instance_valid(root):
		root.remove_meta("_backdrops_loading_active")
		root.set_meta("backdrops_loading_complete", true)


static func apply_support_upgrades(root: Node) -> void:
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	for room_id in SUPPORT_UPGRADE_ART:
		var room := rooms.get_node_or_null(room_id) as Node3D
		if room == null:
			continue
		var holder := room.get_node_or_null("SupportUpgradeVisuals") as Node3D
		if holder == null:
			holder = Node3D.new()
			holder.name = "SupportUpgradeVisuals"
			room.add_child(holder)
		for child in holder.get_children():
			holder.remove_child(child)
			child.queue_free()
		var level := 0
		if room_id == "room.dormitory":
			level = int(Last100RunState.dormitory_state().level)
		elif room_id in Last100RunState.SUPPLY_ROOMS:
			if room_id != "room.hydroponics" or Last100RunState.has_built_room(room_id):
				level = Last100RunState.supply_room_level(room_id)
		elif Last100RunState.has_built_room(room_id):
			level = Last100RunState.support_room_level(room_id)
		if room_id == "room.water-treatment":
			var foreground := room.get_node_or_null("Props/ForegroundFilter") as Sprite3D
			if foreground:
				foreground.visible = level > 0
		if level == 0:
			continue
		for index in level:
			var texture := support_upgrade_texture(room_id, index + 1)
			if texture == null:
				continue
			var sprite := Sprite3D.new()
			sprite.name = "Level%d" % (index + 1)
			sprite.texture = texture
			sprite.pixel_size = 1.65 / float(texture.get_width())
			sprite.position = Vector3((float(index) - float(level - 1) / 2.0) * 1.7, -0.75, 3.0)
			sprite.shaded = false
			holder.add_child(sprite)


static func apply_incremental(root: Node) -> void:
	if not is_instance_valid(root) or not root.is_inside_tree():
		return
	if root.has_meta("props_loading_complete"):
		return
	if root.has_meta("_props_loading_active"):
		while is_instance_valid(root) and root.is_inside_tree() and root.has_meta("_props_loading_active") and not root.has_meta("props_loading_complete"):
			await root.get_tree().process_frame
		return
	var rooms := root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		return
	root.set_meta("_props_loading_active", true)

	# Local caches avoid static resource leaks at exit while deduplicating repeated meshes/materials.
	var resource_cache: Dictionary = {}
	var material_cache: Dictionary = {}

	# Load the 3 CSG materials cleanly on worker thread before kicking off prop meshes
	# (keeping concurrent threaded requests small avoids ResourceLoader lock contention).
	var mat_paths: Array[String] = [MAT_INDUSTRIAL, MAT_FACTORY_STEEL, MAT_KAYKIT_CRATE]
	for mat_path in mat_paths:
		_request_threaded_if_needed(mat_path)
	var extinguisher_path := _first_existing_path(EXTINGUISHER_MESH_CANDIDATES)

	# Order visible/built rooms ahead of hidden unbuilt rooms while preserving deterministic order.
	var ordered_rooms: Array[String] = []
	var hidden_rooms: Array[String] = []
	for room_id in MESH_PLACEMENTS:
		var room_node := rooms.get_node_or_null(room_id) as Node3D
		if room_node == null:
			continue
		var props_node := room_node.get_node_or_null("Props") as Node3D
		if props_node != null and props_node.is_visible_in_tree():
			ordered_rooms.append(room_id)
		else:
			hidden_rooms.append(room_id)
	ordered_rooms.append_array(hidden_rooms)

	# Build unique mesh prefetch list in placement order.
	var unique_mesh_paths: Array[String] = []
	var seen_prefetch := {}
	for room_id in ordered_rooms:
		for spec in MESH_PLACEMENTS[room_id]:
			var path := _mesh_path(spec)
			if not path.is_empty() and not seen_prefetch.has(path):
				seen_prefetch[path] = true
				unique_mesh_paths.append(path)
	var prefetch_cursor := 0

	# Collect threaded CSG materials without blocking the main thread.
	for mat_path in mat_paths:
		if not ResourceLoader.exists(mat_path):
			continue
		while is_instance_valid(root) and root.is_inside_tree() and ResourceLoader.load_threaded_get_status(mat_path) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
			await root.get_tree().process_frame
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		if ResourceLoader.load_threaded_get_status(mat_path) == ResourceLoader.THREAD_LOAD_LOADED:
			var mat := ResourceLoader.load_threaded_get(mat_path) as Material
			if mat != null:
				material_cache[mat_path] = mat

	# Apply CSG albedos incrementally (1-2 rooms per frame) so CSG rebuilds never stack on Frame 1.
	var csg_rooms_done := 0
	var frame_start := Time.get_ticks_usec()
	for room_id in CSG_ALBEDO_TARGETS.keys():
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		if _apply_csg_albedos_for_room(rooms, room_id, material_cache):
			csg_rooms_done += 1
			if csg_rooms_done >= INCREMENTAL_CSG_ROOMS_PER_FRAME or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
				await root.get_tree().process_frame
				csg_rooms_done = 0
				frame_start = Time.get_ticks_usec()
	if csg_rooms_done > 0:
		await root.get_tree().process_frame
	if not is_instance_valid(root) or not root.is_inside_tree():
		return

	# Now prime the small sliding mesh prefetch window (max 2 ahead).
	while prefetch_cursor < mini(INCREMENTAL_PREFETCH_WINDOW, unique_mesh_paths.size()):
		_request_threaded_if_needed(unique_mesh_paths[prefetch_cursor])
		prefetch_cursor += 1

	# Place room meshes & stand-ins using a strict frame time budget and single in-flight
	# threaded load to prevent Godot ResourceLoader mutex stalls on the main thread.
	var seen_visible_paths := {}
	var path_index_map := {}
	for idx in range(unique_mesh_paths.size()):
		path_index_map[unique_mesh_paths[idx]] = idx
	frame_start = Time.get_ticks_usec()
	var placed_this_frame := 0
	for room_id in ordered_rooms:
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		var room := rooms.get_node_or_null(room_id) as Node3D
		if room == null:
			continue
		var props := _ensure_props(room)
		var holder := _ensure_looted_holder(props)
		var room_visible := props.is_visible_in_tree()
		for spec in MESH_PLACEMENTS[room_id]:
			if not is_instance_valid(root) or not root.is_inside_tree():
				return
			var path := _mesh_path(spec)
			if path.is_empty():
				continue
			var target_prefetch := int(path_index_map.get(path, prefetch_cursor)) + INCREMENTAL_PREFETCH_WINDOW
			while prefetch_cursor < mini(target_prefetch, unique_mesh_paths.size()):
				_request_threaded_if_needed(unique_mesh_paths[prefetch_cursor])
				prefetch_cursor += 1
			var packed: Resource = resource_cache.get(path, null)
			if packed == null:
				var requested := _request_threaded_if_needed(path)
				if requested == OK or requested == ERR_BUSY:
					while is_instance_valid(root) and root.is_inside_tree() and ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
						await root.get_tree().process_frame
						frame_start = Time.get_ticks_usec()
						placed_this_frame = 0
					if not is_instance_valid(root) or not root.is_inside_tree():
						return
					if ResourceLoader.load_threaded_get_status(path) == ResourceLoader.THREAD_LOAD_LOADED:
						packed = ResourceLoader.load_threaded_get(path)
						if packed != null:
							resource_cache[path] = packed
			if packed != null:
				var first_visible := room_visible and not seen_visible_paths.has(path)
				if first_visible and placed_this_frame > 0:
					await root.get_tree().process_frame
					if not is_instance_valid(root) or not root.is_inside_tree():
						return
					frame_start = Time.get_ticks_usec()
					placed_this_frame = 0
				_try_instance(holder, spec, packed)
				placed_this_frame += 1
				if first_visible:
					seen_visible_paths[path] = true
					await root.get_tree().process_frame
					frame_start = Time.get_ticks_usec()
					placed_this_frame = 0
				elif room_visible:
					if placed_this_frame >= 2 or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
						await root.get_tree().process_frame
						frame_start = Time.get_ticks_usec()
						placed_this_frame = 0
				else:
					if placed_this_frame >= INCREMENTAL_HIDDEN_MAX_PER_FRAME or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
						await root.get_tree().process_frame
						frame_start = Time.get_ticks_usec()
						placed_this_frame = 0
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		_apply_standins_for_room(rooms, room_id, material_cache)
		placed_this_frame += 1
		if room_visible or placed_this_frame >= INCREMENTAL_HIDDEN_MAX_PER_FRAME or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
			await root.get_tree().process_frame
			frame_start = Time.get_ticks_usec()
			placed_this_frame = 0

	if not is_instance_valid(root) or not root.is_inside_tree():
		return
	await _apply_extinguishers_incremental(root, rooms, extinguisher_path)
	if not is_instance_valid(root) or not root.is_inside_tree():
		return
	_request_threaded_if_needed(_first_existing_path(AMBIENT_SPARK_CANDIDATES), "Texture2D")
	_request_threaded_if_needed(_first_existing_path(AMBIENT_SMOKE_CANDIDATES), "Texture2D")
	root.remove_meta("_props_loading_active")
	root.set_meta("props_loading_complete", true)


static func _apply_csg_albedos_for_room(rooms: Node, room_id: String, material_cache: Dictionary = {}) -> bool:
	if not CSG_ALBEDO_TARGETS.has(room_id):
		return false
	var room: Node = rooms.get_node_or_null(room_id)
	if room == null:
		return false
	var props: Node = room.get_node_or_null("Props")
	if props == null:
		return false
	var map: Dictionary = CSG_ALBEDO_TARGETS[room_id]
	var touched := false
	for node_name in map.keys():
		var target: Node = props.get_node_or_null(node_name)
		if target == null:
			continue
		var mat_path: String = str(map[node_name])
		var mat: Material = material_cache.get(mat_path, null) as Material
		if mat == null:
			if not ResourceLoader.exists(mat_path):
				continue
			mat = load(mat_path) as Material
			if mat != null:
				material_cache[mat_path] = mat
		if mat == null:
			continue
		if target is CSGShape3D:
			(target as CSGShape3D).material = mat
			touched = true
		elif target is MeshInstance3D:
			(target as MeshInstance3D).material_override = mat
			touched = true
	return touched


static func _apply_csg_albedos(rooms: Node) -> void:
	var material_cache: Dictionary = {}
	for room_id in CSG_ALBEDO_TARGETS.keys():
		_apply_csg_albedos_for_room(rooms, room_id, material_cache)


static func _ensure_props(room: Node3D) -> Node3D:
	var props: Node3D = room.get_node_or_null("Props") as Node3D
	if props == null:
		props = Node3D.new()
		props.name = "Props"
		## Bay state re-sync after apply hides this for unbuilt expandables.
		room.add_child(props)
	return props


static func _ensure_looted_holder(props: Node3D) -> Node3D:
	var holder := props.get_node_or_null("LootedMeshes") as Node3D
	if holder == null:
		holder = Node3D.new()
		holder.name = "LootedMeshes"
		props.add_child(holder)
	return holder


static func _apply_mesh_pack(rooms: Node, room_id: String) -> bool:
	var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
	if room == null:
		return false
	var props: Node3D = _ensure_props(room)
	var holder := _ensure_looted_holder(props)
	var placed := false
	for spec in MESH_PLACEMENTS[room_id]:
		if _try_instance(holder, spec):
			placed = true
	return placed


static func _mesh_path(spec: Dictionary) -> String:
	var file: String = str(spec.get("file", ""))
	if file.is_empty():
		return ""
	var pack: String = str(spec.get("pack", "kenney"))
	var base: String = KENNEY_FACTORY
	match pack:
		"kaykit":
			base = KAYKIT
		"quaternius":
			base = QUATERNIUS
		"furniture":
			base = KAYKIT_FURNITURE
		"modern":
			base = MODERN_INTERIOR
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
			return ""
	return path


static func _try_instance(parent: Node3D, spec: Dictionary, preloaded: Resource = null) -> bool:
	var file: String = str(spec.get("file", ""))
	if file.is_empty():
		return false
	var node_name := "Loot_%s" % file.get_basename()
	if parent.get_node_or_null(node_name) != null:
		return true
	var path := _mesh_path(spec)
	if path.is_empty():
		return false
	var packed: Resource = preloaded if preloaded != null else load(path)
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
	node.name = node_name
	node.position = spec.get("pos", Vector3.ZERO)
	var sc: float = float(spec.get("scale", 0.3))
	node.scale = Vector3(sc, sc, sc)
	parent.add_child(node)
	return true


static func _apply_standins_for_room(rooms: Node, room_id: String, material_cache: Dictionary = {}) -> void:
	if not STANDIN_PLACEMENTS.has(room_id):
		return
	var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
	if room == null:
		return
	var props: Node3D = _ensure_props(room)
	var holder := _ensure_looted_holder(props)
	for spec in STANDIN_PLACEMENTS[room_id]:
		_add_standin(holder, spec, material_cache)


static func _add_standin(parent: Node3D, spec: Dictionary, material_cache: Dictionary = {}) -> void:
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
	var mat: Material = material_cache.get(mat_path, null) as Material
	if mat == null and ResourceLoader.exists(mat_path):
		mat = load(mat_path) as Material
		if mat != null:
			material_cache[mat_path] = mat
	if mat != null:
		mi.material_override = mat
	parent.add_child(mi)


static func _apply_extinguishers_incremental(root: Node, rooms: Node, extinguisher_path: String) -> void:
	var ext_resource: Resource = null
	if not extinguisher_path.is_empty():
		var requested := _request_threaded_if_needed(extinguisher_path)
		if requested == OK or requested == ERR_BUSY:
			while is_instance_valid(root) and root.is_inside_tree() and ResourceLoader.load_threaded_get_status(extinguisher_path) == ResourceLoader.THREAD_LOAD_IN_PROGRESS:
				await root.get_tree().process_frame
			if not is_instance_valid(root) or not root.is_inside_tree():
				return
			if ResourceLoader.load_threaded_get_status(extinguisher_path) == ResourceLoader.THREAD_LOAD_LOADED:
				ext_resource = ResourceLoader.load_threaded_get(extinguisher_path)
	var frame_start := Time.get_ticks_usec()
	var placed := 0
	var placed_visible_ext := false
	for room_id in EXTINGUISHER_PLACEMENTS.keys():
		if not is_instance_valid(root) or not root.is_inside_tree():
			return
		var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
		if room == null or not room.visible:
			continue
		var props: Node3D = _ensure_props(room)
		if props.get_node_or_null("FireExtinguisher") != null:
			continue
		var room_visible := props.is_visible_in_tree()
		if room_visible and not placed_visible_ext and placed > 0:
			await root.get_tree().process_frame
			if not is_instance_valid(root) or not root.is_inside_tree():
				return
			frame_start = Time.get_ticks_usec()
			placed = 0
		var pos: Vector3 = EXTINGUISHER_PLACEMENTS[room_id]
		if not _instance_extinguisher_resource(props, pos, ext_resource):
			_add_extinguisher_standin(props, pos)
		placed += 1
		if room_visible and not placed_visible_ext:
			placed_visible_ext = true
			await root.get_tree().process_frame
			frame_start = Time.get_ticks_usec()
			placed = 0
		elif placed >= 2 or (Time.get_ticks_usec() - frame_start) >= INCREMENTAL_FRAME_BUDGET_USEC:
			await root.get_tree().process_frame
			frame_start = Time.get_ticks_usec()
			placed = 0


static func _instance_extinguisher_resource(parent: Node3D, pos: Vector3, packed: Resource) -> bool:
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
	node.name = "FireExtinguisher"
	node.position = pos
	node.scale = Vector3(0.45, 0.45, 0.45)
	parent.add_child(node)
	return true


static func _apply_extinguishers(rooms: Node) -> void:
	## Red cylinder stand-ins (or imported mesh) so device bays read as fire-ready.
	var ext_path := _first_existing_path(EXTINGUISHER_MESH_CANDIDATES)
	var ext_resource: Resource = _get_threaded_or_load(ext_path) if not ext_path.is_empty() else null
	for room_id in EXTINGUISHER_PLACEMENTS.keys():
		var room: Node3D = rooms.get_node_or_null(room_id) as Node3D
		if room == null:
			continue
		## Skip hidden unbuilt expandable bays.
		if not room.visible:
			continue
		var props: Node3D = room.get_node_or_null("Props") as Node3D
		if props == null:
			props = Node3D.new()
			props.name = "Props"
			room.add_child(props)
		if props.get_node_or_null("FireExtinguisher") != null:
			continue
		var pos: Vector3 = EXTINGUISHER_PLACEMENTS[room_id]
		if _instance_extinguisher_resource(props, pos, ext_resource):
			continue
		_add_extinguisher_standin(props, pos)


static func _add_extinguisher_standin(parent: Node3D, pos: Vector3) -> void:
	var host := Node3D.new()
	host.name = "FireExtinguisher"
	host.position = pos
	parent.add_child(host)
	var body := MeshInstance3D.new()
	body.name = "Body"
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.12
	cyl.bottom_radius = 0.14
	cyl.height = 0.55
	cyl.radial_segments = 10
	body.mesh = cyl
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.72, 0.16, 0.12)
	mat.roughness = 0.55
	body.material_override = mat
	host.add_child(body)
	var nozzle := MeshInstance3D.new()
	nozzle.name = "Nozzle"
	var hose := BoxMesh.new()
	hose.size = Vector3(0.08, 0.08, 0.22)
	nozzle.mesh = hose
	nozzle.position = Vector3(0.14, 0.18, 0.0)
	var hose_mat := StandardMaterial3D.new()
	hose_mat.albedo_color = Color(0.12, 0.12, 0.12)
	nozzle.material_override = hose_mat
	host.add_child(nozzle)
	var cap := MeshInstance3D.new()
	cap.name = "Cap"
	var cap_mesh := CylinderMesh.new()
	cap_mesh.top_radius = 0.06
	cap_mesh.bottom_radius = 0.1
	cap_mesh.height = 0.1
	cap_mesh.radial_segments = 8
	cap.mesh = cap_mesh
	cap.position = Vector3(0.0, 0.3, 0.0)
	var cap_mat := StandardMaterial3D.new()
	cap_mat.albedo_color = Color(0.2, 0.2, 0.22)
	cap.material_override = cap_mat
	host.add_child(cap)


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
	var spark_path := _first_existing_path(AMBIENT_SPARK_CANDIDATES)
	if not spark_path.is_empty():
		var mat := StandardMaterial3D.new()
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.albedo_texture = _get_threaded_or_load(spark_path, "Texture2D") as Texture2D
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		particles.material_override = mat
	host.add_child(particles)


## Soft duct haze for ventilation — presentation only, low count.
static func attach_ambient_vent_haze(root: Node) -> void:
	if root == null:
		return
	if root.get_node_or_null("AmbientVentHaze") != null:
		return
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	var anchor: Node3D = null
	if rooms:
		var vent: Node = rooms.get_node_or_null("room.ventilation")
		if vent:
			anchor = vent.get_node_or_null("Props/FanHub") as Node3D
			if anchor == null:
				anchor = vent as Node3D
	var host := Node3D.new()
	host.name = "AmbientVentHaze"
	root.add_child(host)
	if anchor and anchor.is_inside_tree():
		host.global_position = anchor.global_position + Vector3(0.0, 0.25, 0.1)
	elif anchor:
		host.position = anchor.position + Vector3(0.0, 0.25, 0.1)
	else:
		host.position = Vector3(-2.0, 2.5, 0.0)
	var particles := CPUParticles3D.new()
	particles.name = "Haze"
	particles.amount = 8
	particles.lifetime = 1.8
	particles.preprocess = 0.4
	particles.emitting = true
	particles.explosiveness = 0.0
	particles.randomness = 0.4
	particles.direction = Vector3(0, 0.2, 1)
	particles.spread = 28.0
	particles.gravity = Vector3(0, 0.05, 0)
	particles.initial_velocity_min = 0.05
	particles.initial_velocity_max = 0.18
	particles.scale_amount_min = 0.12
	particles.scale_amount_max = 0.28
	particles.color = Color(0.55, 0.58, 0.6, 0.35)
	var smoke_path := _first_existing_path(AMBIENT_SMOKE_CANDIDATES)
	if not smoke_path.is_empty():
		var mat := StandardMaterial3D.new()
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.albedo_texture = _get_threaded_or_load(smoke_path, "Texture2D") as Texture2D
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
		particles.material_override = mat
	host.add_child(particles)


## Raid / Skip scars on the cutaway (smoke, debris, security bay darkening).
## scar_level 0 = clean, 1 = light, 2 = medium, 3 = heavy breach.
static func attach_raid_scars(root: Node, scar_level: int = 0) -> void:
	if root == null:
		return
	var existing := root.get_node_or_null("RaidScarFx")
	if existing:
		existing.queue_free()
	var level: int = clampi(scar_level, 0, 3)
	if level <= 0:
		return
	var holder := Node3D.new()
	holder.name = "RaidScarFx"
	root.add_child(holder)
	## Surface / steel frame take the blast first.
	var surface := root.get_node_or_null("BunkerShell/SurfaceLandscape") as Node3D
	var steel := root.get_node_or_null("BunkerShell/SteelFrame") as Node3D
	var anchor: Vector3 = Vector3(0.0, 4.2, 1.2)
	if surface:
		anchor = surface.global_position + Vector3(0.0, 0.6, 1.4)
	elif steel:
		anchor = steel.global_position + Vector3(0.0, 0.4, 1.2)
	var plume := Node3D.new()
	plume.name = "ScarPlume"
	holder.add_child(plume)
	plume.global_position = anchor
	_add_smoke_particles(plume)
	if level >= 2:
		_add_fire_particles(plume)
	## Charcoal debris chunks near the blast lip.
	var debris_count: int = 2 + level
	for i in range(debris_count):
		var chunk := MeshInstance3D.new()
		chunk.name = "ScarDebris_%s" % str(i)
		var box := BoxMesh.new()
		box.size = Vector3(0.35 + 0.08 * float(i % 3), 0.12 + 0.04 * float(i % 2), 0.22)
		chunk.mesh = box
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(0.18, 0.16, 0.14, 1.0)
		mat.roughness = 0.92
		chunk.material_override = mat
		holder.add_child(chunk)
		chunk.global_position = anchor + Vector3(
			-1.4 + float(i) * 0.55,
			-0.35 - 0.08 * float(i % 3),
			0.6 + 0.15 * float(i % 2)
		)
		chunk.rotation_degrees = Vector3(8.0 * float(i), 22.0 * float(i), -12.0)
	## Security bay smokes and dims when scarred.
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	if rooms:
		var security: Node3D = rooms.get_node_or_null("room.security") as Node3D
		if security and security.visible:
			var sec_fx := Node3D.new()
			sec_fx.name = "Scar_security"
			holder.add_child(sec_fx)
			sec_fx.global_position = security.global_position + Vector3(0.0, 0.4, 0.35)
			_add_smoke_particles(sec_fx)
			if level >= 3:
				_add_fire_particles(sec_fx)
			_darken_scarred_room(security, level)
		if level >= 2:
			var dorm: Node3D = rooms.get_node_or_null("room.dormitory") as Node3D
			if dorm and dorm.visible:
				var dorm_fx := Node3D.new()
				dorm_fx.name = "Scar_dormitory"
				holder.add_child(dorm_fx)
				dorm_fx.global_position = dorm.global_position + Vector3(0.6, 0.25, 0.2)
				_add_smoke_particles(dorm_fx)


static func _darken_scarred_room(room: Node3D, level: int) -> void:
	if room == null:
		return
	var shell := room.get_node_or_null("Shell")
	if shell == null:
		return
	var overlay := StandardMaterial3D.new()
	overlay.albedo_color = Color(0.08, 0.07, 0.06, clampf(0.28 + 0.12 * float(level), 0.28, 0.62))
	overlay.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	overlay.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for child in shell.get_children():
		if child is MeshInstance3D:
			(child as MeshInstance3D).material_overlay = overlay
		elif child is CSGShape3D:
			(child as CSGShape3D).material_overlay = overlay
	for node in room.get_children():
		if node is OmniLight3D:
			var light := node as OmniLight3D
			light.light_energy = maxf(0.12, light.light_energy * (0.72 - 0.1 * float(level)))
			light.light_color = light.light_color.lerp(Color(0.55, 0.42, 0.32, 1.0), 0.35)


## Fire / smoke juice on rooms reported burning by Last100RunState.
static func attach_room_fire(root: Node, burning_room_ids: Array = []) -> void:
	if root == null:
		return
	var existing := root.get_node_or_null("RoomFireFx")
	if existing:
		existing.queue_free()
	if burning_room_ids.is_empty():
		return
	var rooms: Node = root.get_node_or_null("BunkerShell/Rooms")
	if rooms == null:
		rooms = root.find_child("Rooms", true, false)
	if rooms == null:
		return
	var holder := Node3D.new()
	holder.name = "RoomFireFx"
	root.add_child(holder)
	for room_id in burning_room_ids:
		var room: Node3D = rooms.get_node_or_null(str(room_id)) as Node3D
		if room == null or not room.visible:
			continue
		var fx := Node3D.new()
		fx.name = "Fire_%s" % str(room_id).replace(".", "_")
		holder.add_child(fx)
		# Place FX at z = 4.15 so it renders in front of RoomBackdrop (z=2.9),
		# SupportUpgradeVisuals (z=3.0), and ForegroundFilter (z=4.0).
		if room.is_inside_tree():
			fx.global_position = room.global_position + Vector3(0.0, -0.65, 4.15)
		else:
			fx.position = room.position + Vector3(0.0, -0.65, 4.15)
		var fire_glow := OmniLight3D.new()
		fire_glow.name = "FireGlow"
		fire_glow.light_color = Color(1.0, 0.46, 0.14)
		fire_glow.light_energy = 2.6
		fire_glow.omni_range = 4.6
		fire_glow.position = Vector3(0.0, 0.8, -0.4)
		fx.add_child(fire_glow)
		var wash := MeshInstance3D.new()
		wash.name = "FireWash"
		var wash_mesh := QuadMesh.new()
		wash_mesh.size = Vector2(6.2, 3.3)
		wash.mesh = wash_mesh
		wash.position = Vector3(0.0, 0.5, -0.05)
		var wash_mat := StandardMaterial3D.new()
		wash_mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		wash_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		wash_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		wash_mat.albedo_color = Color(1.0, 0.34, 0.06, 0.24)
		wash.material_override = wash_mat
		fx.add_child(wash)
		_add_fire_particles(fx)
		_add_smoke_particles(fx)


static func _add_fire_particles(host: Node3D) -> void:
	var particles := CPUParticles3D.new()
	particles.name = "Flames"
	particles.amount = 24
	particles.lifetime = 0.75
	particles.preprocess = 0.35
	particles.emitting = true
	particles.explosiveness = 0.1
	particles.randomness = 0.45
	particles.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	particles.emission_box_extents = Vector3(1.55, 0.22, 0.08)
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 22.0
	particles.gravity = Vector3(0, 0.5, 0)
	particles.initial_velocity_min = 0.7
	particles.initial_velocity_max = 1.45
	particles.scale_amount_min = 0.8
	particles.scale_amount_max = 1.45
	particles.color = Color(1.0, 0.55, 0.16, 0.95)
	var quad := QuadMesh.new()
	quad.size = Vector2(1.1, 1.1)
	particles.mesh = quad
	var fire_path := "res://assets/effects/fire_01.png"
	if not ResourceLoader.exists(fire_path):
		fire_path = "res://assets/fx/particles/flame_01.png"
	if ResourceLoader.exists(fire_path):
		var mat := StandardMaterial3D.new()
		mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.albedo_texture = load(fire_path) as Texture2D
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_DISABLED
		particles.material_override = mat
	host.add_child(particles)


static func _add_smoke_particles(host: Node3D) -> void:
	var particles := CPUParticles3D.new()
	particles.name = "Smoke"
	particles.position = Vector3(0.0, 0.45, -0.02)
	particles.amount = 16
	particles.lifetime = 1.25
	particles.preprocess = 0.45
	particles.emitting = true
	particles.explosiveness = 0.05
	particles.randomness = 0.5
	particles.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	particles.emission_box_extents = Vector3(1.45, 0.2, 0.08)
	particles.direction = Vector3(0, 1, 0)
	particles.spread = 30.0
	particles.gravity = Vector3(0, 0.2, 0)
	particles.initial_velocity_min = 0.55
	particles.initial_velocity_max = 1.05
	particles.scale_amount_min = 0.7
	particles.scale_amount_max = 1.25
	particles.color = Color(0.28, 0.26, 0.24, 0.42)
	var quad := QuadMesh.new()
	quad.size = Vector2(1.15, 1.15)
	particles.mesh = quad
	var smoke_tex := "res://assets/effects/smokeGrey0.png"
	if not ResourceLoader.exists(smoke_tex):
		smoke_tex = "res://assets/effects/blackSmoke00.png"
	if ResourceLoader.exists(smoke_tex):
		var mat := StandardMaterial3D.new()
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.vertex_color_use_as_albedo = true
		mat.albedo_texture = load(smoke_tex) as Texture2D
		mat.billboard_mode = BaseMaterial3D.BILLBOARD_DISABLED
		particles.material_override = mat
	host.add_child(particles)
