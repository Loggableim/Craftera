extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v: failures.append(msg);push_error(msg)
func actor(scene,id):
 var h=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if h:
  for n in h.get_children():
   if n.get_meta('person_id','')==id:return n
 return null
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 for candidate in [false,true]:
  Last100RunState.reset()
  # Freeze fixture resource baseline before asynchronous desktop fallback seeding.
  Last100RunState.survival_chips_seeded=true
  Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'},{'id':'mira','displayName':'Mira','roleTag':'repair'}])
  var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
  root.add_child(scene)
  var water=scene._attach_water_treatment_view()
  var actions=scene.get_node('ScavengeDemo')
  for i in range(5):await process_frame
  Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
  Last100BunkerInhabitants._ensure_supply_watch(scene)
  var filter:CSGBox3D=scene.get_node('BunkerShell/Rooms/room.water-treatment/Props/FilterUnit')
  var original=filter.material
  var chips_before:Dictionary=Last100RunState.get_survival_chips().duplicate(true)
  actions.water_treatment_requested.emit();water._operator.item_selected.emit(1);water._back.pressed.emit()
  var deadline=Time.get_ticks_msec()+10000
  var found=false
  while Time.get_ticks_msec()<deadline:
   await process_frame
   var b=actor(scene,'ash')
   if b and b.get_meta('job_room').name=='room.water-treatment' and filter.material!=original:
    found=true;break
  check(found,'Ash did not reach actual water work')
  var chips_at_work:Dictionary=Last100RunState.get_survival_chips().duplicate(true)
  var live=actor(scene,'ash')
  var old=weakref(live)
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
  var last:Vector3=live.global_position
  deadline=Time.get_ticks_msec()+2000
  while is_instance_valid(live) and live.is_inside_tree() and Time.get_ticks_msec()<deadline:
   last=live.global_position;await process_frame
  var paused=actor(scene,'ash')
  var original_pause:Vector3=paused.global_position
  if candidate: paused.global_position=last
  var held:Vector3=paused.global_position
  await create_timer(0.2).timeout
  check(filter.material==original and old.get_ref()==null,'filter or old body not cleared')
  check(not paused.get_meta('supply_active') and paused.global_position.distance_to(held)<0.001,'pause not stable')
  actions.water_treatment_requested.emit()
  var fire_text:String=water._readiness.text
  water._operator.item_selected.emit(0)
  check(Last100RunState.water_treatment_state().operatorId=='','unassign failed')
  var chips_unstaffed:Dictionary=Last100RunState.get_survival_chips().duplicate(true)
  water._back.pressed.emit()
  check(not water._screen.visible,'first back failed')
  await create_timer(0.7).timeout
  actions.water_treatment_requested.emit()
  water._operator.item_selected.emit(2)
  check(Last100RunState.water_treatment_state().operatorId=='mira','Mira assign failed')
  var assigned_text:String=water._readiness.text
  water._back.pressed.emit()
  check(not water._screen.visible,'second back failed')
  await create_timer(0.7).timeout
  var mira=actor(scene,'mira');var ash=actor(scene,'ash')
  check(mira!=null and mira.get_meta('job_room').name=='room.water-treatment' and not mira.get_meta('supply_active'),'Mira blocked projection')
  check(not ash.get_meta('supply_active'),'Ash retained water activity')
  check(filter.material==original,'fire filter not reset')
  var chips_after:Dictionary=Last100RunState.get_survival_chips().duplicate(true)
  check(chips_at_work==chips_unstaffed and chips_unstaffed==chips_after,'operator reassignment altered resources')
  var saved=Last100RunState.load_from_disk()
  check(saved and Last100RunState.water_treatment_state().operatorId=='mira','Mira assignment did not survive load')
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=false
  deadline=Time.get_ticks_msec()+7000
  var mira_work=false
  while Time.get_ticks_msec()<deadline:
   await process_frame
   var b=actor(scene,'mira')
   if b and b.get_meta('supply_active') and filter.material!=original:
    mira_work=true;break
  check(mira_work,'Mira never activated filter after fire')
  print('CASE candidate=',candidate,' interrupted=',last,' projected=',original_pause,' held=',held,' fire_text=',fire_text,' assigned_text=',assigned_text,' chips_before=',chips_before,' chips_at_work=',chips_at_work,' chips_unstaffed=',chips_unstaffed,' chips_after=',chips_after,' persisted=',saved,' water=',Last100RunState.water_treatment_state().operatorId,' ash_active=',actor(scene,'ash').get_meta('supply_active'),' mira_work=',mira_work,' filter_reset_before_resume=',true)
  scene.queue_free();for i in range(3):await process_frame
 print('RESULT failures=',failures,' candidate_manual_position_only=true gate=desktop_manual_mobile')
 quit(1 if not failures.is_empty() else 0)
