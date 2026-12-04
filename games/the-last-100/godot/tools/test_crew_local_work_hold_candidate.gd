extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v: failures.append(msg);push_error(msg)
func actor(scene):
 var h=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if h:
  for n in h.get_children():
   if n.get_meta('person_id','')=='ash':return n
 return null
func foot_error(sprite:Sprite3D)->float:
 var v:Vector2=Last100BunkerInhabitants._sprite_foot_offset(sprite)
 var xy=Vector2(v.x*sprite.scale.x,v.y*sprite.scale.y).rotated(sprite.rotation.z)*sprite.pixel_size
 return (Vector2(sprite.position.x,sprite.position.y)+xy).length()
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 for phase in ['approach','work','return']:
  Last100RunState.reset()
  Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'}])
  var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
  root.add_child(scene)
  var water=scene._attach_water_treatment_view()
  var actions=scene.get_node('ScavengeDemo')
  for i in range(5):await process_frame
  Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
  Last100BunkerInhabitants._ensure_supply_watch(scene)
  var filter: CSGBox3D=scene.get_node('BunkerShell/Rooms/room.water-treatment/Props/FilterUnit')
  var original=filter.material
  actions.water_treatment_requested.emit()
  water._operator.item_selected.emit(1)
  water._back.pressed.emit()
  check(Last100RunState.water_treatment_state().operatorId=='ash','water assignment not saved')
  var deadline=Time.get_ticks_msec()+11000
  var home:Vector3=Vector3.ZERO
  var arrived=false
  var saw_work=false
  var prev_x=0.0
  var found=false
  while Time.get_ticks_msec()<deadline:
   await process_frame
   var b=actor(scene)
   if b==null or b.get_meta('job_room').name!='room.water-treatment':continue
   home=b.get_meta('home_pos')
   var sprite:Sprite3D=b.get_node('Sprite')
   if not arrived and b.position.distance_to(home)<0.02:arrived=true;prev_x=b.position.x
   if not arrived:continue
   var working=sprite.texture==Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'work')
   if working:saw_work=true
   var select=(phase=='approach' and not saw_work and b.position.x>home.x+0.08) or (phase=='work' and working and filter.material!=original) or (phase=='return' and saw_work and not working and b.position.x<prev_x-0.0001 and b.position.x>home.x+0.01)
   prev_x=b.position.x
   if select:found=true;break
  if not found: check(false,'phase not observed: '+phase);scene.queue_free();continue
  var live=actor(scene)
  var sprite:Sprite3D=live.get_node('Sprite')
  var pre:Vector3=live.global_position
  var pre_foot=foot_error(sprite)
  var machine_was_active=filter.material!=original
  var old=weakref(live)
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
  var last:Vector3=pre
  deadline=Time.get_ticks_msec()+2000
  while is_instance_valid(live) and live.is_inside_tree() and Time.get_ticks_msec()<deadline:
   last=live.global_position
   await process_frame
  var paused=actor(scene)
  var paused_pos:Vector3=paused.global_position
  await create_timer(0.3).timeout
  var idle_sprite:Sprite3D=paused.get_node('Sprite')
  check(not bool(paused.get_meta('supply_active')),'pause active '+phase)
  check(paused.global_position.distance_to(paused_pos)<0.001,'pause moves '+phase)
  check(filter.material==original,'filter failed to reset '+phase)
  check(old.get_ref()==null,'old actor not freed '+phase)
  check(foot_error(idle_sprite)<0.0001,'idle foot offset incorrect '+phase)
  print('PHASE ',phase,' pre=',pre,' last=',last,' pause=',paused_pos,' delta=',paused_pos.distance_to(last),' pre_foot=',pre_foot,' pause_foot=',foot_error(idle_sprite),' work_texture=',sprite.texture.resource_path if is_instance_valid(sprite) else '<freed>',' machine_active_before=',machine_was_active,' machine_reset=',filter.material==original)
  # Isolated candidate only: restore the sampled interrupted position.
  var home_world:Vector3=(paused.get_parent() as Node3D).to_global(paused.get_meta('home_pos'))
  paused.global_position=last
  await create_timer(0.2).timeout
  check(paused.global_position.distance_to(last)<0.001,'candidate hold moves '+phase)
  check(foot_error(idle_sprite)<0.0001,'candidate hold foot offset '+phase)
  check(filter.material==original,'candidate hold filter reset '+phase)
  var naive=await _candidate(scene,last,home_world,false)
  var corrected=await _candidate(scene,last,home_world,true)
  print('HOLD_CANDIDATE ',phase,' held=',paused.global_position,' home=',home_world,' idle_foot=',foot_error(idle_sprite),' filter_reset=',filter.material==original,' naive_work=',naive,' explicit_work=',corrected,' naive_drift=',naive.x-(home_world.x+0.25),' corrected_error=',corrected.x-(home_world.x+0.25))
  check(absf(corrected.x-(home_world.x+0.25))<0.03,'original home not preserved '+phase)
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=false
  await create_timer(0.7).timeout
  var resumed=actor(scene)
  var resume_start:Vector3=resumed.global_position
  await create_timer(0.25).timeout
  print('RESUME ',phase,' start=',resume_start,' after=',resumed.global_position,' job=',resumed.get_meta('job_room').name)
  check(resumed.get_meta('job_room').name=='room.water-treatment','resume wrong target '+phase)
  if phase=='work':
   actions.water_treatment_requested.emit();water._operator.item_selected.emit(0);water._back.pressed.emit()
   await create_timer(0.7).timeout
   var air=scene._attach_ventilation_view()
   actions.ventilation_requested.emit();air._operator.item_selected.emit(1);air._back.pressed.emit()
   await create_timer(0.7).timeout
   var changed=actor(scene)
   print('RETARGET state_air=',Last100RunState.ventilation_state().operatorId,' water=',Last100RunState.water_treatment_state().operatorId,' room=',changed.get_meta('job_room').name,' pos=',changed.global_position)
   check(changed.get_meta('job_room').name=='room.ventilation','retarget wrong')
  scene.queue_free();for i in range(3):await process_frame
 print('RESULT failures=',failures,' gate=desktop_manual_mobile')
 quit(1 if not failures.is_empty() else 0)

func _candidate(scene,interrupted:Vector3,home:Vector3,explicit:bool)->Vector3:
 var shell=scene.get_node('BunkerShell')
 var rooms=shell.get_node('Rooms')
 var room=rooms.get_node('room.water-treatment')
 var person={'id':'candidate','displayName':'Candidate','roleTag':'scavenge'}
 var body=Last100BunkerInhabitants._make_sprite_body(person,0)
 shell.add_child(body)
 body.global_position=interrupted
 if explicit:
  var tw=body.create_tween()
  tw.tween_property(body,'global_position',home,0.3)
  await tw.finished
 Last100BunkerInhabitants._play_job_beat(scene,rooms,room,body,person)
 var deadline=Time.get_ticks_msec()+2500
 var texture=Last100BewohnerPortrait.texture_for(person,'work')
 while body.get_node('Sprite').texture!=texture and Time.get_ticks_msec()<deadline:await process_frame
 var point:Vector3=body.global_position
 body.queue_free()
 await process_frame
 return point
