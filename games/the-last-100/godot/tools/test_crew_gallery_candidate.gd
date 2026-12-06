extends SceneTree

# CPU reconstruction of the existing four-weight linear skin at sampled clip
# times; no RendererServer mesh readback and no collision-body claim.
func _initialize() -> void:
	call_deferred("_run")

func _grow(bounds: Dictionary, key: String, point: Vector3) -> void:
	if not bounds.has(key):
		bounds[key] = AABB(point, Vector3.ZERO)
	else:
		bounds[key] = (bounds[key] as AABB).expand(point)

func _run() -> void:
	var actor := Last100BunkerInhabitants._make_sprite_body({"id":"gallery-rig", "roleTag":"repair"}, 0)
	root.add_child(actor)
	await process_frame
	var rig := actor.get_node_or_null("CrewRigPreview") as Node3D
	if rig == null:
		push_error("Use -- --crew-rig-preview=gallery-rig")
		quit(1)
		return
	rig.set_process(false)
	var player := rig.find_children("*", "AnimationPlayer", true, false).front() as AnimationPlayer
	var skeleton := rig.find_children("*", "Skeleton3D", true, false).front() as Skeleton3D
	var mesh := rig.find_children("*", "MeshInstance3D", true, false).front() as MeshInstance3D
	var skin := mesh.skin
	if skin == null or mesh.mesh.get_surface_count() != 1:
		push_error("Expected a single skinned surface")
		quit(1)
		return
	var arrays := mesh.mesh.surface_get_arrays(0)
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arrays[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arrays[Mesh.ARRAY_WEIGHTS]
	if bones.size() != vertices.size() * 4 or weights.size() != bones.size():
		push_error("Expected four skin weights per vertex")
		quit(1)
		return
	var foot_bones := [skeleton.find_bone("Foot.L"), skeleton.find_bone("Foot.R")]
	var hand_bones: Array[int] = []
	for i in range(skeleton.get_bone_count()):
		var name := str(skeleton.get_bone_name(i))
		if name.begins_with("Middle") or name.begins_with("Index") or name.begins_with("Pinky") or name.begins_with("Thumb"):
			hand_bones.append(i)
	if foot_bones.has(-1) or hand_bones.is_empty():
		push_error("Expected foot and hand bones")
		quit(1)
		return
	for clip in [&"Idle", &"Walk", &"station/Work"]:
		if not player.has_animation(clip):
			push_error("Missing animation " + str(clip)); quit(1); return
		player.play(clip, 0.0)
		player.pause()
		var duration := player.get_animation(clip).length
		var bounds := {}
		var foot_count := 0
		var hand_count := 0
		var world_bounds := {}
		var max_lift := 0.0
		var uncompensated_min_y := INF
		var samples_outside_current := 0
		var samples_outside_hypothetical := 0
		var previous_lift := -1.0
		var first_lift := 0.0
		var max_lift_jump := 0.0
		var min_lift := INF
		var min_corrected := INF
		var max_corrected := -INF
		var other_high := 0
		var both_high := 0
		var rail_lower_hits := 0
		var rail_upper_hits := 0
		for sample in range(41):
			var feet_points: Array[Vector3] = []
			var foot_left_y := INF
			var foot_right_y := INF
			var hands_points: Array[Vector3] = []
			player.seek(duration * float(sample) / 40.0, true)
			skeleton.force_update_all_bone_transforms()
			var matrices: Array[Transform3D] = []
			for bind in range(skin.get_bind_count()):
				var bone := skin.get_bind_bone(bind)
				if bone < 0: bone = skeleton.find_bone(skin.get_bind_name(bind))
				if bone < 0:
					push_error("Unmapped skin bind"); quit(1); return
				matrices.append(skeleton.get_bone_global_pose(bone) * skin.get_bind_pose(bind))
			for i in range(vertices.size()):
				var point := Vector3.ZERO
				var foot_weight := 0.0
				var foot_left_weight := 0.0
				var foot_right_weight := 0.0
				var hand_weight := 0.0
				for k in range(4):
					var weight: float = weights[4 * i + k]
					if weight <= 0.0: continue
					var bind: int = bones[4 * i + k]
					if bind < 0 or bind >= matrices.size():
						push_error("Invalid skin bind"); quit(1); return
					point += (matrices[bind] * vertices[i]) * weight
					var bone := skin.get_bind_bone(bind)
					if foot_bones.has(bone): foot_weight += weight
					if bone == foot_bones[0]: foot_left_weight += weight
					if bone == foot_bones[1]: foot_right_weight += weight
					if hand_bones.has(bone): hand_weight += weight
				var body_point := actor.to_local(skeleton.to_global(point))
				if foot_left_weight > 0.1: foot_left_y = minf(foot_left_y, body_point.y * 1.08)
				if foot_right_weight > 0.1: foot_right_y = minf(foot_right_y, body_point.y * 1.08)
				_grow(bounds, "whole", body_point)
				if foot_weight > 0.1:
					_grow(bounds, "feet", body_point)
					foot_count += 1
					feet_points.append(body_point)
				if hand_weight > 0.1:
					_grow(bounds, "hands", body_point)
					hand_count += 1
					hands_points.append(body_point)
			var frame_min_y := INF
			for point in feet_points:
				frame_min_y = minf(frame_min_y, point.y * 1.08)
			uncompensated_min_y = minf(uncompensated_min_y, frame_min_y)
			if is_inf(foot_left_y) or is_inf(foot_right_y):
				push_error("Missing individual foot group"); quit(1); return
			var lift := maxf(0.0, -frame_min_y)
			max_lift = maxf(max_lift, lift)
			min_lift = minf(min_lift, lift)
			if sample == 0: first_lift = lift
			if previous_lift >= 0.0: max_lift_jump = maxf(max_lift_jump, absf(lift - previous_lift))
			previous_lift = lift
			var corrected_left := foot_left_y + lift
			var corrected_right := foot_right_y + lift
			var corrected_min := minf(corrected_left, corrected_right)
			min_corrected = minf(min_corrected, corrected_min)
			max_corrected = maxf(max_corrected, corrected_min)
			if maxf(corrected_left, corrected_right) > 0.02: other_high += 1
			if corrected_left > 0.02 and corrected_right > 0.02: both_high += 1
			print("LIFT_FRAME ",clip," n=",sample," lift=",lift," left=",corrected_left," right=",corrected_right," lowest=",corrected_min)
			var frame_outside_current := false
			var frame_outside_hypothetical := false
			for degrees in range(0, 360, 15):
				var angle := deg_to_rad(float(degrees))
				for point in feet_points:
					var rotated := (point * 1.08).rotated(Vector3.UP, angle)
					rotated.z += 3.58
					_grow(world_bounds, "feet_all_yaw", rotated)
					if degrees == 0: _grow(world_bounds, "feet_yaw0", rotated)
					if degrees == 90 or degrees == 270: _grow(world_bounds, "feet_yaw90", rotated)
					if rotated.z > 4.02 or rotated.z < 2.90: frame_outside_current = true
					if rotated.z > 4.24 or rotated.z < 2.90: frame_outside_hypothetical = true
				var hand_box := AABB()
				var hand_first := true
				for point in hands_points:
					var rotated := (point * 1.08).rotated(Vector3.UP, angle)
					rotated.z += 3.58
					rotated.y += lift
					_grow(world_bounds, "hands_all_yaw", rotated)
					if hand_first:
						hand_box = AABB(rotated, Vector3.ZERO)
						hand_first = false
					else:
						hand_box = hand_box.expand(rotated)
				if hand_box.intersects(AABB(Vector3(-10, 0.52, 4.51), Vector3(20, 0.08, 0.08))): rail_lower_hits += 1
				if hand_box.intersects(AABB(Vector3(-10, 0.47, 4.51), Vector3(20, 0.08, 0.08))): rail_upper_hits += 1
			if frame_outside_current: samples_outside_current += 1
			if frame_outside_hypothetical: samples_outside_hypothetical += 1
		print("CLIP ",clip," duration=",duration," samples=41 vertices=",vertices.size()," foot_samples=",foot_count," hand_samples=",hand_count)
		for key in ["whole", "feet", "hands"]:
			if not bounds.has(key):
				push_error("Missing " + key + " samples"); quit(1); return
			print("ENVELOPE ",clip," ",key," ",bounds[key])
		for key in ["feet_yaw0", "feet_yaw90", "feet_all_yaw", "hands_all_yaw"]:
			print("CANDIDATE ",clip," ",key," ",world_bounds[key])
		max_lift_jump = maxf(max_lift_jump, absf(previous_lift - first_lift))
		print("FLOOR ",clip," uncorrectedMinY=",uncompensated_min_y," minLift=",min_lift," maxLift=",max_lift," maxFrameJumpInclLoop=",max_lift_jump," residualLowestMin=",min_corrected," residualLowestMax=",max_corrected," otherFootAbove002Frames=",other_high," bothFeetAbove002Frames=",both_high," lowerRailHandAabbHits=",rail_lower_hits," upperRailHandAabbHits=",rail_upper_hits," framesOutsideCurrent=",samples_outside_current," framesOutsideHypothetical=",samples_outside_hypothetical," /41 scale=1.08 yawStep=15")
	print("LIMIT candidate z=3.58; current gallery 2.90..4.02; hypothetical 2.90..4.24; mathematical per-frame lift applied to reported foot minima and hand boxes, not to actual actor; CPU skin/41 clip samples/24 yaw samples; no actual animation extrema, boot-specific isolation, collision, occlusion, or rendered verification")
	actor.queue_free()
	quit(0)
