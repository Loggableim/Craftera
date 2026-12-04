extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 Engine.max_fps=60
 var scene = (load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell = scene.get_node('BunkerShell')
 var old = shell.get_node_or_null('InhabitantBodies')
 if old: old.queue_free()
 var actor = Last100BunkerInhabitants._make_sprite_body({'id':'gallery-rig','displayName':'Probe','roleTag':'scavenge'},0)
 shell.add_child(actor)
 actor.position = Vector3(-4.25,0.14,3.57)
 await process_frame
 var rig = actor.get_node_or_null('CrewRigPreview')
 if rig == null: push_error('missing preview flag'); quit(1); return
 var skel: Skeleton3D = rig.find_children('*','Skeleton3D',true,false)[0]
 var mesh: MeshInstance3D = rig.find_children('*','MeshInstance3D',true,false)[0]
 var skin = mesh.skin
 var arr = mesh.mesh.surface_get_arrays(0)
 var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
 var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
 var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
 var ids = [skel.find_bone('Foot.L'),skel.find_bone('Foot.R')]
 var feet = []
 for i in range(verts.size()):
  var sum = 0.0
  for k in range(4):
   if ids.has(skin.get_bind_bone(bones[4*i+k])): sum += weights[4*i+k]
  if sum > 0.1: feet.append(i)
 var gal = shell.get_node('CrewGalleryLower') as CSGBox3D
 var galbox: AABB = gal.global_transform * AABB(-gal.size/2,gal.size)
 var rail = shell.get_node('CorridorRail') as CSGBox3D
 var railbox: AABB = rail.global_transform * AABB(-rail.size/2,rail.size)
 var person = {'id':'gallery-rig','displayName':'Probe','roleTag':'scavenge'}
 var sprite: Sprite3D = actor.get_node('Sprite')
 var paths = [Last100BewohnerPortrait.path_for(person,'idle'),Last100BewohnerPortrait.path_for(person,'walk'),Last100BewohnerPortrait.path_for(person,'work')]
 var events = {'old_work':0,'new_work':0,'work_position':Vector3.ZERO}
 Last100BunkerInhabitants._set_sprite_pose(sprite,person,'walk')
 var target = Vector3(-12.25,0.14,3.57)
 var start_time = Time.get_ticks_usec()
 var tween = actor.create_tween()
 tween.tween_property(actor,'position',target,3.2)
 tween.tween_callback(func(): events.old_work += 1; Last100BunkerInhabitants._set_sprite_pose(sprite,person,'work'))
 await create_timer(0.55).timeout
 var before: Vector3 = actor.position
 tween.kill()
 var old_valid = tween.is_valid()
 var replacement = actor.create_tween()
 target = Vector3(-10.75,0.14,3.57)
 var duration = actor.position.distance_to(target)/2.5
 replacement.tween_property(actor,'position',target,duration)
 replacement.tween_callback(func(): events.new_work += 1; events.work_position=actor.position; Last100BunkerInhabitants._set_sprite_pose(sprite,person,'work'))
 var continuity = actor.position.distance_to(before)
 var any_overlap = old_valid and replacement.is_valid()
 var env = {}
 var frame = 0
 while replacement.is_running():
  await process_frame
  frame += 1
  if frame % 8 == 0:
   var sample = _sample(skel,skin,verts,bones,weights,feet)
   for key in ['body','feet']:
    if env.has(key): env[key] = (env[key] as AABB).merge(sample[key])
    else: env[key] = sample[key]
 var elapsed = (Time.get_ticks_usec()-start_time)/1000000.0
 print('ROUTE id=',actor.get_meta('person_id'),' initial=(-4.25,.14,3.57) retarget_at=',before,' target=',target,' duration_retarget=',duration,' elapsed=',elapsed,' final=',actor.position,' old_valid=',old_valid,' conflict=',any_overlap,' continuity_error=',continuity,' sample_count=',frame/8)
 print('POSE idle=',paths[0],' walk=',paths[1],' work=',paths[2],' idle_equals_walk=',paths[0] == paths[1],' events=',events,' work_at_target=',events.work_position.distance_to(target)<0.001)
 print('GEOMETRY gallery=',galbox,' rail=',railbox,' body_envelope=',env.get('body'),' foot_envelope=',env.get('feet'),' body_rail_aabb_overlap=',(env.get('body') as AABB).intersects(railbox))
 print('LIMIT CPU four-weight skin sampled every 8 frames, per-route aggregate AABB conservative; no collisions against non-box props, no exact continuous swept mesh, no route through floors')
 scene.queue_free(); quit()
func _sample(skel,skin,verts,bones,weights,feet):
 skel.force_update_all_bone_transforms()
 var mats = []
 for b in range(skin.get_bind_count()):
  var bone = skin.get_bind_bone(b)
  if bone < 0: bone=skel.find_bone(skin.get_bind_name(b))
  mats.append(skel.get_bone_global_pose(bone)*skin.get_bind_pose(b))
 var out = {}
 for i in range(verts.size()):
  var p = Vector3.ZERO
  for k in range(4):
   var w = weights[i*4+k]
   if w>0.0: p += (mats[bones[i*4+k]]*verts[i])*w
  p=skel.to_global(p)
  if out.has('body'): out.body=(out.body as AABB).expand(p)
  else: out.body=AABB(p,Vector3.ZERO)
  if feet.has(i):
   if out.has('feet'): out.feet=(out.feet as AABB).expand(p)
   else: out.feet=AABB(p,Vector3.ZERO)
 return out
