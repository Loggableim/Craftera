extends SceneTree
var failures=[]
func _initialize(): call_deferred('_run')
func check(ok:bool,what:String):
 if not ok: failures.append(what); push_error(what)
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell=scene.get_node('BunkerShell')
 var p={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var roster=[p]
 var air={'probe':{'room':'room.ventilation','label':'Air','active':true}}
 var water={'probe':{'room':'room.water-treatment','label':'Water','active':true}}
 Last100BunkerInhabitants._render_crew(scene,roster,air,true)
 await create_timer(0.2).timeout
 var before=shell.get_node('InhabitantBodies').get_child(0)
 var pos: Vector3=before.global_position
 Last100BunkerInhabitants._render_crew(scene,roster,water,true)
 var moving=shell.get_node('InhabitantBodies').get_child(0)
 var filter: Sprite3D=scene.get_node('BunkerShell/Rooms/room.water-treatment/Props/ForegroundFilter')
 var filter_x=filter.global_position.x
 var water_target: Vector3=moving.get_meta('home_pos')
 water_target=(moving.get_parent() as Node3D).to_global(water_target)
 check(pos.x > filter_x and water_target.x < filter_x,'air-to-water route must cross behind the filter')
 check(filter.global_position.z > moving.global_position.z,'filter must stand between gallery actor and camera')
 check(moving.global_position.distance_to(pos)<0.001,'cross-bay start must not jump')
 await create_timer(0.35).timeout
 var moving_sprite: Sprite3D=moving.get_node('Sprite')
 var allowed_walk=Last100BewohnerPortrait.walk_frames_for(p)
 check(moving_sprite.texture==Last100BewohnerPortrait.texture_for(p,'walk') or allowed_walk.has(moving_sprite.texture),'early work during outbound route')
 var moving_ref=weakref(moving)
 var moving_pos: Vector3=moving.global_position
 check(moving_pos.x < pos.x-0.01,'moves towards water')
 Last100BunkerInhabitants._render_crew(scene,roster,air,true)
 var returning=shell.get_node('InhabitantBodies').get_child(0)
 check(returning.global_position.distance_to(moving_pos)<0.001,'retarget jumps')
 check(returning.get_meta('person_id')=='probe','id changed')
 var retarget_pos: Vector3=returning.global_position
 await create_timer(0.2).timeout
 check(returning.global_position.x > retarget_pos.x,'retarget must reverse')
 var sprite: Sprite3D=returning.get_node('Sprite')
 var begin=Time.get_ticks_msec()
 var first_work=-1.0
 var first_work_x=0.0
 var target: Vector3=returning.get_meta('home_pos')
 while Time.get_ticks_msec()-begin < 2400:
  await process_frame
  var elapsed=(Time.get_ticks_msec()-begin)/1000.0
  if sprite.texture==Last100BewohnerPortrait.texture_for(p,'work') and first_work<0:
   first_work=elapsed
   first_work_x=returning.position.x
 check(moving_ref.get_ref()==null,'outbound body not freed')
 check(first_work>=1.15,'work began before return and local beat could finish')
 check(absf(first_work_x-(target.x+0.25))<0.08,'work started outside final job-beat destination')
 print('WORK first_seconds=',first_work,' first_x=',first_work_x,' target=',target,' old_body_freed=',moving_ref.get_ref()==null)
 check(returning.get_meta('job_room').name=='room.ventilation','stale job callback')
 check(returning.global_position.x > -5.0,'old water tween resumed')
 var final_pos: Vector3=returning.global_position
 scene.set_meta('confirmed_host_snapshot',{'defense':{'bunkerId':'b'},'sessionEpoch':'epoch-1'})
 Last100BunkerInhabitants._render_crew(scene,roster,air,true)
 scene.set_meta('confirmed_host_snapshot',{'defense':{'bunkerId':'b'},'sessionEpoch':'epoch-2'})
 Last100BunkerInhabitants._render_crew(scene,roster,water,true)
 var restored=shell.get_node('InhabitantBodies').get_child(0)
 check(restored.global_position.x < -8.0,'epoch change must use immediate fallback')
 scene.remove_meta('confirmed_host_snapshot')
 Last100BunkerBayState.apply_bay_progress(scene,['room.hydroponics'])
 Last100BunkerInhabitants._render_crew(scene,roster,water,true)
 var before_floor=shell.get_node('InhabitantBodies').get_child(0).global_position
 var food={'probe':{'room':'room.hydroponics','label':'Food','active':true}}
 Last100BunkerInhabitants._render_crew(scene,roster,food,true)
 var after_floor=shell.get_node('InhabitantBodies').get_child(0)
 check(absf(after_floor.global_position.y-before_floor.y-5.2)<0.001,'crossfloor should retain immediate fallback')
 print('CROSSFLOOR from=',before_floor,' to=',after_floor.global_position)
 var duplicates=[p,p.duplicate(true)]
 Last100BunkerInhabitants._render_crew(scene,duplicates,water,true)
 var duplicate=shell.get_node('InhabitantBodies').get_child(0)
 check(duplicate.get_meta('job_room').name=='room.water-treatment' and duplicate.global_position.x < -8.0,'duplicate IDs must retain immediate fallback')
 for row in [{'displayName':'Missing','roleTag':'scavenge'},{'id':'','displayName':'Empty','roleTag':'scavenge'}]:
  Last100BunkerInhabitants._clear_bodies(scene)
  Last100BunkerInhabitants._render_crew(scene,[row],{'':{'room':'room.ventilation','label':'Air','active':true}},true)
  Last100BunkerInhabitants._render_crew(scene,[row],{'':{'room':'room.water-treatment','label':'Water','active':true}},true)
  var unnamed=shell.get_node('InhabitantBodies').get_child(0)
  check(unnamed.global_position.x < -8.0,'missing/empty ID must use immediate fallback')
  print('ID_FALLBACK field=',row.get('id','<missing>'),' position=',unnamed.global_position)
 print('RESULT failures=',failures,' retarget_start=',retarget_pos,' final=',final_pos)
 scene.queue_free(); quit(1 if not failures.is_empty() else 0)
