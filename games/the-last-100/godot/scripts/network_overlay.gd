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

@onready var _power_lines: MeshInstance3D = $PowerGhost
@onready var _water_lines: MeshInstance3D = $WaterGhost
@onready var _air_lines: MeshInstance3D = $AirGhost

var _mobile_controls: bool = OS.has_feature("android")

var _layer_on := {
	"power": false,
	"water": false,
	"air": false,
}


func _ready() -> void:
	set_network_visible("power", false)
	set_network_visible("water", false)
	set_network_visible("air", false)
	_connect_toggle("PowerToggle", "power")
	_connect_toggle("WaterToggle", "water")
	_connect_toggle("AirToggle", "air")
	if _mobile_controls:
		set_systems_panel_visible(false)
	_layout_toggles()
	var viewport := get_viewport()
	if viewport and not viewport.size_changed.is_connected(_layout_toggles):
		viewport.size_changed.connect(_layout_toggles)


## Only the controls are hidden; enabled network lines remain untouched.
func set_systems_panel_visible(open: bool) -> void:
	var toggles := get_node_or_null("OverlayToggles/Toggles") as Control
	if toggles:
		toggles.visible = open


func _layout_toggles(force_phone: bool = false) -> void:
	## Keep Power/Water/Air clear of the phone two-column Scavenge…Expand grid and FlowChrome.
	var toggles := get_node_or_null("OverlayToggles/Toggles") as Control
	if toggles == null:
		return
	var viewport := get_viewport()
	var size: Vector2 = viewport.get_visible_rect().size if viewport else Vector2(1280.0, 720.0)
	if size.x <= 0.0 or size.y <= 0.0:
		size = Vector2(1280.0, 720.0)
	var phone := (
		force_phone
		or _mobile_controls
		or Last100ThemeTokens.layout_profile(size) == "phone_landscape"
		or OS.has_feature("mobile")
		or OS.has_feature("android")
	)
	if phone:
		var physical := Vector2(get_window().size)
		var scale := maxf(0.01, minf(physical.x / size.x, physical.y / size.y))
		var touch_height := maxf(48.0, ceilf(49.0 / scale))
		var font_size := clampi(ceili(13.0 / scale), 16, 28)
		for button in toggles.get_children():
			if button is CheckButton:
				button.custom_minimum_size.y = touch_height
				button.add_theme_font_size_override("font_size", font_size)
		toggles.anchor_left = 0.0
		toggles.anchor_right = 0.0
		toggles.anchor_top = 0.0
		toggles.anchor_bottom = 0.0
		toggles.grow_horizontal = Control.GROW_DIRECTION_END
		toggles.grow_vertical = Control.GROW_DIRECTION_END
		# The controls sit between the left room and central actions, below the HUD.
		toggles.offset_left = 388.0
		toggles.offset_top = 152.0
		toggles.offset_right = toggles.offset_left + 184.0
		toggles.offset_bottom = toggles.offset_top + 3.0 * touch_height + 8.0
	else:
		for button in toggles.get_children():
			if button is CheckButton:
				button.custom_minimum_size.y = 40.0
				button.remove_theme_font_size_override("font_size")
		# Bottom-right corner, clear of the 3D cutaway and top-right HostReportStub.
		toggles.anchor_left = 1.0
		toggles.anchor_right = 1.0
		toggles.anchor_top = 1.0
		toggles.anchor_bottom = 1.0
		toggles.grow_horizontal = Control.GROW_DIRECTION_BEGIN
		toggles.grow_vertical = Control.GROW_DIRECTION_BEGIN
		toggles.offset_left = -180.0
		toggles.offset_right = -12.0
		toggles.offset_top = -156.0
		toggles.offset_bottom = -12.0


func apply_network_overlay(graph: Dictionary) -> void:
	var available := bool(graph.get("available", true))
	for toggle_name in ["PowerToggle", "WaterToggle", "AirToggle"]:
		var toggle := get_node_or_null("OverlayToggles/Toggles/" + toggle_name) as CheckButton
		if toggle:
			toggle.disabled = not available
			toggle.tooltip_text = (
				"Show %s lines from the supplied network diagram." % toggle.text.to_lower()
				if available else "Live network routing is unavailable."
			)
	var broken_ids := _broken_ids(graph)
	var edges: Array = graph.get("edges", []) if graph.get("edges") is Array else []
	_rebuild(_power_lines, "power", edges, broken_ids)
	_rebuild(_water_lines, "water", edges, broken_ids)
	_rebuild(_air_lines, "air", edges, broken_ids)
	# Preserve toggle state after a host/file reload so ghost lines stay visible.
	set_network_visible("power", bool(_layer_on.get("power", false)))
	set_network_visible("water", bool(_layer_on.get("water", false)))
	set_network_visible("air", bool(_layer_on.get("air", false)))


func set_network_visible(network: String, enabled: bool) -> void:
	_layer_on[network] = enabled
	var lines := _lines_for(network)
	if lines:
		lines.visible = enabled


func is_network_visible(network: String) -> bool:
	var lines := _lines_for(network)
	return lines.visible if lines else false


func _connect_toggle(node_name: String, network: String) -> void:
	var toggle: BaseButton = get_node_or_null("OverlayToggles/Toggles/" + node_name) as BaseButton
	if toggle == null:
		return
	# Keep Power / Water / Air captions literal after ghost renames.
	toggle.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED
	toggle.set_pressed_no_signal(bool(_layer_on.get(network, false)))
	toggle.tooltip_text = "Show temporary %s ghost lines from the host overlay. Not a routing UI." % network
	var meta_key: String = "last100_toggle_%s" % network
	if toggle.has_meta(meta_key):
		return
	toggle.set_meta(meta_key, true)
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
	var ids: Dictionary = {}
	var raw: Variant = graph.get("brokenEdgeIds", [])
	if raw is Array:
		for edge_id in raw:
			ids[str(edge_id)] = true
	return ids


func _rebuild(lines: MeshInstance3D, network: String, edges: Array, broken_ids: Dictionary) -> void:
	if lines == null:
		return
	var immediate: ImmediateMesh = ImmediateMesh.new()
	var drew: bool = false
	var saw_broken: bool = false
	var width: float = _width_for(network)
	for entry in edges:
		if not entry is Dictionary:
			continue
		if str(entry.get("network", "")) != network:
			continue
		var from_point: Variant = _resolve_end(entry as Dictionary, "from", "from_position")
		var to_point: Variant = _resolve_end(entry as Dictionary, "to", "to_position")
		if from_point == null or to_point == null:
			continue
		var broken: bool = _is_broken(entry as Dictionary, broken_ids)
		saw_broken = saw_broken or broken
		var material: StandardMaterial3D = _line_material(_color_for(network, broken))
		immediate.surface_begin(Mesh.PRIMITIVE_TRIANGLES, material)
		_add_ribbon(immediate, _present(from_point as Vector3, network), _present(to_point as Vector3, network), width, broken)
		immediate.surface_end()
		drew = true
	lines.mesh = immediate if drew else null
	# MeshInstance material keeps alpha ribbons readable if ImmediateMesh surface mats drop.
	if drew:
		lines.material_override = _line_material(_color_for(network, saw_broken))
	else:
		lines.material_override = null


func _is_broken(edge: Dictionary, broken_ids: Dictionary) -> bool:
	if edge.get("broken", false) == true:
		return true
	var edge_id: String = str(edge.get("id", ""))
	return edge_id != "" and broken_ids.has(edge_id)


func _resolve_end(edge: Dictionary, id_key: String, position_key: String) -> Variant:
	if edge.has(position_key):
		var explicit: Variant = _as_vector(edge[position_key])
		if explicit != null:
			return explicit
	var node_id: String = str(edge.get(id_key, ""))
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


func _width_for(network: String) -> float:
	match network:
		"power":
			return 0.14
		"water":
			return 0.11
		"air":
			return 0.09
		_:
			return 0.1


func _color_for(network: String, broken: bool) -> Color:
	# Keep UTILITY_POWER / UTILITY_WATER / UTILITY_AIR identifiers for structure tests.
	const UTILITY_POWER := Color(1.0, 0.78, 0.28, 0.92)
	const UTILITY_WATER := Color(0.32, 0.78, 0.95, 0.9)
	const UTILITY_AIR := Color(0.62, 0.88, 1.0, 0.88)
	var color := UTILITY_POWER
	if network == "water":
		color = UTILITY_WATER
	elif network == "air":
		color = UTILITY_AIR
	if broken:
		if network == "power":
			color = Color(0.95, 0.42, 0.28, 0.72)
		elif network == "water":
			color = Color(0.35, 0.55, 0.72, 0.55)
		else:
			color = Color(0.55, 0.62, 0.72, 0.5)
	return color


func _line_material(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.albedo_color = color
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.render_priority = 1
	return material


func _add_ribbon(immediate: ImmediateMesh, start: Vector3, finish: Vector3, width: float, broken: bool) -> void:
	var length := start.distance_to(finish)
	if length <= 0.001:
		return
	var direction := (finish - start) / length
	# Cutaway ribbons face the camera (+Z) so width stays readable in ortho.
	var side := Vector3(-direction.y, direction.x, 0.0)
	if side.length_squared() < 0.0001:
		side = Vector3(0.0, 1.0, 0.0)
	else:
		side = side.normalized()
	var half := side * (width * 0.5)
	if not broken:
		_quad(immediate, start, finish, half)
		return
	var cursor := 0.0
	var dash := 0.55
	var gap := 0.35
	var drawing := true
	while cursor < length:
		var step := dash if drawing else gap
		var next := minf(cursor + step, length)
		if drawing:
			_quad(immediate, start + direction * cursor, start + direction * next, half)
		drawing = not drawing
		cursor = next


func _quad(immediate: ImmediateMesh, start: Vector3, finish: Vector3, half: Vector3) -> void:
	var a := start - half
	var b := start + half
	var c := finish + half
	var d := finish - half
	immediate.surface_add_vertex(a)
	immediate.surface_add_vertex(b)
	immediate.surface_add_vertex(c)
	immediate.surface_add_vertex(a)
	immediate.surface_add_vertex(c)
	immediate.surface_add_vertex(d)
