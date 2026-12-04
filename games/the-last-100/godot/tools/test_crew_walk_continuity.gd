extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func _run():
 var root3=Node3D.new();root.add_child(root3)
 var room=Node3D.new();root3.add_child(room)
 for role in ['scavenge','repair','grow']:
  var p={'id':'same-'+role,'roleTag':role,'archetype':'generalist'}
  var actor=Last100BunkerInhabitants._make_sprite_body(p,0);root3.add_child(actor)
  var sprite:Sprite3D=actor.get_node('Sprite')
  var start:Vector3=actor.position
  Last100BunkerInhabitants._walk_to_slot(root3,root3,room,actor,p,start+Vector3(0.1,0,0))
  var tween:Tween=sprite.get_meta('crew_walk_frames')
  await create_timer(0.23).timeout
  var first=sprite.texture
  await create_timer(0.24).timeout
  var now:Tween=sprite.get_meta('crew_walk_frames')
  var frames=Last100BewohnerPortrait.walk_frames_for(p)
  check(tween==now and tween.is_valid(),'walk phase restarted '+role)
  check(frames.has(first) and frames.has(sprite.texture) and first!=sprite.texture,'second frame lost at transition '+role)
  print('CONTINUITY ',role,' same_tween=',tween==now,' original_valid=',tween.is_valid(),' first=',frames.find(first),' later=',frames.find(sprite.texture))
  if role=='scavenge':
   var filter=CSGBox3D.new();root3.add_child(filter)
   var original=StandardMaterial3D.new();filter.material=original
   var machine=preload('res://scripts/water_machine_beat.gd').new();root3.add_child(machine);machine.configure(filter);machine.bind(actor)
   actor.set_meta('water_machine_beat',machine)
   machine.phase(actor,true)
   check(filter.material!=original,'water fixture not active')
   Last100BunkerInhabitants._set_sprite_pose(sprite,p,'walk')
   check(sprite.get_meta('crew_walk_frames')==tween and filter.material==original,'idempotent walk skipped water reset')
   machine.queue_free();filter.queue_free()
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'work')
  check(not tween.is_valid(),'work must stop old tween '+role)
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'walk')
  var next:Tween=sprite.get_meta('crew_walk_frames')
  check(next!=tween and next.is_running(),'work to walk must start fresh '+role)
  next.pause()
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'walk')
  var unpaused:Tween=sprite.get_meta('crew_walk_frames')
  check(unpaused!=next and unpaused.is_running(),'non-running tween must rebind '+role)
  var other=p.duplicate(true);other['roleTag']='repair' if role!='repair' else 'grow'
  Last100BunkerInhabitants._set_sprite_pose(sprite,other,'walk')
  var switched:Tween=sprite.get_meta('crew_walk_frames')
  check(switched!=unpaused and switched.is_running(),'family change must rebind '+role)
  var changed_id=other.duplicate(true);changed_id['id']='other-person'
  Last100BunkerInhabitants._set_sprite_pose(sprite,changed_id,'walk')
  check(sprite.get_meta('crew_walk_frames')!=switched,'identity change must rebind '+role)
  actor.queue_free();await process_frame
 print('RESULT failures=',failures)
 root3.queue_free();quit(1 if not failures.is_empty() else 0)
