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
 var old_ref=weakref(moving)
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
 var last_live:Vector3=moving.global_position
 var deadline=Time.get_ticks_msec()+2000
 while is_instance_valid(moving) and moving.is_inside_tree() and Time.get_ticks_msec()<deadline:
  last_live=moving.global_position
  await process_frame
 var paused=_body(scene)
 var pause_pos:Vector3=paused.global_position
 var pause_delta=pause_pos.distance_to(last_live)
 check(pause_delta<0.05,'RED pause teleported '+str(pause_delta))
 check(absf(pause_pos.y-0.14)<0.001,'pause lost gallery height')
 check(not bool(paused.get_meta('supply_active')),'burning water must pause')
 await create_timer(1.5).timeout
 var idle_texture=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'idle')
 check(paused.get_node('Sprite').texture==idle_texture,'paused body must not enter work')
 check(paused.global_position.distance_to(pause_pos)<0.001,'paused body moved')
 check(old_ref.get_ref()==null,'old actor survived')
 print('FIRE_RED last_live=',last_live,' paused=',pause_pos,' delta=',pause_delta,' active=',paused.get_meta('supply_active'),' idle=',paused.get_node('Sprite').texture==idle_texture,' old_freed=',old_ref.get_ref()==null)
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=false
 var paused_ref=weakref(paused)
 deadline=Time.get_ticks_msec()+2000
 while paused_ref.get_ref()!=null and paused.is_inside_tree() and Time.get_ticks_msec()<deadline: await process_frame
 var resumed=_body(scene)
 var resume_start:Vector3=resumed.global_position
 await create_timer(0.3).timeout
 var resume_end:Vector3=resumed.global_position
 check(resume_start.distance_to(pause_pos)<0.05,'resume start jumped')
 check(resume_end.x<resume_start.x-0.01,'RED resume failed to continue to water')
 check(absf(resume_end.y-0.14)<0.001,'resume lost gallery height')
 print('RESUME_RED start=',resume_start,' end=',resume_end,' active=',resumed.get_meta('supply_active'))
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
 await create_timer(0.7).timeout
 actions.water_treatment_requested.emit()
 water._operator.item_selected.emit(0)
 water._back.pressed.emit()
 await create_timer(0.7).timeout
 actions.ventilation_requested.emit()
 air._operator.item_selected.emit(1)
 air._back.pressed.emit()
 await create_timer(0.7).timeout
 var changed=_body(scene)
 check(Last100RunState.water_treatment_state().operatorId=='' and Last100RunState.ventilation_state().operatorId=='ash','changed assignment did not persist')
 check(changed.get_meta('job_room').name=='room.ventilation','changed target wrong')
 check(absf(changed.global_position.y-0.14)<0.001,'changed target lost floor')
 print('CHANGED air=',Last100RunState.ventilation_state().operatorId,' water=',Last100RunState.water_treatment_state().operatorId,' room=',changed.get_meta('job_room').name,' pos=',changed.global_position)
 print('RESULT failures=',failures,' host_epoch=not_applicable_to_offline')
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
