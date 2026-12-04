extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var scene := Node3D.new()
 root.add_child(scene)
 var shell := Node3D.new()
 shell.name='BunkerShell'
 scene.add_child(shell)
 var rooms := Node3D.new()
 rooms.name='Rooms'
 shell.add_child(rooms)
 for file in ['room_dormitory','room_ventilation','room_water_treatment','room_generator','room_workshop']:
  rooms.add_child((load('res://scenes/rooms/%s.tscn' % file) as PackedScene).instantiate())
 var roster = [{'id':'probe','displayName':'Probe','roleTag':'repair'}]
 var jobs = {'probe':{'room':'room.workshop','label':'Workshop repair','active':true}}
 Last100BunkerBayState.apply_bay_progress(scene,['room.workshop'])
 Last100BunkerInhabitants._render_crew(scene,roster,jobs,true)
 var workshop = rooms.get_node('room.workshop')
 var old_holder = shell.get_node('InhabitantBodies')
 var old_body = old_holder.get_child(0)
 var old_start: Vector3 = old_body.global_position
 await create_timer(0.3).timeout
 var before_move: float = old_body.global_position.distance_to(old_start)
 print('BEFORE built=',Last100BunkerInhabitants._room_is_operational(workshop),' room=',old_body.get_meta('job_room').name,' active=',old_body.get_meta('supply_active'),' label=',old_body.get_node('Name').text,' visible=',old_body.is_visible_in_tree(),' motion=',before_move)
 Last100BunkerBayState.apply_bay_progress(scene,[])
 var rim = workshop.get_node_or_null('ExpandableBayRim')
 var after_change: Vector3 = old_body.global_position
 await create_timer(0.3).timeout
 print('BAY_ONLY operational=',Last100BunkerInhabitants._room_is_operational(workshop),' rim=',rim != null and rim.visible,' body_valid=',is_instance_valid(old_body),' body_visible=',old_body.is_visible_in_tree(),' body_room=',old_body.get_meta('job_room').name,' active=',old_body.get_meta('supply_active'),' label=',old_body.get_node('Name').text,' moved=',old_body.global_position.distance_to(after_change))
 Last100BunkerInhabitants._render_crew(scene,roster,jobs,true)
 await process_frame
 await process_frame
 var body = shell.get_node('InhabitantBodies').get_child(0)
 print('WITH_CREW_REFRESH room=',body.get_meta('job_room').name,' active=',body.get_meta('supply_active'),' label=',body.get_node('Name').text,' visible=',body.is_visible_in_tree(),' old_freed=',not is_instance_valid(old_body))
 var strip = scene.get_node('InhabitantStrip')
 var detail_assignment: Dictionary = strip.get_meta('crew_assignments')['probe']
 var detail_post = Last100BunkerInhabitants._crew_detail_post(roster[0], detail_assignment, false)
 var detail_status = Last100BunkerInhabitants._crew_detail_status(detail_post, detail_assignment, false)
 print('DETAIL_ASSIGNMENT post=',detail_post,' status=',detail_status,' raw_active=',detail_assignment.get('active'))
 var failures = []
 if before_move <= 0.001: failures.append('initial movement not demonstrated')
 if body.get_meta('job_room') == workshop: failures.append('refresh keeps unbuilt room')
 if bool(body.get_meta('supply_active')): failures.append('refresh keeps active unavailable job')
 print('ASSERTIONS refresh_failures=',failures,' BAY_ONLY_REMAINS=',is_instance_valid(old_body))
 scene.queue_free(); quit(1 if not failures.is_empty() else 0)
