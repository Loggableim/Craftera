extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 var roster = [{'id':'probe','displayName':'Probe','roleTag':'scavenge'}]
 Last100RunState.set_crew_roster(roster)
 var scene = (load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var rig: Node3D = scene.get_node('CameraRig')
 rig.set_process(false); rig.rotation_degrees=Vector3(-4,5,0); rig.position.y=7.5
 var camera: Camera3D = rig.get_node('Camera3D'); camera.size=19.5
 var from_job = {'probe':{'room':'room.ventilation','label':'Air','active':true}}
 var to_job = {'probe':{'room':'room.water-treatment','label':'Water','active':true}}
 for size in [Vector2i(800,360),Vector2i(960,540),Vector2i(2392,1080)]:
  root.size=size
  for frame in range(5): await process_frame
  Last100BunkerInhabitants._clear_bodies(scene)
  Last100BunkerInhabitants._render_crew(scene,roster,from_job,true)
  for i in range(3): await process_frame
  var holder = scene.get_node('BunkerShell/InhabitantBodies')
  var old: Node3D = holder.get_child(0)
  var start: Vector3 = old.global_position
  Last100BunkerInhabitants._render_crew(scene,roster,to_job,true)
  var actor: Node3D = scene.get_node('BunkerShell/InhabitantBodies').get_child(0)
  var target: Vector3 = (actor.get_parent() as Node3D).to_global(actor.get_meta("home_pos"))
  var id_ok = actor.get_meta('person_id') == 'probe'
  var strip = scene.get_node('InhabitantStrip')
  for i in range(3): await process_frame
  var panel: Rect2 = strip.find_child('InhabitantPanel',true,false).get_global_rect()
  var overlaps=0
  var points=[]
  for step in range(21):
   actor.global_position=start.lerp(target,float(step)/20.0)
   Last100BunkerInhabitants._fit_mobile_strip(scene)
   var sprite = actor.get_node('Sprite') as Sprite3D
   var label = actor.get_node('Name') as Label3D
   var font: Font = label.font if label.font else ThemeDB.fallback_font
   var ls=font.get_multiline_string_size(label.text,HORIZONTAL_ALIGNMENT_CENTER,-1,label.font_size)+Vector2.ONE*float(label.outline_size*2)
   var lb = _rect(camera,label,ls*label.pixel_size)
   var sb = _rect(camera,sprite,Vector2(sprite.texture.get_size())*sprite.pixel_size)
   panel = strip.find_child('InhabitantPanel',true,false).get_global_rect()
   if lb.intersects(panel) or sb.intersects(panel): overlaps+=1; points.append(step)
  print('ROUTE size=',size,' path_length=',start.distance_to(target),' same_id=',id_ok,' start=',start,' target=',target)
  print('PROTOTYPE_PANEL size=',size,' panel=',panel,' overlaps=',overlaps,' steps=',points)
 scene.queue_free(); quit()
func _rect(camera,item,size):
 var result=Rect2(); var first=true
 var scale: Vector3 = item.global_basis.get_scale()
 for x in [-size.x*0.5,size.x*0.5]:
  for y in [-size.y*0.5,size.y*0.5]:
   var v: Vector3 = item.global_position+camera.global_basis.x*x*scale.x+camera.global_basis.y*y*scale.y
   var p: Vector2 = camera.unproject_position(v)
   if first: result=Rect2(p,Vector2.ZERO); first=false
   else: result=result.expand(p)
 return result
