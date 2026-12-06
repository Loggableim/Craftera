extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell=scene.get_node('BunkerShell')
 var camera_rig: Node3D=scene.get_node('CameraRig')
 camera_rig.set_process(false); camera_rig.rotation_degrees=Vector3(-4,5,0); camera_rig.position.y=7.5
 var camera: Camera3D=camera_rig.get_node('Camera3D'); camera.size=19.5
 var person={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var body=Last100BunkerInhabitants._make_sprite_body(person,0)
 shell.add_child(body)
 var sprite: Sprite3D=body.get_node('Sprite')
 var gal: CSGBox3D=shell.get_node('CrewGalleryLower')
 var gallery: AABB=gal.global_transform * AABB(-gal.size/2,gal.size)
 var env={}
 var collisions={}
 var rooms=shell.get_node('Rooms')
 for name in ['room.ventilation','room.water-treatment']:
  for wallname in ['LeftWall','RightWall','FrontLip','DoorFrameL','DoorFrameR','DoorHeader']:
   var wall: CSGBox3D=rooms.get_node(name+'/Shell/'+wallname)
   collisions[name+'/'+wallname]=wall.global_transform * AABB(-wall.size/2,wall.size)
 var hits={}
 for pose in ['idle','walk','work']:
  Last100BunkerInhabitants._set_sprite_pose(sprite,person,pose)
  var img=sprite.texture.get_image()
  if img.is_compressed(): img.decompress()
  var used: Rect2i=img.get_used_rect()
  var size: Vector2=sprite.texture.get_size()
  for angle in [-0.16,0.0,0.16]:
   Last100BunkerInhabitants._set_sprite_lean(sprite,angle)
   for step in range(21):
    body.position=Vector3(lerpf(-4.25,-9.25,step/20.0),0.14,3.2)
    var box=AABB(); var first=true
    for x in [float(used.position.x),float(used.end.x)]:
     for y in [float(used.position.y),float(used.end.y)]:
      var xy=Vector2(x-size.x*0.5,size.y*0.5-y).rotated(angle)*sprite.pixel_size
      var p: Vector3=sprite.global_position+camera.global_basis.x*xy.x+camera.global_basis.y*xy.y
      if first: box=AABB(p,Vector3.ZERO); first=false
      else: box=box.expand(p)
    if env.has(pose): env[pose]=(env[pose] as AABB).merge(box)
    else: env[pose]=box
    for key in collisions:
     if box.intersects(collisions[key]): hits[key]=int(hits.get(key,0))+1
   var offset=Last100BunkerInhabitants._sprite_foot_offset(sprite)
   var foot: Vector2=(offset* sprite.pixel_size).rotated(angle)
   var contact: Vector3=sprite.global_position+camera.global_basis.x*foot.x+camera.global_basis.y*foot.y
   print('CONTACT pose=',pose,' angle=',angle,' point=',contact,' gallery_y=',gallery.end.y,' y_delta=',contact.y-gallery.end.y,' z=',contact.z)
 print('GALLERY ',gallery,' ENVELOPES ',env,' WALL_AABB_HITS ',hits)
 print('LIMIT opaque texture used-rect billboard conservative AABB vs listed boxes only, 21 positions and 3 lean angles; no texture-pixel mesh, exact occlusion, other props or dynamic people')
 scene.queue_free(); quit()
