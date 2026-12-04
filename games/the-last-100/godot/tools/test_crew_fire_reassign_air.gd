extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func actor(scene):
 var h=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if h:
  for n in h.get_children():
   if n.get_meta('person_id','')=='ash':return n
 return null
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'}])
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 var water=scene._attach_water_treatment_view()
 var air=scene._attach_ventilation_view()
 var actions=scene.get_node('ScavengeDemo')
 for i in range(5):await process_frame
 Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
 Last100BunkerInhabitants._ensure_supply_watch(scene)
 var filter:CSGBox3D=scene.get_node('BunkerShell/Rooms/room.water-treatment/Props/FilterUnit')
 var original=filter.material
 var baseline=get_processed_tweens().duplicate()
 actions.water_treatment_requested.emit();water._operator.item_selected.emit(1);water._back.pressed.emit()
 check(Last100RunState.water_treatment_state().operatorId=='ash','water assign failed')
 var deadline=Time.get_ticks_msec()+10000
 var reached=false
 while Time.get_ticks_msec()<deadline:
  await process_frame
  var b=actor(scene)
  if b and b.get_meta('job_room').name=='room.water-treatment' and filter.material!=original:
   reached=true;break
 check(reached,'water work/filter not observed')
 var old=actor(scene);var old_ref=weakref(old)
 var tracked=[]
 for tween in get_processed_tweens():
  if not baseline.has(tween):tracked.append(tween)
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
 await create_timer(0.7).timeout
 var paused=actor(scene)
 check(paused!=null and not paused.get_meta('supply_active') and filter.material==original,'fire did not stop filter')
 check(old_ref.get_ref()==null,'old working actor survived fire')
 var valid_old=0
 for tween in tracked:
  if tween.is_valid():valid_old+=1
 check(tracked.size()>0 and valid_old==0,'old route/work tween remains valid')
 actions.water_treatment_requested.emit()
 check(water._screen.visible,'water panel not open')
 water._operator.item_selected.emit(0);water._back.pressed.emit()
 check(not water._screen.visible and Last100RunState.water_treatment_state().operatorId=='','water unstaff/back failed')
 await create_timer(0.7).timeout
 actions.ventilation_requested.emit()
 check(air._screen.visible,'air panel not open')
 air._operator.item_selected.emit(1);air._back.pressed.emit()
 check(not air._screen.visible and Last100RunState.ventilation_state().operatorId=='ash','air assign/back failed')
 await create_timer(0.7).timeout
 var airbody=actor(scene)
 check(airbody.get_meta('person_id')=='ash' and airbody.get_meta('job_room').name=='room.ventilation','wrong air projection')
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=false
 var worktex=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'work')
 deadline=Time.get_ticks_msec()+7000
 var air_work=false
 var filter_changed=false
 while Time.get_ticks_msec()<deadline:
  await process_frame
  if filter.material!=original:filter_changed=true
  var b=actor(scene)
  if b and b.get_meta('job_room').name=='room.ventilation' and b.get_meta('supply_active') and b.get_node('Sprite').texture==worktex:
   air_work=true;break
 check(air_work,'air work not reached')
 await create_timer(1.0).timeout
 if filter.material!=original:filter_changed=true
 check(not filter_changed,'old water filter activated after air reassignment')
 var disk=Last100RunState.load_from_disk()
 check(disk and Last100RunState.water_treatment_state().operatorId=='' and Last100RunState.ventilation_state().operatorId=='ash','persistent IDs incorrect')
 print('RESULT failures=',failures,' water_work=',reached,' old_body_freed=',old_ref.get_ref()==null,' tracked_tweens=',tracked.size(),' valid_old=',valid_old,' air_work=',air_work,' water_filter_reactivated=',filter_changed,' disk=',disk,' air=',Last100RunState.ventilation_state().operatorId,' water=',Last100RunState.water_treatment_state().operatorId,' gate=desktop_manual_mobile')
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
