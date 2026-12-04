extends SceneTree

const ROOM := "res://scenes/rooms/room_hydroponics.tscn"
const EPSILON := 0.002

func _initialize() -> void:
	call_deferred("_run")

func _run() -> void:
	var scene := load(ROOM) as PackedScene
	if scene == null:
		_fail("Hydroponics scene did not load.")
		return
	var room := scene.instantiate() as Node3D
	root.add_child(room)
	var planted_trays := 0
	for rack in range(4):
		var frame := room.get_node("Props/RackFrame%d" % rack) as CSGBox3D
		for shelf in range(3):
			var suffix := "%d_%d" % [rack, shelf]
			var tray := room.get_node("Props/Tray" + suffix) as CSGBox3D
			var greens := tray.get_node_or_null("Greens")
			if greens == null:
				continue
			planted_trays += 1
			var grow_bar := room.get_node("Props/GrowBar" + suffix) as CSGBox3D
			var meshes := greens.find_children("*", "MeshInstance3D", true, false)
			if meshes.size() != 3:
				_fail("Tray %s must have three plant meshes." % suffix)
				return
			for child in meshes:
				var plant := child as MeshInstance3D
				if plant.mesh == null or not plant.is_visible_in_tree():
					_fail("Tray %s has a missing or hidden plant mesh." % suffix)
					return
				var plant_box := plant.global_transform * plant.get_aabb()
				var tray_box := tray.global_transform * AABB(-tray.size * 0.5, tray.size)
				var light_box := grow_bar.global_transform * AABB(-grow_bar.size * 0.5, grow_bar.size)
				var frame_box := frame.global_transform * AABB(-frame.size * 0.5, frame.size)
				if not _fits_tray(plant_box, tray_box, light_box) or plant_box.intersects(frame_box):
					_fail("Tray %s has a plant outside the growing space or inside the rack." % suffix)
					return
	if planted_trays != 6:
		_fail("Expected six planted trays, got %d." % planted_trays)
		return
	print("PASS: Hydroponics has six planted trays and 18 plant meshes clear of rack backs and grow lights.")
	quit(0)

func _fits_tray(plant: AABB, tray: AABB, light: AABB) -> bool:
	return (
		plant.position.x >= tray.position.x - EPSILON
		and plant.end.x <= tray.end.x + EPSILON
		and plant.position.z >= tray.position.z - EPSILON
		and plant.end.z <= tray.end.z + EPSILON
		and absf(plant.position.y - tray.end.y) <= EPSILON
		and plant.end.y < light.position.y
	)

func _fail(message: String) -> void:
	push_error(message)
	quit(1)
