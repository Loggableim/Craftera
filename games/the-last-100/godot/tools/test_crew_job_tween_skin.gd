extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 Engine.max_fps = 60
 var holder := Node3D.new()
 root.add_child(holder)
 var room := Node3D.new()
 root.add_child(room)
 var actor := Last100BunkerInhabitants._make_sprite_body({'id':'gallery-rig','roleTag':'repair'},0)
 holder.add_child(actor)
 actor.set_meta('supply_active', true)
 await process_frame
 var rig = actor.get_node_or_null('CrewRigPreview')
 if rig == null: push_error('missing rig'); quit(1); return
 var player: AnimationPlayer = rig.find_children('*','AnimationPlayer',true,false)[0]
 var skel: Skeleton3D = rig.find_children('*','Skeleton3D',true,false)[0]
 var mesh: MeshInstance3D = rig.find_children('*','MeshInstance3D',true,false)[0]
 var skin = mesh.skin
 var a = mesh.mesh.surface_get_arrays(0)
 var verts: PackedVector3Array = a[Mesh.ARRAY_VERTEX]
 var bones: PackedInt32Array = a[Mesh.ARRAY_BONES]
 var weights: PackedFloat32Array = a[Mesh.ARRAY_WEIGHTS]
 var groups = [[],[]]
 var ids = [skel.find_bone('Foot.L'),skel.find_bone('Foot.R')]
 for i in range(verts.size()):
  var sums = [0.0,0.0]
  for k in range(4):
   var b = skin.get_bind_bone(bones[4*i+k])
   for side in range(2):
    if b == ids[side]: sums[side] += weights[4*i+k]
  for side in range(2):
   if sums[side] > 0.1: groups[side].append(i)
 var person = {'id':'gallery-rig','roleTag':'repair'}
 Last100BunkerInhabitants._play_job_beat(root,room,room,actor,person)
 var origin: Vector3 = actor.global_position
 var start = Time.get_ticks_usec()
 var last_t = 0.0
 var last_clip = ''
 var prev_side = -1
 var prev_point = Vector3.ZERO
 var prev_id = -1
 var slip_by_clip = {}
 var prev_frame = {}
 var peak_frame = {}
 var sum_slip = 0.0
 var max_step = 0.0
 var n_slip = 0
 var counts = {}
 var max_x = -INF
 var work_scale = 1.0
 while true:
  await process_frame
  var t = (Time.get_ticks_usec() - start) / 1000000.0
  var clip = str(player.current_animation)
  counts[clip] = int(counts.get(clip,0)) + 1
  max_x = maxf(max_x,actor.global_position.x-origin.x)
  work_scale = maxf(work_scale,actor.scale.x)
  var feet = _feet(skel,skin,verts,bones,weights,groups)
  var side = 0 if feet[0][0].y <= feet[1][0].y else 1
  var point: Vector3 = feet[side][0]
  if prev_side == side and point.y-origin.y < 0.02 and prev_point.y-origin.y < 0.02:
   var tracked: Vector3 = feet[side][2][prev_id]
   var slip = Vector2(tracked.x-prev_point.x,tracked.z-prev_point.z).length()
   slip_by_clip[clip] = float(slip_by_clip.get(clip,0.0)) + slip
   sum_slip += slip
   if slip > max_step:
    max_step = slip
    peak_frame = {"slip":slip,"from":prev_frame,"to":{"t":t,"root":actor.global_position.x-origin.x,"clip":clip,"cliptime":player.current_animation_position,"side":side,"vertex":prev_id,"point":tracked,"yaw":rig.rotation.y}}
   n_slip += 1
  prev_frame = {"t":t,"root":actor.global_position.x-origin.x,"clip":clip,"cliptime":player.current_animation_position,"side":side,"vertex":feet[side][1],"point":point,"yaw":rig.rotation.y}
  prev_side = side
  prev_point = point
  prev_id = feet[side][1]
  if clip != last_clip or t-last_t >= 0.12:
   print('FRAME t=',t,' root_x=',actor.global_position.x-origin.x,' scale=',actor.scale.x,' yaw=',rig.rotation.y,' clip=',clip,' cliptime=',player.current_animation_position,' speedscale=',player.speed_scale,' left=',feet[0][0],' right=',feet[1][0],' lower=',side)
   last_clip = clip
   last_t = t
  if t > 2.35: break
 print('RESULT max_root_x=',max_x,' max_scale=',work_scale,' slip_steps=',n_slip,' accumulated=',sum_slip,' mean=',sum_slip/maxi(n_slip,1),' max_step=',max_step,' clips=',counts,' slip_by_clip=',slip_by_clip)
 print('PEAK ',peak_frame)
 print('LIMIT lowest world vertex per foot group >0.1, same vertex across each sample pair, reselects between pairs; same lowest side and y<0.02 for consecutive frames is proxy, not verified planted sole; sum includes work pulse and orientation, samples depend actual fps')
 holder.queue_free(); room.queue_free(); quit()
func _feet(skel,skin,verts,bones,weights,groups):
 skel.force_update_all_bone_transforms()
 var matrices = []
 for bind in range(skin.get_bind_count()):
  var bone = skin.get_bind_bone(bind)
  if bone < 0: bone = skel.find_bone(skin.get_bind_name(bind))
  matrices.append(skel.get_bone_global_pose(bone) * skin.get_bind_pose(bind))
 var out = [[Vector3(0,INF,0),-1,{}],[Vector3(0,INF,0),-1,{}]]
 for side in range(2):
  for i in groups[side]:
   var point = Vector3.ZERO
   for k in range(4):
    var w = weights[i*4+k]
    if w > 0.0: point += (matrices[bones[i*4+k]] * verts[i]) * w
   point = skel.to_global(point)
   out[side][2][i] = point
   if point.y < out[side][0].y: out[side][0] = point; out[side][1] = i
 return out
