extends SceneTree

const PREVIEW := "res://scripts/crew_rig_preview.gd"


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	if not ResourceLoader.exists(PREVIEW):
		_fail("The unarmed skeletal preview is not available.")
		return
	var source := load(PREVIEW) as GDScript
	var model: Node3D = source.instantiate_for({"id": "rig-pilot"})
	if model == null:
		_fail("The explicit preview ID must instantiate the unarmed model.")
		return
	if source.instantiate_for({"id": "other-person"}) != null:
		_fail("The preview model must be limited to the requested resident.")
		model.free()
		return
	root.add_child(model)
	await process_frame
	var player := model.find_children("*", "AnimationPlayer", true, false).front() as AnimationPlayer
	var skeleton := model.find_children("*", "Skeleton3D", true, false).front() as Skeleton3D
	if player == null or skeleton == null or player.current_animation != "Idle" or model.find_children("*", "MeshInstance3D", true, false).size() != 1:
		_fail("The preview needs an idle skeletal pose and only the unarmed character mesh.")
		return
	model.play_motion("walk")
	var foot := skeleton.find_bone("Foot.L")
	if foot < 0 or player.current_animation != "Walk":
		_fail("The selected model must start the underlying skeletal walk clip.")
		return
	var other_foot := skeleton.find_bone("Foot.R")
	if other_foot < 0:
		_fail("The skeletal preview must have both feet.")
		return
	await create_timer(0.2).timeout
	player.seek(0.0, true)
	skeleton.force_update_all_bone_transforms()
	var first_position := skeleton.get_bone_global_pose(foot).origin
	var other_position := skeleton.get_bone_global_pose(other_foot).origin
	var moved := 0.0
	for phase in [0.20, 0.40, 0.60, 0.80]:
		player.seek(phase, true)
		skeleton.force_update_all_bone_transforms()
		moved = maxf(moved, first_position.distance_to(skeleton.get_bone_global_pose(foot).origin))
		moved = maxf(moved, other_position.distance_to(skeleton.get_bone_global_pose(other_foot).origin))
	if moved < 0.02 or model.position != Vector3.ZERO:
		_fail("The walk needs joint motion without translating the gameplay actor. Foot moved %.4f, actor is at %s." % [moved, model.position])
		return
	model.play_motion("idle")
	if player.current_animation != "Idle":
		_fail("Stopping must return the rig to an idle loop.")
		return

	var actor := Last100BunkerInhabitants._make_sprite_body({"id": "rig-pilot"}, 0)
	root.add_child(actor)
	var rig := actor.get_node_or_null("CrewRigPreview") as Node3D
	var sprite := actor.get_node("Sprite") as Sprite3D
	if rig == null or sprite.visible:
		_fail("The selected game actor must display the rig in place of its sprite.")
		return
	var game_player := rig.find_children("*", "AnimationPlayer", true, false).front() as AnimationPlayer
	actor.position = Vector3(3.0, 0.1, 2.0)
	await process_frame
	if game_player.current_animation != "Idle":
		_fail("The starting slot placement must not look like a step.")
		return
	actor.position.x += 0.1
	rig._process(0.1)
	if game_player.current_animation != "Walk" or rig.rotation.y <= 0.0:
		_fail("Game movement towards the right must drive walking and turn the model.")
		return
	rig._process(0.1)
	if game_player.current_animation != "Idle":
		_fail("The model must stop walking when the game actor stops moving.")
		return
	var game_skeleton := rig.find_children("*", "Skeleton3D", true, false).front() as Skeleton3D
	var hand := game_skeleton.find_bone("Middle1.R")
	var idle_hand := game_skeleton.get_bone_global_pose(hand).origin
	Last100BunkerInhabitants._set_sprite_pose(sprite, {"id": "rig-pilot"}, "work")
	rig._process(0.1)
	if game_player.current_animation != "Idle":
		_fail("A visual work request without an active post must stay idle.")
		return
	actor.set_meta("supply_active", true)
	Last100BunkerInhabitants._set_sprite_pose(sprite, {"id": "rig-pilot"}, "work")
	rig._process(0.1)
	if game_player.current_animation != "station/Work":
		_fail("The active work phase must start the skeletal station gesture.")
		return
	await create_timer(0.2).timeout
	game_player.seek(0.35, true)
	game_skeleton.force_update_all_bone_transforms()
	var near_hand := game_skeleton.get_bone_global_pose(hand).origin
	var game_foot := game_skeleton.find_bone("Foot.L")
	var planted_foot := game_skeleton.get_bone_global_pose(game_foot).origin
	game_player.seek(0.90, true)
	game_skeleton.force_update_all_bone_transforms()
	var far_hand := game_skeleton.get_bone_global_pose(hand).origin
	if maxf(near_hand.z, far_hand.z) < idle_hand.z + 0.18 or near_hand.distance_to(far_hand) < 0.02:
		_fail("The station gesture must reach forward and move the hand through its work cycle.")
		return
	if planted_foot.distance_to(game_skeleton.get_bone_global_pose(game_foot).origin) > 0.001:
		_fail("Work must keep the stance while the arms move.")
		return
	Last100BunkerInhabitants._set_sprite_pose(sprite, {"id": "rig-pilot"}, "idle")
	rig._process(0.1)
	if game_player.current_animation != "Idle":
		_fail("The rig must return to idle when the station gesture ends.")
		return
	var ordinary := Last100BunkerInhabitants._make_sprite_body({"id": "other-person"}, 1)
	if ordinary.has_node("CrewRigPreview") or not ordinary.get_node("Sprite").visible:
		_fail("Other game actors must retain their normal sprite.")
		ordinary.free()
		return
	ordinary.free()
	var paused := Last100BunkerInhabitants._make_sprite_body({"id": "rig-pilot"}, 1, {}, true)
	root.add_child(paused)
	var paused_rig := paused.get_node("CrewRigPreview")
	var paused_player := paused_rig.find_children("*", "AnimationPlayer", true, false).front() as AnimationPlayer
	paused.set_meta("supply_active", true)
	Last100BunkerInhabitants._set_sprite_pose(paused.get_node("Sprite"), {"id": "rig-pilot"}, "work")
	paused.position.x += 0.1
	paused_rig._process(0.1)
	if paused_player.is_playing():
		_fail("The rig must stay posed while the host is paused.")
		return
	print("PASS unarmed rig, idle/walk/work switching, planted work stance and host pause")
	quit(0)


func _fail(message: String) -> void:
	push_error(message)
	quit(1)
