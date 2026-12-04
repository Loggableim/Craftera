extends Node3D

const MODEL_PATH := "res://assets/characters/quaternius/crew-worker.glb"
const PREVIEW_FLAG := "--crew-rig-preview="
const WALK_THRESHOLD := 0.08
const REFERENCE_WALK_SPEED := 1.2
const WORK_CLIP := &"station/Work"
const STANDING_LIFT_MM := [11]
# Minimum visible foot surface, sampled at 41 evenly spaced Walk phases.
const WALK_LIFT_MM := [
	18, 13, 8, 11, 16, 23, 37, 42, 42, 42, 42, 43, 44, 39,
	19, 13, 13, 15, 16, 18, 17, 14, 15, 17, 20, 30, 36, 40,
	41, 43, 47, 50, 46, 23, 17, 18, 18, 18, 18, 18, 18,
]
const WORK_LIMBS := [
	["UpperArm.L", "LowerArm.L"], ["LowerArm.L", "Middle1.L"],
	["UpperArm.R", "LowerArm.R"], ["LowerArm.R", "Middle1.R"],
]

var _player: AnimationPlayer
var _skeleton: Skeleton3D
var _mesh: MeshInstance3D
var _previous_actor_position := Vector3.ZERO
var _actor: Node3D
var _model_origin := Vector3.ZERO
var _frozen := false
var _station_work := false


static func instantiate_for(person: Dictionary) -> Node3D:
	var id: Variant = person.get("id")
	if not OS.is_debug_build() or not id is String or id.is_empty() or not OS.get_cmdline_user_args().has(PREVIEW_FLAG + id):
		return null
	var source := load(MODEL_PATH) as PackedScene if ResourceLoader.exists(MODEL_PATH) else null
	var model: Node
	if source:
		model = source.instantiate()
	elif FileAccess.file_exists(MODEL_PATH):
		var gltf := GLTFDocument.new()
		var state := GLTFState.new()
		if gltf.append_from_buffer(FileAccess.get_file_as_bytes(MODEL_PATH), MODEL_PATH.get_base_dir(), state) == OK:
			model = gltf.generate_scene(state)
	if model == null:
		return null

	var model_players := model.find_children("*", "AnimationPlayer", true, false)
	var model_meshes := model.find_children("*", "MeshInstance3D", true, false)
	var model_skeletons := model.find_children("*", "Skeleton3D", true, false)
	if model_players.size() != 1 or model_meshes.size() != 1 or model_skeletons.size() != 1:
		model.free()
		return null
	var player := model_players[0] as AnimationPlayer
	if not player.has_animation("Idle") or not player.has_animation("Walk"):
		model.free()
		return null

	var rig := new()
	rig.name = "CrewRigPreview"
	rig._player = player
	rig._mesh = model_meshes[0]
	rig._skeleton = model_skeletons[0]
	rig.add_child(model)
	return rig


func _ready() -> void:
	_actor = get_parent() as Node3D
	set_process(false)
	var model_root := _player.get_node(_player.root_node) as Node3D
	_model_origin = model_root.position
	_prepare_locomotion()
	play_motion("idle")
	_player.advance(0.0)
	_build_work_clip()
	if _frozen:
		_player.pause()
	elif _actor:
		call_deferred("_begin_tracking")


func _begin_tracking() -> void:
	# The bunker sets the slot position after adding the actor to the tree.
	_previous_actor_position = _actor.position
	set_process(true)


func _process(delta: float) -> void:
	if not _actor or _frozen or delta <= 0.0:
		return
	var position_now := _actor.position
	var displacement := position_now - _previous_actor_position
	_previous_actor_position = position_now
	displacement.y = 0.0
	var speed := displacement.length() / delta
	if speed < WALK_THRESHOLD:
		_player.speed_scale = 1.0
		play_motion("work" if _station_work else "idle")
		return
	var direction := atan2(displacement.x, displacement.z)
	rotation.y = lerp_angle(rotation.y, direction, minf(delta * 12.0, 1.0))
	_player.speed_scale = clampf(speed / REFERENCE_WALK_SPEED, 0.5, 1.35)
	play_motion("walk")


func play_motion(motion: String) -> void:
	var clip := &"Walk" if motion == "walk" else &"Idle"
	if motion == "work" and _player.has_animation(WORK_CLIP):
		clip = WORK_CLIP
	if _player.current_animation != clip:
		_player.play(clip, 0.12)


func set_station_phase(pose: String, has_active_post: bool) -> void:
	_station_work = pose == "work" and has_active_post and not _frozen


func _prepare_locomotion() -> void:
	var original := _player.get_animation_library(&"")
	var local := AnimationLibrary.new()
	for name in original.get_animation_list():
		var clip := original.get_animation(name).duplicate() as Animation
		if name == &"Walk" or name == &"Idle":
			clip.loop_mode = Animation.LOOP_LINEAR
			_add_ground_lift(clip, WALK_LIFT_MM if name == &"Walk" else STANDING_LIFT_MM)
		local.add_animation(name, clip)
	_player.remove_animation_library(&"")
	_player.add_animation_library(&"", local)


func _add_ground_lift(clip: Animation, lift_mm: Array) -> void:
	var track := clip.add_track(Animation.TYPE_POSITION_3D)
	clip.track_set_path(track, NodePath("."))
	var intervals := maxi(1, lift_mm.size() - 1)
	for index in range(lift_mm.size()):
		var phase := clip.length * float(index) / float(intervals)
		var offset := float(lift_mm[index]) * 0.001
		clip.position_track_insert_key(track, phase, _model_origin + Vector3.UP * offset)


func _build_work_clip() -> void:
	var limb_joints: Array[int] = []
	var limb_ends: Array[int] = []
	for limb in WORK_LIMBS:
		var joint := _skeleton.find_bone(limb[0])
		var end := _skeleton.find_bone(limb[1])
		if joint < 0 or end < 0:
			return
		limb_joints.append(joint)
		limb_ends.append(end)
	_skeleton.force_update_all_bone_transforms()
	var player_root := _player.get_node(_player.root_node)
	var skeleton_path := player_root.get_path_to(_skeleton)
	var work := Animation.new()
	work.length = 1.2
	work.loop_mode = Animation.LOOP_LINEAR
	var rotation_tracks: Array[int] = []
	var base_rotations: Array[Quaternion] = []
	# Keep the sampled standing pose for the rest of the body.
	for bone in range(_skeleton.get_bone_count()):
		var target := NodePath("%s:%s" % [skeleton_path, _skeleton.get_bone_name(bone)])
		var position_track := work.add_track(Animation.TYPE_POSITION_3D)
		work.track_set_path(position_track, target)
		work.position_track_insert_key(position_track, 0.0, _skeleton.get_bone_pose_position(bone))
		var rotation_track := work.add_track(Animation.TYPE_ROTATION_3D)
		work.track_set_path(rotation_track, target)
		var base := _skeleton.get_bone_pose_rotation(bone)
		rotation_tracks.append(rotation_track)
		base_rotations.append(base)
		if not limb_joints.has(bone):
			work.rotation_track_insert_key(rotation_track, 0.0, base)
	var effort: Array[float] = [0.0, 1.0, 0.0, -1.0, 0.0]
	for step in range(effort.size()):
		for joint in limb_joints:
			_skeleton.set_bone_pose_rotation(joint, base_rotations[joint])
		var time := work.length * float(step) / float(effort.size() - 1)
		for index in range(limb_joints.size()):
			var side := 1.0 if index < 2 else -1.0
			var pressure := effort[step] * side
			var direction := Vector3(side * 0.24, -0.65 + pressure * 0.20, 0.68) if index % 2 == 0 else Vector3(-side * 0.13, -0.15 + pressure * 0.15, 0.95)
			var joint := limb_joints[index]
			var turn := _aim_limb(joint, limb_ends[index], direction)
			work.rotation_track_insert_key(rotation_tracks[joint], time, turn)
			_skeleton.set_bone_pose_rotation(joint, turn)
	for joint in limb_joints:
		_skeleton.set_bone_pose_rotation(joint, base_rotations[joint])
	_skeleton.force_update_all_bone_transforms()
	_add_ground_lift(work, STANDING_LIFT_MM)
	var library := AnimationLibrary.new()
	library.add_animation(&"Work", work)
	_player.add_animation_library(&"station", library)


func _aim_limb(joint: int, endpoint: int, direction: Vector3) -> Quaternion:
	_skeleton.force_update_all_bone_transforms()
	var start := _skeleton.get_bone_global_pose(joint).origin
	var end := _skeleton.get_bone_global_pose(endpoint).origin
	var parent := _skeleton.get_bone_parent(joint)
	var parent_turn := _skeleton.get_bone_global_pose(parent).basis.orthonormalized().get_rotation_quaternion()
	var aim := Quaternion((end - start).normalized(), direction.normalized())
	return (parent_turn.inverse() * aim * parent_turn * _skeleton.get_bone_pose_rotation(joint)).normalized()


func freeze_at_start(frozen: bool) -> void:
	_frozen = frozen


func screen_bounds(camera: Camera3D) -> Rect2:
	var box := _mesh.get_aabb()
	var bounds := Rect2(camera.unproject_position(_mesh.to_global(box.position)), Vector2.ZERO)
	for corner in range(1, 8):
		bounds = bounds.expand(camera.unproject_position(_mesh.to_global(box.get_endpoint(corner))))
	return bounds
