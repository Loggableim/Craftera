extends Node3D
## godot-presentation network overlay.
## Temporary ghost lines for power, water, and air. Default off.
## apply_network_overlay(graph) reads a plain Dictionary of edges
## (from, to, network, broken). It does not route cables and does not
## import the JavaScript kernel. This is not a playable game.

const ROOM_ANCHORS := {
	"room.generator": Vector3(-18, 2, 0),
	"generator": Vector3(-18, 2, 0),
	"room.water-treatment": Vector3(-10, 2, 0),
	"room.water_treatment": Vector3(-10, 2, 0),
	"room.ventilation": Vector3(-2, 2, 0),
	"room.storage": Vector3(6, 2, 0),
	"room.workshop": Vector3(14, 2, 0),
	"room.dormitory": Vector3(-18, 7.2, 0),
	"room.canteen": Vector3(-10, 7.2, 0),
	"room.hydroponics": Vector3(-2, 7.2, 0),
	"room.clinic": Vector3(6, 7.2, 0),
	"room.security": Vector3(14, 7.2, 0),
}

@onready var _power_lines: MeshInstance3D = $PLACEHOLDER_PowerGhost
@onready var _water_lines: MeshInstance3D = $PLACEHOLDER_WaterGhost
@onready var _air_lines: MeshInstance3D = $PLACEHOLDER_AirGhost


func _ready() -> void:
	set_network_visible("power", false)
	set_network_visible("water", false)
	set_network_visible("air", false)
	_connect_toggle("PowerToggle", "power")
	_connect_toggle("WaterToggle", "water")
	_connect_toggle("AirToggle", "air")


func apply_network_overlay(graph: Dictionary) -> void:
	var broken_ids := _broken_ids(graph)
	var edges: Array = graph.get("edges", []) if graph.get("edges") is Array else []
	_rebuild(_power_lines, "power", edges, broken_ids)
	_rebuild(_water_lines, "water", edges, broken_ids)
	_rebuild(_air_lines, "air", edges, broken_ids)


func set_network_visible(network: String, enabled: bool) -> void:
	var lines := _lines_for(network)
	if lines:
		lines.visible = enabled


func is_network_visible(network: String) -> bool:
	var lines := _lines_for(network)
	return lines.visible if lines else false


func _connect_toggle(node_name: String, network: String) -> void:
	var toggle := get_node_or_null("OverlayToggles/Toggles/" + node_name) as BaseButton
	if toggle == null:
		return
	toggle.set_pressed_no_signal(false)
	toggle.toggled.connect(func(on: bool) -> void: set_network_visible(network, on))


func _lines_for(network: String) -> MeshInstance3D:
	match network:
		"power":
			return _power_lines
		"water":
			return _water_lines
		"air":
			return _air_lines
		_:
			return null


func _broken_ids(graph: Dictionary) -> Dictionary:
	var ids := {}
	var raw = graph.get("brokenEdgeIds", [])
	if raw is Array:
		for edge_id in raw:
			ids[str(edge_id)] = true
	return ids


func _rebuild(lines: MeshInstance3D, network: String, edges: Array, broken_ids: Dictionary) -> void:
	if lines == null:
		return
	var immediate := ImmediateMesh.new()
	for entry in edges:
		if not entry is Dictionary:
			continue
		if str(entry.get("network", "")) != network:
			continue
		var from_point: Variant = _resolve_end(entry, "from", "from_position")
		var to_point: Variant = _resolve_end(entry, "to", "to_position")
		if from_point == null or to_point == null:
			continue
		var broken := _is_broken(entry, broken_ids)
		var material := _line_material(_color_for(network, broken))
		immediate.surface_begin(Mesh.PRIMITIVE_LINES, material)
		_add_line(immediate, _present(from_point, network), _present(to_point, network), broken)
		immediate.surface_end()
	lines.mesh = immediate


func _is_broken(edge: Dictionary, broken_ids: Dictionary) -> bool:
	if edge.get("broken", false) == true:
		return true
	var edge_id := str(edge.get("id", ""))
	return edge_id != "" and broken_ids.has(edge_id)


func _resolve_end(edge: Dictionary, id_key: String, position_key: String) -> Variant:
	if edge.has(position_key):
		var explicit: Variant = _as_vector(edge[position_key])
		if explicit != null:
			return explicit
	var node_id := str(edge.get(id_key, ""))
	if ROOM_ANCHORS.has(node_id):
		var anchor: Variant = ROOM_ANCHORS[node_id]
		return anchor
	return null


func _as_vector(value: Variant) -> Variant:
	if value is Vector3:
		return value
	if value is Array and value.size() >= 3:
		return Vector3(float(value[0]), float(value[1]), float(value[2]))
	return null


func _present(point: Vector3, network: String) -> Vector3:
	return Vector3(point.x, point.y + _network_shift(network), 3.15)


func _network_shift(network: String) -> float:
	match network:
		"water":
			return -0.22
		"air":
			return 0.22
		_:
			return 0.0


func _color_for(network: String, broken: bool) -> Color:
	var color := Last100ThemeTokens.UTILITY_POWER
	if network == "water":
		color = Last100ThemeTokens.UTILITY_WATER
	elif network == "air":
		color = Last100ThemeTokens.UTILITY_AIR
	color.a = 0.4 if broken else 0.82
	return color


func _line_material(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.albedo_color = color
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	return material


func _add_line(immediate: ImmediateMesh, start: Vector3, finish: Vector3, broken: bool) -> void:
	if not broken:
		immediate.surface_add_vertex(start)
		immediate.surface_add_vertex(finish)
		return
	var length := start.distance_to(finish)
	if length <= 0.001:
		return
	var direction := (finish - start) / length
	var cursor := 0.0
	var dash := 0.55
	var gap := 0.35
	var drawing := true
	while cursor < length:
		var step := dash if drawing else gap
		var next := minf(cursor + step, length)
		if drawing:
			immediate.surface_add_vertex(start + direction * cursor)
			immediate.surface_add_vertex(start + direction * next)
		drawing = not drawing
		cursor = next
