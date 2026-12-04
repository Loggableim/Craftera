extends SceneTree
var failures=[]
func _initialize(): call_deferred('_run')
func check(ok:bool,msg:String):
 if not ok: failures.append(msg);push_error(msg)
func _body(scene):
 var h=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if h:
  for n in h.get_children():
   if n.get_meta('person_id','')=='ash':return n
 return null
func _trace(scene,mark):
 var body=_body(scene)
 if body:
  var sprite: Sprite3D=body.get_node('Sprite')
  print('TRACE ',mark,' position=',body.global_position,' texture=',sprite.texture.resource_path,' active=',body.get_meta('supply_active',false))
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('profile must be empty');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'},{'id':'mira','displayName':'Mira','roleTag':'repair'}])
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 var air=scene._attach_ventilation_view()
 var water=scene._attach_water_treatment_view()
 var actions=scene.get_node('ScavengeDemo')
 for i in range(5): await process_frame
 Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
 Last100BunkerInhabitants._ensure_supply_watch(scene)
 actions.ventilation_requested.emit()
 check(air._screen.visible,'air panel must open')
 air._operator.item_selected.emit(1)
 check(Last100RunState.ventilation_state().operatorId=='ash','air selection not persisted')
 _trace(scene,'air_before_back')
 air._back.pressed.emit()
 _trace(scene,'air_after_back')
 check(not air._screen.visible,'air back must close')
 await create_timer(0.7).timeout
 var before=_body(scene)
 check(before!=null and before.get_meta('job_room').name=='room.ventilation','air projection incorrect')
 print('AIR state=',Last100RunState.ventilation_state().operatorId,' body=',before.global_position,' active=',before.get_meta('supply_active'))
 actions.ventilation_requested.emit()
 air._operator.item_selected.emit(0)
 check(Last100RunState.ventilation_state().operatorId=='','unstaffed not persisted')
 _trace(scene,'unstaffed_before_back')
 air._back.pressed.emit()
 _trace(scene,'unstaffed_after_back')
 check(not air._screen.visible,'air back after unstaffed')
 await create_timer(0.7).timeout
 var idle=_body(scene)
 var idle_pos:Vector3=idle.global_position
 await create_timer(0.25).timeout
 print('UNSTAFFED state=',Last100RunState.ventilation_state().operatorId,' room=',idle.get_meta('job_room').name,' delta=',idle.global_position.distance_to(idle_pos),' active=',idle.get_meta('supply_active'))
 check(not bool(idle.get_meta('supply_active')),'unstaffed marked active')
 check(idle.global_position.distance_to(idle_pos)<0.001,'unstaffed body moved')
 actions.water_treatment_requested.emit()
 check(water._screen.visible,'water panel must open')
 water._operator.item_selected.emit(1)
 check(Last100RunState.water_treatment_state().operatorId=='ash' and Last100RunState.ventilation_state().operatorId=='','water saved without duplicate assignment')
 _trace(scene,'water_before_back')
 water._back.pressed.emit()
 _trace(scene,'water_after_back')
 check(not water._screen.visible,'water back must close')
 await create_timer(0.55).timeout
 var moving=_body(scene)
 var start:Vector3=moving.global_position
 await create_timer(0.3).timeout
 var end:Vector3=moving.global_position
 print('WATER state=',Last100RunState.water_treatment_state().operatorId,' room=',moving.get_meta('job_room').name,' start=',start,' end=',end,' active=',moving.get_meta('supply_active'))
 check(moving.get_meta('job_room').name=='room.water-treatment','water projection wrong')
 check(end.x<start.x-0.01,'water path not moving')
 var work_texture=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'work')
 var idle_texture=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'idle')
 var walk_texture=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'walk')
 print('POSE_PATHS idle=',idle_texture.resource_path,' walk=',walk_texture.resource_path,' work=',work_texture.resource_path)
 var clock_start=Time.get_ticks_msec()
 var arrival=-1.0
 var work_at=-1.0
 while Time.get_ticks_msec()-clock_start<5500:
  await process_frame
  var t=(Time.get_ticks_msec()-clock_start)/1000.0
  var b=_body(scene)
  var home:Vector3=b.get_meta('home_pos')
  if arrival<0 and b.position.distance_to(home)<0.02:
   arrival=t
   _trace(scene,'water_arrival')
  if b.get_node('Sprite').texture==work_texture:
   work_at=t
   _trace(scene,'water_work')
   break
 check(arrival>=0,'water target was not reached')
 check(work_at>=0,'water work texture not reached')
 print('TIMING after_sample arrival=',arrival,' work=',work_at)
 var reloaded=Last100RunState.load_from_disk()
 check(reloaded and Last100RunState.water_treatment_state().operatorId=='ash' and Last100RunState.ventilation_state().operatorId=='','reload must preserve exclusive water assignment')
 print('DISK_RELOAD ok=',reloaded,' water=',Last100RunState.water_treatment_state().operatorId,' air=',Last100RunState.ventilation_state().operatorId)
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
 await create_timer(0.7).timeout
 var paused=_body(scene)
 var paused_pos:Vector3=paused.global_position
 await create_timer(0.3).timeout
 print('PAUSED state=',Last100RunState.water_treatment_state().operatorId,' active=',paused.get_meta('supply_active'),' start=',paused_pos,' end=',paused.global_position)
 check(not bool(paused.get_meta('supply_active')),'burning water must pause')
 check(paused.global_position.distance_to(paused_pos)<0.001,'paused body must stop')
 print('RESULT failures=',failures,' save=',Last100RunState.SAVE_PATH)
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
