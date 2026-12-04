extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 Last100RunState.set_crew_roster([{'id':'probe','displayName':'Probe','roleTag':'repair'}])
 Last100RunState.set_built_room_ids(['room.workshop'])
 var scene = (load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell = scene.get_node('BunkerShell')
 var workshop = shell.get_node('Rooms/room.workshop')
 var body = shell.get_node('InhabitantBodies').get_child(0)
 print('OFFLINE_BEFORE room=',body.get_meta('job_room').name,' built=',Last100BunkerInhabitants._room_is_operational(workshop))
 Last100RunState.set_built_room_ids([])
 scene.refresh_from_run_state()
 for i in range(8): await process_frame
 body = shell.get_node('InhabitantBodies').get_child(0)
 print('OFFLINE_RELOAD room=',body.get_meta('job_room').name,' built=',Last100BunkerInhabitants._room_is_operational(workshop),' old_room=',body.get_meta('job_room') == workshop,' label=',body.get_node('Name').text)
 var host = {'paused':false,'defense':{'bunkerId':'probe'},'work':{'residents':[{'clientResidentId':'probe','jobId':'repair'}],'jobs':[{'id':'repair','name':'Workshop repair','roomId':'room.workshop'}]}}
 scene.apply_bay_progress(['room.workshop'])
 Last100BunkerInhabitants.apply_host_work(scene,host)
 for i in range(3): await process_frame
 body = shell.get_node('InhabitantBodies').get_child(0)
 print('HOST_BEFORE room=',body.get_meta('job_room').name,' active=',body.get_meta('supply_active'))
 scene.apply_bay_progress([])
 Last100BunkerInhabitants.apply_host_work(scene,host)
 for i in range(3): await process_frame
 body = shell.get_node('InhabitantBodies').get_child(0)
 print('HOST_IDENTICAL_AFTER_BAY room=',body.get_meta('job_room').name,' active=',body.get_meta('supply_active'),' built=',Last100BunkerInhabitants._room_is_operational(workshop),' visible=',body.is_visible_in_tree())
 scene.queue_free()
 quit()
