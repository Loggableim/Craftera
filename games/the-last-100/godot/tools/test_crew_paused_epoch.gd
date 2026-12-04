extends SceneTree
func _initialize():call_deferred('_run')
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5):await process_frame
 var shell=scene.get_node('BunkerShell')
 var p={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var air={'probe':{'room':'room.ventilation','label':'Air','active':true,'host_job':true}}
 var water={'probe':{'room':'room.water-treatment','label':'Water','active':true,'host_job':true}}
 scene.set_meta('confirmed_host_snapshot',{'defense':{'bunkerId':'bunker'},'sessionEpoch':'epoch-1'})
 Last100BunkerInhabitants._render_crew(scene,[p],air,true,false,null,false)
 Last100BunkerInhabitants._render_crew(scene,[p],water,true,false,null,false)
 await create_timer(0.25).timeout
 var route=shell.get_node('InhabitantBodies').get_child(0)
 var before:Vector3=route.global_position
 Last100BunkerInhabitants._render_crew(scene,[p],water,true,false,null,true)
 var paused=shell.get_node('InhabitantBodies').get_child(0)
 var paused_ref=weakref(paused)
 var pause_pos:Vector3=paused.global_position
 scene.set_meta('confirmed_host_snapshot',{'defense':{'bunkerId':'bunker'},'sessionEpoch':'epoch-2'})
 Last100BunkerInhabitants._render_crew(scene,[p],water,true,false,null,true)
 var after=shell.get_node('InhabitantBodies').get_child(0)
 var pos:Vector3=after.global_position
 for i in range(3):await process_frame
 await create_timer(0.3).timeout
 var ok=paused_ref.get_ref()==null and after.get_meta('job_room').name=='room.water-treatment' and absf(pos.x-(-9.25))<0.01 and after.global_position.distance_to(pos)<0.001 and shell.get_node('InhabitantBodies').get_meta('crew_route_context')==['bunker','epoch-2']
 print('EPOCH_PAUSED ok=',ok,' prior_route=',before,' paused=',pause_pos,' epoch2=',pos,' stable=',after.global_position.distance_to(pos),' old_freed=',paused_ref.get_ref()==null,' context=',shell.get_node('InhabitantBodies').get_meta('crew_route_context'))
 scene.queue_free();quit(0 if ok else 1)
