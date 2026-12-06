extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func quad(camera:Camera3D,item:Node3D,local_rect:Rect2,angle:float)->Rect2:
 var out=Rect2();var first=true;var scale=item.global_basis.get_scale()
 for x in [local_rect.position.x,local_rect.end.x]:
  for y in [local_rect.position.y,local_rect.end.y]:
   var p=Vector2(x,y).rotated(angle)
   var point=camera.unproject_position(item.global_position+camera.global_basis.x*p.x*scale.x+camera.global_basis.y*p.y*scale.y)
   if first:out=Rect2(point,Vector2.ZERO);first=false
   else:out=out.expand(point)
 return out
func _run():
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
 root.content_scale_size=Vector2i(1280,720)
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate();root.add_child(scene)
 for i in range(5):await process_frame
 var rig:Node3D=scene.get_node('CameraRig');rig.set_process(false);rig.rotation_degrees=Vector3(-4,5,0);rig.position.y=7.5
 var camera:Camera3D=rig.get_node('Camera3D');camera.size=19.5
 var p={'id':'crew-01','displayName':'Person01','roleTag':'scavenge','archetype':'generalist'}
 var jobs={'crew-01':{'room':'room.water-treatment','label':'Water','active':true}}
 for dimensions in [Vector2i(800,360),Vector2i(2392,1080),Vector2i(960,540)]:
  root.size=dimensions
  Last100BunkerInhabitants._clear_bodies(scene)
  Last100BunkerInhabitants._apply_dormitory_bodies(scene,[p],jobs,true)
  var body:Node3D=scene.get_node('BunkerShell/InhabitantBodies').get_child(0)
  body.process_mode=Node.PROCESS_MODE_DISABLED
  body.position=body.get_meta('home_pos')
  var sprite:Sprite3D=body.get_node('Sprite')
  var label:Label3D=body.get_node('Name')
  for pose in ['walk','work']:
   for angle in [-0.16,0.16]:
    body.scale=Vector3.ONE * (1.08 if pose=='work' else 1.0)
    Last100BunkerInhabitants._set_sprite_pose(sprite,p,pose)
    Last100BunkerInhabitants._set_sprite_lean(sprite,angle)
    var font:Font=label.font if label.font else ThemeDB.fallback_font
    var ls=font.get_multiline_string_size(label.text,HORIZONTAL_ALIGNMENT_CENTER,-1,label.font_size)+Vector2.ONE*float(label.outline_size*2)
    var lb=quad(camera,label,Rect2(-ls*label.pixel_size*0.5,ls*label.pixel_size),0.0)
    var ts:Vector2=sprite.texture.get_size();var img=sprite.texture.get_image()
    if img.is_compressed():img.decompress()
    var used:Rect2i=img.get_used_rect()
    var full=quad(camera,sprite,Rect2(-ts*sprite.pixel_size*0.5,ts*sprite.pixel_size),sprite.rotation.z)
    var amin=Vector2(used.position.x-ts.x*0.5,ts.y*0.5-used.end.y)*sprite.pixel_size
    var alpha=quad(camera,sprite,Rect2(amin,Vector2(used.size)*sprite.pixel_size),sprite.rotation.z)
    var old_texture=sprite.texture
    sprite.texture=Last100BewohnerPortrait.texture_for(p,pose);Last100BunkerInhabitants._set_sprite_lean(sprite,angle)
    var revert=quad(camera,sprite,Rect2(-ts*sprite.pixel_size*0.5,ts*sprite.pixel_size),angle)
    var anchor=Last100BunkerInhabitants._sprite_foot_offset(sprite)
    var foot=(anchor*sprite.pixel_size).rotated(sprite.rotation.z)+Vector2(sprite.position.x,sprite.position.y)
    if lb.intersects(full) or lb.intersects(alpha) or foot.length()>0.0001:failures.append([dimensions,pose,angle,lb.intersection(full),foot])
    print('PILOT_BOUNDS size=',dimensions,' pose=',pose,' angle=',angle,' label=',lb,' full=',full,' alpha=',alpha,' full_overlap=',lb.intersection(full),' alpha_overlap=',lb.intersection(alpha),' legacy_equal=',revert.is_equal_approx(full),' texture_equal=',sprite.texture==old_texture,' texture=',ts,' alpha_rect=',used)
 print('RESULT failures=',failures)
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
