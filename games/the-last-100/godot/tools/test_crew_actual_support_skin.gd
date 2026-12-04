extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var actor := Last100BunkerInhabitants._make_sprite_body({'id':'gallery-rig','roleTag':'repair'},0)
 root.add_child(actor)
 await process_frame
 var rig = actor.get_node_or_null('CrewRigPreview')
 if rig == null: push_error('missing rig flag'); quit(1); return
 rig.set_process(false)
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
 print('METHOD four-weight CPU skin; Foot.L/R weight > 0.1; samples=',verts.size(),' selected=',groups[0].size(),',',groups[1].size(),' floor relative actor pivot; tolerance +/-0.02')
 for scale_factor in [1.08]:
  actor.scale = Vector3.ONE * scale_factor
  for clip in ['Idle','Walk','station/Work']:
   player.stop()
   player.play(clip,0.0)
   player.pause()
   var length = player.get_animation(clip).length
   var low = [INF,INF]
   var high = [-INF,-INF]
   var min_low = INF
   var max_low = -INF
   var under = 0
   var hovering = 0
   var other_above = 0
   var max_step = 0.0
   var last = NAN
   for sample in range(81):
    player.seek(length * sample / 80.0,true)
    var result = _feet(actor,skel,skin,verts,bones,weights,groups)
    for side in range(2):
     low[side] = minf(low[side],result[side])
     high[side] = maxf(high[side],result[side])
    var bottom = minf(result[0],result[1])
    min_low = minf(min_low,bottom)
    max_low = maxf(max_low,bottom)
    if bottom < -0.02: under += 1
    if bottom > 0.02: hovering += 1
    if maxf(result[0],result[1]) > 0.02: other_above += 1
    if not is_nan(last): max_step = maxf(max_step,absf(bottom-last))
    last = bottom
   print('POSE scale=',scale_factor,' clip=',clip,' left_y=',low[0],'..',high[0],' right_y=',low[1],'..',high[1],' lowest=',min_low,'..',max_low,' under_-0.02=',under,' both_above_0.02=',hovering,' either_above_0.02=',other_above,' max_sample_step=',max_step,' duration=',length)
  player.play('Idle',0.0)
  player.seek(0.35,true)
  player.play('Walk',0.12)
  var lo = INF
  var hi = -INF
  var last = NAN
  var jump = 0.0
  for sample in range(13):
   player.advance(0.01 if sample > 0 else 0.0)
   var result = _feet(actor,skel,skin,verts,bones,weights,groups)
   var bottom = minf(result[0],result[1])
   lo=minf(lo,bottom); hi=maxf(hi,bottom)
   if not is_nan(last): jump=maxf(jump,absf(bottom-last))
   last=bottom
   print('BLEND scale=',scale_factor,' t=',sample*0.01,' left=',result[0],' right=',result[1],' model_y=',player.get_node(player.root_node).position.y)
  print('BLEND_SUM scale=',scale_factor,' lowest=',lo,'..',hi,' max_step=',jump)
 print('LIMIT weighted foot groups include non-sole vertices; discrete samples, no rendered deformation or contact/collision; no second compensation')
 actor.queue_free()
 quit()
func _feet(actor,skel,skin,verts,bones,weights,groups):
 skel.force_update_all_bone_transforms()
 var matrices = []
 for bind in range(skin.get_bind_count()):
  var bone = skin.get_bind_bone(bind)
  if bone < 0: bone = skel.find_bone(skin.get_bind_name(bind))
  matrices.append(skel.get_bone_global_pose(bone) * skin.get_bind_pose(bind))
 var out = [INF,INF]
 for side in range(2):
  for i in groups[side]:
   var point = Vector3.ZERO
   for k in range(4):
    var w = weights[i*4+k]
    if w > 0.0: point += (matrices[bones[i*4+k]] * verts[i]) * w
   var y = skel.to_global(point).y - actor.global_position.y
   out[side] = minf(out[side],y)
 return out
