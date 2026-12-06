extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5):await process_frame
 var shell=scene.get_node('BunkerShell')
 var p={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var crew=[p]
 var air={'probe':{'room':'room.ventilation','label':'Air','active':true}}
 var water={'probe':{'room':'room.water-treatment','label':'Water','active':true}}
 var blocked={'probe':{'room':'room.water-treatment','label':'Water · paused','active':false}}
 for candidate in [false,true]:
  Last100BunkerInhabitants._clear_bodies(scene)
  Last100BunkerInhabitants._render_crew(scene,crew,air,true)
  Last100BunkerInhabitants._render_crew(scene,crew,water,true)
  await create_timer(0.35).timeout
  var running=shell.get_node('InhabitantBodies').get_child(0)
  var old=weakref(running)
  var interrupted:Vector3=running.global_position
  Last100BunkerInhabitants._render_crew(scene,crew,blocked,true)
  var paused=shell.get_node('InhabitantBodies').get_child(0)
  var projected:Vector3=paused.global_position
  if candidate: paused.global_position=interrupted
  var new_pos:Vector3=paused.global_position
  await create_timer(0.3).timeout
  var stable=paused.global_position.distance_to(new_pos)<0.001
  var sprite:Sprite3D=paused.get_node('Sprite')
  var idle=sprite.texture==Last100BewohnerPortrait.texture_for(p,'idle')
  if candidate:
   check(new_pos.distance_to(interrupted)<0.001,'candidate pause jumps')
   check(stable and idle and not paused.get_meta('supply_active'),'candidate pause must idle')
   check(old.get_ref()==null,'old actor survived pause')
  print('PAUSE candidate=',candidate,' interrupted=',interrupted,' projected=',projected,' held=',new_pos,' stable=',stable,' idle=',idle,' old_freed=',old.get_ref()==null)
  Last100BunkerInhabitants._render_crew(scene,crew,water,true)
  var resume=shell.get_node('InhabitantBodies').get_child(0)
  var resume_start:Vector3=resume.global_position
  await create_timer(0.25).timeout
  if candidate:
   check(resume_start.distance_to(new_pos)<0.001,'resume start jumps')
   check(resume.global_position.x<resume_start.x-0.01,'resume should continue toward water')
  print('RESUME candidate=',candidate,' start=',resume_start,' after=',resume.global_position)
  if candidate:
   var mid:Vector3=resume.global_position
   Last100BunkerInhabitants._render_crew(scene,crew,air,true)
   var changed=shell.get_node('InhabitantBodies').get_child(0)
   check(changed.global_position.distance_to(mid)<0.001,'changed assignment should retarget from current position')
   await create_timer(0.25).timeout
   check(changed.global_position.x>mid.x+0.01,'changed assignment should reverse toward air')
   print('RETARGET mid=',mid,' after=',changed.global_position,' job=',changed.get_meta('job_room').name)
 Last100BunkerInhabitants._clear_bodies(scene)
 Last100BunkerInhabitants._render_crew(scene,crew,air,true)
 Last100BunkerInhabitants._render_crew(scene,crew,water,true)
 await create_timer(0.35).timeout
 var running2=shell.get_node('InhabitantBodies').get_child(0)
 var hold2:Vector3=running2.global_position
 Last100BunkerInhabitants._render_crew(scene,crew,blocked,true)
 var paused2=shell.get_node('InhabitantBodies').get_child(0)
 paused2.global_position=hold2
 var air_blocked={'probe':{'room':'room.ventilation','label':'Air · paused','active':false}}
 Last100BunkerInhabitants._render_crew(scene,crew,air_blocked,true)
 var changed2=shell.get_node('InhabitantBodies').get_child(0)
 var fallback:Vector3=changed2.global_position
 await create_timer(0.3).timeout
 check(changed2.get_meta('job_room').name=='room.ventilation' and not changed2.get_meta('supply_active'),'paused assignment changed incorrectly')
 check(changed2.global_position.distance_to(fallback)<0.001,'changed paused assignment moved')
 print('CHANGED_WHILE_PAUSED interrupted=',hold2,' fallback=',fallback,' stable=',changed2.global_position.distance_to(fallback)<0.001)
 print('RESULT failures=',failures,' red_expected=teleport candidate=isolated_manual_position_only')
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
