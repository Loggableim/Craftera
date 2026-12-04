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
		for sample in range(41):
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
					if hand_bones.has(bone): hand_weight += weight
				var body_point := actor.to_local(skeleton.to_global(point))
				_grow(bounds, "whole", body_point)
				if foot_weight > 0.1:
					_grow(bounds, "feet", body_point)
					foot_count += 1
				if hand_weight > 0.1:
					_grow(bounds, "hands", body_point)
					hand_count += 1
		print("CLIP ",clip," duration=",duration," samples=41 vertices=",vertices.size()," foot_samples=",foot_count," hand_samples=",hand_count)
		for key in ["whole", "feet", "hands"]:
			if not bounds.has(key):
				push_error("Missing " + key + " samples"); quit(1); return
			print("ENVELOPE ",clip," ",key," ",bounds[key])
	print("LIMIT CPU 4-weight skin samples only; no interpolation extrema, collision, occlusion, or rendered/driver verification")
	actor.queue_free()
	quit(0)
