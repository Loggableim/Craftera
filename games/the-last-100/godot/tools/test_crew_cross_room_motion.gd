extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 OS.set_environment("LAST100_SIDECAR_URL", "http://127.0.0.1:1")
 Last100RunState.set_crew_roster([{'id':'probe','displayName':'Probe','roleTag':'repair'}])
 var scene = (load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell = scene.get_node('BunkerShell')
 var host = {'paused':false,'defense':{'bunkerId':'probe'},'work':{'residents':[{'clientResidentId':'probe','jobId':'air'}],'jobs':[{'id':'air','name':'Air','roomId':'room.ventilation'},{'id':'water','name':'Water','roomId':'room.water-treatment'},{'id':'food','name':'Food','roomId':'room.hydroponics'}]}}
 scene.apply_bay_progress(['room.hydroponics'])
 Last100BunkerInhabitants.apply_host_work(scene,host)
 await create_timer(0.25).timeout
 var before = shell.get_node('InhabitantBodies').get_child(0)
 var pos: Vector3 = before.global_position
 var old_id = before.get_meta('person_id')
 var old_ref = weakref(before)
 host.work.residents[0].jobId = 'water'
 var start = Time.get_ticks_usec()
 Last100BunkerInhabitants.apply_host_work(scene,host)
 var next = shell.get_node('InhabitantBodies').get_child(0)
 var new_pos: Vector3 = next.global_position
 print('CROSS same_id=',old_id == next.get_meta('person_id'),' old_room=ventilation new_room=',next.get_meta('job_room').name,' old=',pos,' new=',new_pos,' delta=',new_pos-pos,' duration_us=',Time.get_ticks_usec()-start,' old_detached=',not before.is_inside_tree())
 await create_timer(0.2).timeout
 print('AFTER_0_2 position=',next.global_position,' distance_from_new=',next.global_position.distance_to(new_pos),' old_freed=',old_ref.get_ref()==null)
 var water_pos: Vector3 = next.global_position
 host.work.residents[0].jobId = 'food'
 Last100BunkerInhabitants.apply_host_work(scene,host)
 next = shell.get_node('InhabitantBodies').get_child(0)
 print('CROSS_FLOOR old=',water_pos,' new=',next.global_position,' delta=',next.global_position-water_pos,' new_room=',next.get_meta('job_room').name)
 scene.queue_free(); quit()
