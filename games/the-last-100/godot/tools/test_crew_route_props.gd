extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(8): await process_frame
 var shell=scene.get_node('BunkerShell')
 var swept=AABB(Vector3(-9.81,0.049,3.13),Vector3(6.32,1.31,0.17))
 var hits=[]; var near=[]; var checked=0; var unsupported=[]
 for n in shell.find_children('*','Node3D',true,false):
  if not n.is_visible_in_tree() or str(n.get_path()).contains('InhabitantBodies'): continue
  var box=AABB(); var ok=true
  if n is CSGBox3D: box=AABB(-n.size/2,n.size)
  elif n is CSGCylinder3D: box=AABB(Vector3(-n.radius,-n.height/2,-n.radius),Vector3(2*n.radius,n.height,2*n.radius))
  elif n is CSGSphere3D: box=AABB(-Vector3.ONE*n.radius,Vector3.ONE*n.radius*2.0)
  elif n is MeshInstance3D and n.mesh: box=n.get_aabb()
  else: ok=false
  if not ok: continue
  checked+=1
  var world: AABB=n.global_transform*box
  if world.intersects(swept): hits.append({'path':str(scene.get_path_to(n)),'box':world})
  if world.position.x < -3.49 and world.end.x > -9.81 and world.end.z > 2.7 and world.position.z < 3.5 and world.end.y > 0.1 and world.position.y < 1.4: near.append({'path':str(scene.get_path_to(n)),'box':world})
 print('PROPS swept=',swept,' checked=',checked,' hits=',hits,' near=',near)
 print('LIMIT AABB overlaps conservative; individual opaque pixels not yet tested; CSG combined geometry may differ; visible box/cylinder/sphere/mesh only')
 scene.queue_free(); quit()
