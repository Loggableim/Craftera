extends Control
## 3D electric-vehicle expedition minigame presenter for THE LAST 100.
## Runs deterministic Last100ConvoyRunRules with a live 3D wasteland chase view,
## vehicle garage (Gold purchases + Iron Vanguard achievement unlock), and
## electric bunker Power entry cost.

const SCENE_BUNKER := "res://scenes/bunker_cutaway.tscn"
const VEHICLE_GLB_PATH := "res://assets/vehicles/scout_buggy.glb"
const DEFAULT_SEED := "23"

const FONT_STENCIL := preload("res://assets/fonts/SairaStencilOne-Regular.ttf")
const FONT_MONO := preload("res://assets/fonts/ShareTechMono-Regular.ttf")

const COLOR_OK := Color("a9d795")
const COLOR_WARN := Color("ebcf86")
const COLOR_BAD := Color("ff7f6b")
const COLOR_ELECTRIC := Color("7fe6ff")

const VEHICLE_MATERIALS := {
	"buggy-mk1": {
		"body": Color("5e4d41"),
		"accent": Color("9a6539"),
		"metallic": 0.52,
		"roughness": 0.78,
		"tagline": "Starter electric scout buggy. Balanced & rugged.",
	},
	"ash-runner": {
		"body": Color("b86f2d"),
		"accent": Color("e0b35a"),
		"metallic": 0.62,
		"roughness": 0.60,
		"tagline": "Fast desert runner. +1.5s decision timer & lower Power draw.",
	},
	"volt-hauler": {
		"body": Color("4c5b3e"),
		"accent": Color("c7a455"),
		"metallic": 0.48,
		"roughness": 0.72,
		"tagline": "Heavy cargo rig. 12 Cargo capacity & reinforced frame.",
	},
	"iron-vanguard": {
		"body": Color("2a3440"),
		"accent": Color("d9b25f"),
		"metallic": 0.78,
		"roughness": 0.44,
		"tagline": "Achievement armor rig. 150 Hull & heavy impact plating.",
	},
}

const ENCOUNTER_COPY := {
	"ash-flats": {
		"title": "ASH FLATS",
		"desc": "Open volcanic dust plain with scattered pre-collapse wrecks.",
		"safe": ["CRUISE RIDGE", "Low drain · +1 Cargo"],
		"push": ["OVERDRIVE RUN", "Med drain · +2 Cargo"],
		"greed": ["STRIP CONVOY", "High risk · +3 Cargo"],
	},
	"wreck-pile": {
		"title": "HIGHWAY WRECKAGE",
		"desc": "Collapsed overpass blocks the main lanes with jagged steel.",
		"safe": ["THREAD GAP", "Careful · +1 Cargo"],
		"push": ["RAM BARRICADE", "Armor push · +2 Cargo"],
		"greed": ["SALVAGE ENGINE", "Heavy risk · +3 Cargo"],
	},
	"raider-ambush": {
		"title": "RAIDER AMBUSH",
		"desc": "Scavenger roadblock flashes spotlights across the ash.",
		"safe": ["EVADE FLANK", "Safe slip · 0 Cargo"],
		"push": ["SHIELD BREAK", "Hull check · +2 Cargo"],
		"greed": ["LOOT ROADBLOCK", "Max danger · +3 Cargo"],
	},
	"solar-relay": {
		"title": "SOLAR RELAY PYLON",
		"desc": "An ancient emergency capacitor tower still hums with charge.",
		"safe": ["QUICK CHARGE", "+18 Battery · 0 Cargo"],
		"push": ["TAP & SCOOP", "+10 Battery · +1 Cargo"],
		"greed": ["STRIP COILS", "Risky · +3 Cargo"],
	},
	"dust-squall": {
		"title": "TOXIC DUST SQUALL",
		"desc": "Visibility drops to ten meters as corrosive grit lashes the hull.",
		"safe": ["LOW-BEAM CRAWL", "Steady · +1 Cargo"],
		"push": ["FULL THROTTLE", "Fast · +2 Cargo"],
		"greed": ["SHELTER CACHE", "Exposed · +3 Cargo"],
	},
	"bridge-chasm": {
		"title": "CRACKED OVERPASS",
		"desc": "Rebar groans above a dry canyon. One lane still holds.",
		"safe": ["REINFORCED LANE", "Careful · +1 Cargo"],
		"push": ["JUMP DECK GAP", "Fast · +2 Cargo"],
		"greed": ["LOOT TOLLBOOTH", "High risk · +3 Cargo"],
	},
}

const RESOURCE_NAMES := {
	"spare-parts": "Spare parts",
	"metal": "Metal",
	"electronics": "Electronics",
	"construction-material": "Construction material",
}

enum Phase { GARAGE, DRIVING, SUMMARY }

static var _run_seq := 0

var _phase: int = Phase.GARAGE
var _seed: String = DEFAULT_SEED
var _state: Dictionary = {}
var _last_result: Dictionary = {}
var _selected_vehicle_id: String = "buggy-mk1"
var _run_id: String = ""
var _timer_remaining: float = 6.5
var _timer_max: float = 6.5
var _timer_paused: bool = false
var _sidecar: Last100HostSidecarClient
var _android_offline: bool = OS.has_feature("android")
var _host_power_cache: int = -1
var _host_gold_cache: int = -1
var _desktop_reward_posted: bool = false
var _newly_unlocked: Array = []

# 3D scene references
var _viewport_3d: SubViewport
var _world_root: Node3D
var _camera_3d: Camera3D
var _vehicle_rig: Node3D
var _vehicle_mesh_root: Node3D
var _road_segments: Array[Node3D] = []
var _drive_time: float = 0.0
var _target_lane_x: float = 0.0
var _shake_time: float = 0.0
var _road_speed: float = 14.0

# 2D HUD references
var _title_label: Label
var _segment_label: Label
var _pip_row: HBoxContainer
var _bat_chip: Label
var _hull_chip: Label
var _cargo_chip: Label
var _timer_panel: PanelContainer
var _timer_bar: ProgressBar
var _timer_label: Label
var _garage_panel: PanelContainer
var _garage_status: Label
var _garage_cards: GridContainer
var _launch_button: Button
var _garage_back_button: Button
var _drive_panel: PanelContainer
var _encounter_title: Label
var _encounter_desc: Label
var _feedback_label: Label
var _choice_buttons: Array[Button] = []
var _summary_panel: PanelContainer
var _summary_title: Label
var _summary_body: Label
var _summary_rewards: Label
var _run_again_button: Button
var _summary_back_button: Button
var _flash_rect: ColorRect


static func _resolve_run_seed() -> String:
	var env_seed := OS.get_environment("LAST100_MINIGAME_SEED").strip_edges()
	if env_seed != "":
		return env_seed
	if DisplayServer.get_name() == "headless":
		return DEFAULT_SEED
	_run_seq += 1
	return "%d-%d" % [Time.get_ticks_usec() % 100000, _run_seq]


func _ready() -> void:
	Last100RunState.ensure_loaded()
	_selected_vehicle_id = Last100RunState.convoy_selected_vehicle
	if not Last100ConvoyRunRules.VEHICLES.has(_selected_vehicle_id):
		_selected_vehicle_id = "buggy-mk1"
	_build_3d_stage()
	_build_hud()
	_apply_vehicle_visual(_selected_vehicle_id)
	_flash_rect = Last100PresentationJuice.ensure_feedback_flash(self)
	_sidecar = Last100HostSidecarClient.new()
	_sidecar.name = "ConvoySidecarClient"
	_sidecar.fetch_snapshot_on_ready = not _android_offline
	_sidecar.snapshot_received.connect(_on_sidecar_snapshot)
	_sidecar.sidecar_unavailable.connect(_on_sidecar_unavailable)
	add_child(_sidecar)
	_enter_garage()


func _process(delta: float) -> void:
	_drive_time += delta
	_animate_3d(delta)
	if _phase == Phase.DRIVING and not _timer_paused:
		_timer_remaining = maxf(0.0, _timer_remaining - delta)
		_update_timer_ui()
		if _timer_remaining <= 0.0:
			_submit_input({"type": "timeout", "step": int(_state.get("step", 0))})


func _unhandled_input(event: InputEvent) -> void:
	if _phase != Phase.DRIVING:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var key_ev := event as InputEventKey
		if key_ev.keycode == KEY_1:
			_on_choice_pressed("safe")
		elif key_ev.keycode == KEY_2:
			_on_choice_pressed("push")
		elif key_ev.keycode == KEY_3:
			_on_choice_pressed("greed")


func _build_3d_stage() -> void:
	var svc := SubViewportContainer.new()
	svc.name = "ViewportContainer3D"
	svc.set_anchors_preset(Control.PRESET_FULL_RECT)
	svc.stretch = true
	svc.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(svc)

	_viewport_3d = SubViewport.new()
	_viewport_3d.name = "Viewport3D"
	_viewport_3d.handle_input_locally = false
	_viewport_3d.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_viewport_3d.msaa_3d = Viewport.MSAA_2X
	svc.add_child(_viewport_3d)

	_world_root = Node3D.new()
	_world_root.name = "WastelandWorld"
	_viewport_3d.add_child(_world_root)

	# Atmosphere: ash-overcast wasteland sky + warm horizon + depth fog
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sky_mat := ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color("13161a")
	sky_mat.sky_horizon_color = Color("523b2a")
	sky_mat.ground_bottom_color = Color("181512")
	sky_mat.ground_horizon_color = Color("3b2c20")
	sky_mat.sun_angle_max = 22.0
	sky.sky_material = sky_mat
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("6b594b")
	env.ambient_light_energy = 0.55
	env.fog_enabled = true
	env.fog_light_color = Color("3a2d22")
	env.fog_density = 0.022
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	_world_root.add_child(world_env)

	# Key tungsten sun + cool ash rim light
	var sun := DirectionalLight3D.new()
	sun.light_color = Color("ffcf9b")
	sun.light_energy = 1.65
	sun.rotation_degrees = Vector3(-28.0, -35.0, 0.0)
	_world_root.add_child(sun)

	var rim := DirectionalLight3D.new()
	rim.light_color = Color("7ea0b8")
	rim.light_energy = 0.45
	rim.rotation_degrees = Vector3(-18.0, 145.0, 0.0)
	_world_root.add_child(rim)

	# 3/4 follow camera
	_camera_3d = Camera3D.new()
	_camera_3d.fov = 52.0
	_camera_3d.position = Vector3(3.2, 2.5, 4.8)
	_world_root.add_child(_camera_3d)
	_camera_3d.look_at(Vector3(0.0, 0.65, -4.5), Vector3.UP)

	# Scrolling wasteland highway chunks
	var road_mat := StandardMaterial3D.new()
	road_mat.albedo_color = Color("242321")
	road_mat.roughness = 0.92

	var ash_mat := StandardMaterial3D.new()
	ash_mat.albedo_color = Color("382e26")
	ash_mat.roughness = 0.96

	var stripe_mat := StandardMaterial3D.new()
	stripe_mat.albedo_color = Color("a67c3c")
	stripe_mat.roughness = 0.8

	var pillar_mat := StandardMaterial3D.new()
	pillar_mat.albedo_color = Color("433c36")
	pillar_mat.roughness = 0.88
	pillar_mat.metallic = 0.2

	for i in range(8):
		var chunk := Node3D.new()
		chunk.position = Vector3(0.0, 0.0, 12.0 - float(i) * 14.0)

		var ground := MeshInstance3D.new()
		var g_mesh := BoxMesh.new()
		g_mesh.size = Vector3(68.0, 0.4, 14.0)
		ground.mesh = g_mesh
		ground.material_override = ash_mat
		ground.position = Vector3(0.0, -0.25, 0.0)
		chunk.add_child(ground)

		var road := MeshInstance3D.new()
		var r_mesh := BoxMesh.new()
		r_mesh.size = Vector3(8.4, 0.08, 14.0)
		road.mesh = r_mesh
		road.material_override = road_mat
		road.position = Vector3(0.0, 0.0, 0.0)
		chunk.add_child(road)

		var stripe := MeshInstance3D.new()
		var s_mesh := BoxMesh.new()
		s_mesh.size = Vector3(0.22, 0.02, 5.2)
		stripe.mesh = s_mesh
		stripe.material_override = stripe_mat
		stripe.position = Vector3(0.0, 0.05, 0.0)
		chunk.add_child(stripe)

		# Ruined highway barriers / wasteland pylons
		for side in [-1.0, 1.0]:
			var barrier := MeshInstance3D.new()
			var b_mesh := BoxMesh.new()
			b_mesh.size = Vector3(0.55, 0.9, 3.6)
			barrier.mesh = b_mesh
			barrier.material_override = pillar_mat
			barrier.position = Vector3(side * 4.7, 0.45, -2.0 if side < 0.0 else 3.0)
			chunk.add_child(barrier)

			if (i + int(side > 0.0)) % 2 == 0:
				var pylon := MeshInstance3D.new()
				var p_mesh := BoxMesh.new()
				p_mesh.size = Vector3(0.9, 5.2, 0.9)
				pylon.mesh = p_mesh
				pylon.material_override = pillar_mat
				pylon.position = Vector3(side * 8.2, 2.4, 0.0)
				pylon.rotation_degrees.z = side * 6.0
				chunk.add_child(pylon)

		_world_root.add_child(chunk)
		_road_segments.append(chunk)

	# Vehicle rig + imported Kenney low-poly GLB
	_vehicle_rig = Node3D.new()
	_vehicle_rig.name = "VehicleRig"
	_vehicle_rig.position = Vector3(0.0, 0.08, 0.0)
	_world_root.add_child(_vehicle_rig)

	var vehicle_scene: Variant = load(VEHICLE_GLB_PATH)
	if vehicle_scene is PackedScene:
		_vehicle_mesh_root = (vehicle_scene as PackedScene).instantiate() as Node3D
		if _vehicle_mesh_root != null:
			_vehicle_mesh_root.scale = Vector3(1.18, 1.18, 1.18)
			_vehicle_mesh_root.rotation_degrees.y = 180.0
			_vehicle_rig.add_child(_vehicle_mesh_root)

	# Headlight glow beams
	for side in [-0.62, 0.62]:
		var lamp := OmniLight3D.new()
		lamp.light_color = Color("ffd28a")
		lamp.light_energy = 2.6
		lamp.omni_range = 10.5
		lamp.position = Vector3(side, 0.72, -2.0)
		_vehicle_rig.add_child(lamp)

	# Lightweight drifting ash particles (CPU, OpenGL3 + mobile friendly)
	var ash := CPUParticles3D.new()
	ash.amount = 48
	ash.lifetime = 2.6
	ash.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	ash.emission_box_extents = Vector3(9.0, 3.0, 10.0)
	ash.direction = Vector3(-0.15, -0.25, 1.0)
	ash.initial_velocity_min = 4.0
	ash.initial_velocity_max = 8.5
	ash.gravity = Vector3(0.0, -0.4, 0.0)
	var ash_quad := BoxMesh.new()
	ash_quad.size = Vector3(0.08, 0.08, 0.08)
	var ash_p_mat := StandardMaterial3D.new()
	ash_p_mat.albedo_color = Color("c9b399")
	ash_p_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	ash_quad.material = ash_p_mat
	ash.mesh = ash_quad
	ash.position = Vector3(0.0, 2.2, -9.0)
	_world_root.add_child(ash)


func _apply_vehicle_visual(vehicle_id: String) -> void:
	if _vehicle_mesh_root == null:
		return
	var spec: Dictionary = VEHICLE_MATERIALS.get(vehicle_id, VEHICLE_MATERIALS["buggy-mk1"]) as Dictionary
	var body_mat := StandardMaterial3D.new()
	body_mat.albedo_color = spec["body"] as Color
	body_mat.metallic = float(spec["metallic"])
	body_mat.roughness = float(spec["roughness"])

	var wheel_mat := StandardMaterial3D.new()
	wheel_mat.albedo_color = Color("1f1e1d")
	wheel_mat.roughness = 0.92
	wheel_mat.metallic = 0.1

	_tint_mesh_recursive(_vehicle_mesh_root, body_mat, wheel_mat)


func _tint_mesh_recursive(node: Node, body_mat: Material, wheel_mat: Material) -> void:
	if node is MeshInstance3D:
		var mi := node as MeshInstance3D
		var lower := mi.name.to_lower()
		if lower.contains("wheel") or lower.contains("tire"):
			mi.material_override = wheel_mat
		else:
			mi.material_override = body_mat
	for child in node.get_children():
		_tint_mesh_recursive(child, body_mat, wheel_mat)


func _animate_3d(delta: float) -> void:
	var speed: float = 18.0 if _phase == Phase.DRIVING else 5.5
	_road_speed = lerpf(_road_speed, speed, clampf(delta * 3.0, 0.0, 1.0))
	for chunk in _road_segments:
		chunk.position.z += _road_speed * delta
		if chunk.position.z > 22.0:
			chunk.position.z -= 8.0 * 14.0
	if _vehicle_rig != null:
		var bob: float = sin(_drive_time * (11.0 if _phase == Phase.DRIVING else 3.0)) * (0.045 if _phase == Phase.DRIVING else 0.015)
		var shake_x := 0.0
		if _shake_time > 0.0:
			_shake_time = maxf(0.0, _shake_time - delta)
			shake_x = sin(_drive_time * 52.0) * 0.22 * (_shake_time / 0.35)
		_vehicle_rig.position.x = lerpf(_vehicle_rig.position.x, _target_lane_x, clampf(delta * 5.5, 0.0, 1.0)) + shake_x
		_vehicle_rig.position.y = 0.08 + bob
		if _phase == Phase.GARAGE:
			_vehicle_rig.rotation_degrees.y = sin(_drive_time * 0.6) * 24.0
		else:
			var steer_yaw: float = clampf((_target_lane_x - _vehicle_rig.position.x) * -10.0, -14.0, 14.0)
			_vehicle_rig.rotation_degrees.y = lerpf(_vehicle_rig.rotation_degrees.y, steer_yaw, clampf(delta * 6.0, 0.0, 1.0))


func _build_hud() -> void:
	# Top HUD bar
	var top_margin := MarginContainer.new()
	top_margin.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_margin.add_theme_constant_override("margin_left", 18)
	top_margin.add_theme_constant_override("margin_right", 18)
	top_margin.add_theme_constant_override("margin_top", 14)
	add_child(top_margin)

	var top_row := HBoxContainer.new()
	top_row.add_theme_constant_override("separation", 12)
	top_margin.add_child(top_row)

	var title_box := VBoxContainer.new()
	title_box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top_row.add_child(title_box)

	_title_label = Label.new()
	_title_label.text = "CONVOY RUN"
	_title_label.add_theme_font_override("font", FONT_STENCIL)
	_title_label.add_theme_font_size_override("font_size", 26)
	_title_label.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	_title_label.add_theme_color_override("font_outline_color", Color("080605"))
	_title_label.add_theme_constant_override("outline_size", 5)
	title_box.add_child(_title_label)

	var seg_row := HBoxContainer.new()
	seg_row.add_theme_constant_override("separation", 8)
	title_box.add_child(seg_row)

	_segment_label = Label.new()
	_segment_label.text = "ELECTRIC EXPEDITION GARAGE"
	_segment_label.add_theme_font_override("font", FONT_MONO)
	_segment_label.add_theme_font_size_override("font_size", 14)
	_segment_label.add_theme_color_override("font_color", Color("e4d9c8"))
	seg_row.add_child(_segment_label)

	_pip_row = HBoxContainer.new()
	_pip_row.add_theme_constant_override("separation", 4)
	seg_row.add_child(_pip_row)
	for i in range(Last100ConvoyRunRules.SEGMENT_COUNT):
		var pip := ColorRect.new()
		pip.custom_minimum_size = Vector2(22, 8)
		pip.color = Color("3c3a37")
		_pip_row.add_child(pip)

	# Telemetry chips on the top right
	var chips_row := HBoxContainer.new()
	chips_row.add_theme_constant_override("separation", 8)
	top_row.add_child(chips_row)

	_bat_chip = _make_chip(chips_row, "BAT 100/100", COLOR_ELECTRIC)
	_hull_chip = _make_chip(chips_row, "HULL 100/100", COLOR_OK)
	_cargo_chip = _make_chip(chips_row, "CARGO 0/6", Last100ThemeTokens.GOLD_TEXT)

	# Timer strip (visible while driving)
	_timer_panel = PanelContainer.new()
	_timer_panel.set_anchors_preset(Control.PRESET_TOP_WIDE)
	_timer_panel.offset_left = 240.0
	_timer_panel.offset_right = -240.0
	_timer_panel.offset_top = 86.0
	_timer_panel.offset_bottom = 128.0
	add_child(_timer_panel)

	var timer_row := HBoxContainer.new()
	timer_row.add_theme_constant_override("separation", 10)
	_timer_panel.add_child(timer_row)

	_timer_label = Label.new()
	_timer_label.text = "DECISION 6.5s"
	_timer_label.add_theme_font_override("font", FONT_MONO)
	_timer_label.add_theme_font_size_override("font_size", 15)
	_timer_label.add_theme_color_override("font_color", COLOR_WARN)
	timer_row.add_child(_timer_label)

	_timer_bar = ProgressBar.new()
	_timer_bar.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_timer_bar.show_percentage = false
	_timer_bar.min_value = 0.0
	_timer_bar.max_value = 100.0
	_timer_bar.value = 100.0
	_timer_bar.custom_minimum_size.y = 16.0
	timer_row.add_child(_timer_bar)

	# Garage selector panel (bottom docked so 3D vehicle stays clearly visible above)
	_garage_panel = PanelContainer.new()
	_garage_panel.name = "GaragePanel"
	_garage_panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_garage_panel.offset_left = 24.0
	_garage_panel.offset_right = -24.0
	_garage_panel.offset_top = -275.0
	_garage_panel.offset_bottom = -16.0
	add_child(_garage_panel)

	var g_vbox := VBoxContainer.new()
	g_vbox.add_theme_constant_override("separation", 10)
	_garage_panel.add_child(g_vbox)

	_garage_status = Label.new()
	_garage_status.text = "Select an electric vehicle for the ash wasteland run."
	_garage_status.add_theme_font_size_override("font_size", 15)
	_garage_status.add_theme_color_override("font_color", Color("e9dfd0"))
	g_vbox.add_child(_garage_status)

	_garage_cards = GridContainer.new()
	_garage_cards.columns = 4
	_garage_cards.add_theme_constant_override("h_separation", 10)
	_garage_cards.add_theme_constant_override("v_separation", 8)
	g_vbox.add_child(_garage_cards)

	var g_actions := HBoxContainer.new()
	g_actions.add_theme_constant_override("separation", 12)
	g_vbox.add_child(g_actions)

	_launch_button = Button.new()
	_launch_button.name = "LaunchConvoyButton"
	_launch_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_launch_button.custom_minimum_size.y = 48.0
	_launch_button.pressed.connect(_on_launch_pressed)
	g_actions.add_child(_launch_button)

	_garage_back_button = Button.new()
	_garage_back_button.name = "BackToBunkerButton"
	_garage_back_button.text = "Back to Bunker"
	_garage_back_button.custom_minimum_size = Vector2(180, 48)
	_garage_back_button.pressed.connect(_on_back_pressed)
	g_actions.add_child(_garage_back_button)

	# Active driving decision panel (bottom docked)
	_drive_panel = PanelContainer.new()
	_drive_panel.name = "DrivePanel"
	_drive_panel.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	_drive_panel.offset_left = 24.0
	_drive_panel.offset_right = -24.0
	_drive_panel.offset_top = -220.0
	_drive_panel.offset_bottom = -16.0
	add_child(_drive_panel)

	var d_vbox := VBoxContainer.new()
	d_vbox.add_theme_constant_override("separation", 8)
	_drive_panel.add_child(d_vbox)

	var d_head := HBoxContainer.new()
	d_vbox.add_child(d_head)

	_encounter_title = Label.new()
	_encounter_title.add_theme_font_override("font", FONT_STENCIL)
	_encounter_title.add_theme_font_size_override("font_size", 20)
	_encounter_title.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	_encounter_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	d_head.add_child(_encounter_title)

	_feedback_label = Label.new()
	_feedback_label.add_theme_font_override("font", FONT_MONO)
	_feedback_label.add_theme_font_size_override("font_size", 14)
	_feedback_label.add_theme_color_override("font_color", COLOR_OK)
	d_head.add_child(_feedback_label)

	_encounter_desc = Label.new()
	_encounter_desc.add_theme_font_size_override("font_size", 15)
	_encounter_desc.add_theme_color_override("font_color", Color("e8dfd2"))
	_encounter_desc.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	d_vbox.add_child(_encounter_desc)

	var choice_row := HBoxContainer.new()
	choice_row.add_theme_constant_override("separation", 12)
	d_vbox.add_child(choice_row)

	var choice_ids := ["safe", "push", "greed"]
	for cid in choice_ids:
		var btn := Button.new()
		btn.name = "Choice_%s" % cid
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.custom_minimum_size.y = 58.0
		btn.pressed.connect(_on_choice_pressed.bind(cid))
		choice_row.add_child(btn)
		_choice_buttons.append(btn)

	# Summary panel (centered)
	_summary_panel = PanelContainer.new()
	_summary_panel.name = "SummaryPanel"
	_summary_panel.set_anchors_preset(Control.PRESET_CENTER)
	_summary_panel.offset_left = -280.0
	_summary_panel.offset_right = 280.0
	_summary_panel.offset_top = -170.0
	_summary_panel.offset_bottom = 170.0
	add_child(_summary_panel)

	var s_vbox := VBoxContainer.new()
	s_vbox.add_theme_constant_override("separation", 12)
	_summary_panel.add_child(s_vbox)

	_summary_title = Label.new()
	_summary_title.add_theme_font_override("font", FONT_STENCIL)
	_summary_title.add_theme_font_size_override("font_size", 24)
	_summary_title.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	_summary_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	s_vbox.add_child(_summary_title)

	_summary_body = Label.new()
	_summary_body.add_theme_font_override("font", FONT_MONO)
	_summary_body.add_theme_font_size_override("font_size", 15)
	_summary_body.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_summary_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	s_vbox.add_child(_summary_body)

	_summary_rewards = Label.new()
	_summary_rewards.add_theme_font_size_override("font_size", 16)
	_summary_rewards.add_theme_color_override("font_color", COLOR_OK)
	_summary_rewards.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_summary_rewards.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	s_vbox.add_child(_summary_rewards)

	var s_actions := HBoxContainer.new()
	s_actions.add_theme_constant_override("separation", 12)
	s_vbox.add_child(s_actions)

	_run_again_button = Button.new()
	_run_again_button.name = "RunAgainButton"
	_run_again_button.text = "Back to Garage"
	_run_again_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_run_again_button.custom_minimum_size.y = 48.0
	_run_again_button.pressed.connect(_enter_garage)
	s_actions.add_child(_run_again_button)

	_summary_back_button = Button.new()
	_summary_back_button.name = "SummaryBackButton"
	_summary_back_button.text = "Back to Bunker"
	_summary_back_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_summary_back_button.custom_minimum_size.y = 48.0
	_summary_back_button.pressed.connect(_on_back_pressed)
	s_actions.add_child(_summary_back_button)


func _make_chip(parent: HBoxContainer, initial_text: String, tint: Color) -> Label:
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(132, 44)
	parent.add_child(panel)
	var lbl := Label.new()
	lbl.text = initial_text
	lbl.add_theme_font_override("font", FONT_MONO)
	lbl.add_theme_font_size_override("font_size", 14)
	lbl.add_theme_color_override("font_color", tint)
	lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	panel.add_child(lbl)
	return lbl


func _current_bunker_power() -> int:
	if _host_power_cache >= 0:
		return _host_power_cache
	return int(Last100RunState.get_survival_chips().get("power", 0))


func _current_bunker_gold() -> int:
	if _host_gold_cache >= 0:
		return _host_gold_cache
	return int(Last100RunState.get_survival_chips().get("gold", 0))


func _enter_garage() -> void:
	_phase = Phase.GARAGE
	_target_lane_x = 0.0
	_timer_panel.hide()
	_drive_panel.hide()
	_summary_panel.hide()
	_garage_panel.show()
	_segment_label.text = "GARAGE · BUNKER POWER %d · GOLD %d" % [_current_bunker_power(), _current_bunker_gold()]
	_rebuild_garage_cards()
	_refresh_garage_selection()


func _rebuild_garage_cards() -> void:
	for child in _garage_cards.get_children():
		child.queue_free()
	var gold_have := _current_bunker_gold()
	for vid in Last100ConvoyRunRules.VEHICLE_IDS:
		var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(vid)
		var unlocked: bool = Last100RunState.convoy_is_vehicle_unlocked(vid)
		var btn := Button.new()
		btn.name = "Vehicle_%s" % vid
		btn.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		btn.custom_minimum_size.y = 92.0
		var status_line := ""
		if unlocked:
			status_line = "SELECTED" if vid == _selected_vehicle_id else "READY"
		elif str(spec["unlockMode"]) == "gold":
			var cost: int = int(spec["goldCost"])
			status_line = "BUY · %d GOLD" % cost if gold_have >= cost else "NEED %d GOLD" % cost
		else:
			status_line = "CLEAN RUNS %d/%d" % [Last100RunState.convoy_clean_runs, int(spec["achievementRuns"])]
		btn.text = "%s\nHULL %d · CARGO %d · %.1fs\n%s" % [
			str(spec["name"]).to_upper(),
			int(spec["hullMax"]),
			int(spec["cargoCap"]),
			float(spec["timerSeconds"]),
			status_line,
		]
		if vid == _selected_vehicle_id and unlocked:
			btn.modulate = Color("ffe6ad")
		elif not unlocked:
			btn.modulate = Color("b6aba0")
		btn.pressed.connect(_on_vehicle_card_pressed.bind(vid))
		_garage_cards.add_child(btn)


func _on_vehicle_card_pressed(vehicle_id: String) -> void:
	if Last100RunState.convoy_is_vehicle_unlocked(vehicle_id):
		_selected_vehicle_id = vehicle_id
		Last100RunState.convoy_select_vehicle(vehicle_id)
		_apply_vehicle_visual(vehicle_id)
		_rebuild_garage_cards()
		_refresh_garage_selection()
		return
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(vehicle_id)
	if str(spec["unlockMode"]) == "gold":
		var res := Last100RunState.convoy_purchase_vehicle(vehicle_id)
		if bool(res.get("ok", false)):
			_selected_vehicle_id = vehicle_id
			_apply_vehicle_visual(vehicle_id)
			_garage_status.text = "Purchased %s for %d Gold!" % [str(spec["name"]), int(spec["goldCost"])]
			_rebuild_garage_cards()
			_refresh_garage_selection()
		else:
			_garage_status.text = "Need %d Gold to buy %s (have %d)." % [int(spec["goldCost"]), str(spec["name"]), _current_bunker_gold()]
	else:
		_apply_vehicle_visual(vehicle_id)
		_garage_status.text = "%s unlocks via achievement: finish %d Convoy Runs with >= 75%% Hull (%d/%d)." % [
			str(spec["name"]),
			int(spec["achievementRuns"]),
			Last100RunState.convoy_clean_runs,
			int(spec["achievementRuns"]),
		]


func _refresh_garage_selection() -> void:
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(_selected_vehicle_id)
	var p_cost: int = int(spec["powerCost"])
	var p_have: int = _current_bunker_power()
	var mat_info: Dictionary = VEHICLE_MATERIALS.get(_selected_vehicle_id, VEHICLE_MATERIALS["buggy-mk1"]) as Dictionary
	_garage_status.text = "%s — %s" % [str(spec["name"]), str(mat_info["tagline"])]
	_bat_chip.text = "BAT %d/%d" % [int(spec["batteryMax"]), int(spec["batteryMax"])]
	_hull_chip.text = "HULL %d/%d" % [int(spec["hullMax"]), int(spec["hullMax"])]
	_cargo_chip.text = "CARGO 0/%d" % int(spec["cargoCap"])
	_launch_button.disabled = p_have < p_cost
	_launch_button.text = "LAUNCH CONVOY (-%d POWER)" % p_cost if p_have >= p_cost else "NEED %d POWER (HAVE %d)" % [p_cost, p_have]


func _on_launch_pressed() -> void:
	var spec: Dictionary = Last100ConvoyRunRules.get_vehicle(_selected_vehicle_id)
	var p_cost: int = int(spec["powerCost"])
	if _current_bunker_power() < p_cost:
		_garage_status.text = "Not enough bunker Power (%d/%d)." % [_current_bunker_power(), p_cost]
		return
	if _host_power_cache < 0:
		Last100RunState.convoy_spend_power(_selected_vehicle_id)
	_seed = _resolve_run_seed()
	_run_id = "convoy-%s-%d" % [_seed, Time.get_ticks_usec() % 100000]
	_state = Last100ConvoyRunRules.create_game(_seed, {"vehicleId": _selected_vehicle_id})
	_last_result = {}
	_newly_unlocked = []
	_desktop_reward_posted = false
	_phase = Phase.DRIVING
	_timer_max = float(spec["timerSeconds"])
	_timer_remaining = _timer_max
	_timer_paused = false
	_feedback_label.text = ""
	_garage_panel.hide()
	_summary_panel.hide()
	_timer_panel.show()
	_drive_panel.show()
	_apply_vehicle_visual(_selected_vehicle_id)
	_refresh_driving_ui()


func _on_choice_pressed(choice_id: String) -> void:
	if _phase != Phase.DRIVING:
		return
	if choice_id == "safe":
		_target_lane_x = -1.6
	elif choice_id == "push":
		_target_lane_x = 0.0
	else:
		_target_lane_x = 1.6
	_submit_input({"type": "choose", "choice": choice_id, "step": int(_state.get("step", 0))})


func _submit_input(input_dict: Dictionary) -> void:
	if _phase != Phase.DRIVING:
		return
	_state = Last100ConvoyRunRules.apply_input(_state, input_dict)
	var resolutions: Array = _state.get("resolutions", []) as Array
	if not resolutions.is_empty():
		var last_res: Dictionary = resolutions[resolutions.size() - 1] as Dictionary
		var h_delta: int = int(last_res.get("hullDelta", 0))
		var b_delta: int = int(last_res.get("batteryDelta", 0))
		var c_delta: int = int(last_res.get("cargoDelta", 0))
		var tag := "TIMEOUT!" if str(last_res.get("outcome", "")) == "timeout" else str(last_res.get("outcome", "")).to_upper()
		_feedback_label.text = "%s: BAT %+d · HULL %+d · CARGO %+d" % [tag, b_delta, h_delta, c_delta]
		if h_delta <= -10 or tag == "TIMEOUT!":
			_shake_time = 0.35
			_feedback_label.add_theme_color_override("font_color", COLOR_BAD)
			Last100PresentationJuice.play_feedback_flash(self, _flash_rect, "bad")
		else:
			_feedback_label.add_theme_color_override("font_color", COLOR_OK)
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", Last100ConvoyRunRules.TIME_LIMIT))
	if step >= limit or bool(_state.get("wrecked", false)):
		_finish_run()
		return
	_timer_remaining = _timer_max
	_refresh_driving_ui()


func _refresh_driving_ui() -> void:
	var step: int = int(_state.get("step", 0))
	var limit: int = int(_state.get("timeLimit", Last100ConvoyRunRules.TIME_LIMIT))
	_segment_label.text = "SEGMENT %d / %d" % [mini(step + 1, limit), limit]
	for i in range(_pip_row.get_child_count()):
		var pip := _pip_row.get_child(i) as ColorRect
		if i < step:
			pip.color = COLOR_OK
		elif i == step:
			pip.color = Last100ThemeTokens.GOLD
		else:
			pip.color = Color("3c3a37")
	_bat_chip.text = "BAT %d/%d" % [int(_state.get("battery", 0)), int(_state.get("batteryMax", 100))]
	_hull_chip.text = "HULL %d/%d" % [int(_state.get("hull", 0)), int(_state.get("hullMax", 100))]
	_cargo_chip.text = "CARGO %d/%d" % [int(_state.get("cargo", 0)), int(_state.get("cargoCap", 6))]

	var board: Dictionary = _state.get("board", {}) as Dictionary
	var segments: Array = board.get("segments", []) as Array
	var seg_kind := "ash-flats"
	if step >= 0 and step < segments.size():
		seg_kind = str((segments[step] as Dictionary).get("kind", "ash-flats"))
	var copy: Dictionary = ENCOUNTER_COPY.get(seg_kind, ENCOUNTER_COPY["ash-flats"]) as Dictionary
	_encounter_title.text = str(copy["title"])
	_encounter_desc.text = str(copy["desc"])
	var keys := ["safe", "push", "greed"]
	for idx in range(3):
		var pair: Array = copy[keys[idx]] as Array
		_choice_buttons[idx].text = "[%d] %s\n%s" % [idx + 1, str(pair[0]), str(pair[1])]
	_update_timer_ui()


func _update_timer_ui() -> void:
	_timer_label.text = "DECISION %.1fs" % _timer_remaining
	_timer_bar.value = (_timer_remaining / maxf(0.1, _timer_max)) * 100.0
	if _timer_remaining <= 2.2:
		_timer_label.add_theme_color_override("font_color", COLOR_BAD)
	else:
		_timer_label.add_theme_color_override("font_color", COLOR_WARN)


func _finish_run() -> void:
	_phase = Phase.SUMMARY
	_timer_paused = true
	_timer_panel.hide()
	_drive_panel.hide()
	_summary_panel.show()
	_last_result = Last100ConvoyRunRules.finish(_state)
	var summary: Dictionary = _last_result.get("summary", {}) as Dictionary
	var use_desktop_sidecar: bool = (not _android_offline) and _sidecar != null and _sidecar._is_desktop() and _host_power_cache >= 0
	var rec := Last100RunState.convoy_record_run(_run_id, _last_result, not use_desktop_sidecar)
	_newly_unlocked = rec.get("newlyUnlocked", []) as Array
	if use_desktop_sidecar and not _desktop_reward_posted:
		_desktop_reward_posted = true
		_sidecar.post_command("minigame-reward", {
			"minigameId": Last100ConvoyRunRules.HOST_MINIGAME_ID,
			"score": int(_last_result.get("score", 0)),
			"powerCost": int(summary.get("powerCost", 6)),
		})
	var wrecked: bool = bool(summary.get("wrecked", false))
	var clean: bool = bool(summary.get("cleanFinish", false))
	for i in range(_pip_row.get_child_count()):
		var pip := _pip_row.get_child(i) as ColorRect
		pip.color = COLOR_BAD if wrecked else COLOR_OK
	if wrecked:
		_summary_title.text = "CONVOY WRECKED"
		_summary_title.add_theme_color_override("font_color", COLOR_BAD)
	elif clean:
		_summary_title.text = "CLEAN CONVOY RETURN"
		_summary_title.add_theme_color_override("font_color", COLOR_OK)
	else:
		_summary_title.text = "CONVOY RETURNED"
		_summary_title.add_theme_color_override("font_color", Last100ThemeTokens.GOLD_TEXT)
	_summary_body.text = "SCORE %d / 100\nHULL %d/%d (%d%%) · BAT %d/%d · CARGO %d/%d" % [
		int(_last_result.get("score", 0)),
		int(summary.get("hull", 0)),
		int(summary.get("hullMax", 100)),
		int(summary.get("hullPct", 0)),
		int(summary.get("battery", 0)),
		int(summary.get("batteryMax", 100)),
		int(summary.get("cargo", 0)),
		int(summary.get("cargoCap", 6)),
	]
	var reward_parts: Array[String] = []
	for row in (_last_result.get("rewards", []) as Array):
		if typeof(row) != TYPE_DICTIONARY:
			continue
		var r_key := str((row as Dictionary).get("resource", ""))
		var amt: int = int((row as Dictionary).get("amount", 0))
		reward_parts.append("+%d %s" % [amt, str(RESOURCE_NAMES.get(r_key, r_key))])
	var reward_text := "SALVAGE: " + (", ".join(reward_parts) if not reward_parts.is_empty() else "None")
	if not _newly_unlocked.is_empty():
		reward_text += "\nACHIEVEMENT UNLOCKED: IRON VANGUARD!"
	_summary_rewards.text = reward_text
	_bat_chip.text = "BAT %d/%d" % [int(summary.get("battery", 0)), int(summary.get("batteryMax", 100))]
	_hull_chip.text = "HULL %d/%d" % [int(summary.get("hull", 0)), int(summary.get("hullMax", 100))]
	_cargo_chip.text = "CARGO %d/%d" % [int(summary.get("cargo", 0)), int(summary.get("cargoCap", 6))]


func _on_sidecar_snapshot(snapshot: Dictionary) -> void:
	var hud: Dictionary = snapshot.get("hud", {}) as Dictionary
	var chips: Dictionary = hud.get("chips", {}) as Dictionary
	if chips.has("hud.chip.power"):
		_host_power_cache = int(chips["hud.chip.power"])
	if chips.has("hud.chip.gold"):
		_host_gold_cache = int(chips["hud.chip.gold"])
	if _phase == Phase.GARAGE:
		_segment_label.text = "GARAGE · BUNKER POWER %d · GOLD %d" % [_current_bunker_power(), _current_bunker_gold()]
		_rebuild_garage_cards()
		_refresh_garage_selection()


func _on_sidecar_unavailable(_reason: String) -> void:
	_host_power_cache = -1
	_host_gold_cache = -1


func _on_back_pressed() -> void:
	Last100PresentationJuice.change_scene(SCENE_BUNKER)
