extends SceneTree
var failed := false
func _initialize(): call_deferred('_run')
func _check(ok: bool, message: String):
 if not ok:
  failed = true
  push_error(message)
func _run():
 var scene := Node3D.new()
 root.add_child(scene)
 var shell := Node3D.new()
 shell.name = 'BunkerShell'
 scene.add_child(shell)
 var rooms := Node3D.new()
 rooms.name = 'Rooms'
 shell.add_child(rooms)
 for file in ['room_dormitory','room_ventilation','room_water_treatment','room_generator']:
  rooms.add_child((load('res://scenes/rooms/%s.tscn' % file) as PackedScene).instantiate())
 var crew = [{'id':'probe','displayName':'Probe','roleTag':'repair'}]
 var a = {'probe':{'room':'room.ventilation','label':'Air','active':true}}
 var b = {'probe':{'room':'room.water-treatment','label':'Water','active':true}}
 Last100BunkerInhabitants._apply_dormitory_bodies(scene,crew,a)
 var old_holder = shell.get_node('InhabitantBodies')
 var old_body = old_holder.get_child(0)
 var old_ref = weakref(old_body)
 var old_holder_ref = weakref(old_holder)
 var old_home: Vector3 = old_body.position
 await create_timer(0.25).timeout
 var before_change: Vector3 = old_body.position
 _check(before_change.distance_to(old_home) > 0.001, 'Initial job beat did not move')
 var before_tweens = get_processed_tweens().duplicate()
 _check(before_tweens.size() >= 2, 'Expected running body tweens')
 Last100BunkerInhabitants._apply_dormitory_bodies(scene,crew,b)
 _check(not old_holder.is_inside_tree(), 'Old holder still in tree after replacement')
 var new_holder = shell.get_node('InhabitantBodies')
 var new_body = new_holder.get_child(0)
 var new_ref = weakref(new_body)
 var new_room = new_body.get_meta('job_room')
 _check(new_body != old_body and new_room.name == 'room.water-treatment', 'Wrong replacement or destination')
 var new_tweens = []
 for tween in get_processed_tweens():
  if not before_tweens.has(tween): new_tweens.append(tween)
 _check(new_tweens.size() >= 2, 'Expected new body tweens')
 var new_start: Vector3 = new_body.position
 await process_frame
 await process_frame
 _check(old_ref.get_ref() == null and old_holder_ref.get_ref() == null, 'Old nodes not freed')
 var valid_old = 0
 for tween in before_tweens:
  if tween.is_valid(): valid_old += 1
 _check(valid_old == 0, 'Old tweens remain valid after freeing old body')
 await create_timer(0.3).timeout
 _check(is_instance_valid(new_body), 'New body unexpectedly freed')
 _check(new_body.get_meta('job_room') == new_room, 'New body assignment changed')
 var new_dist: float = new_body.position.distance_to(new_start)
 _check(new_dist > 0.001 and new_dist <= 0.251, 'New beat outside expected 0.25 path')
 var scene_tweens = get_processed_tweens().duplicate()
 var scene_ref = weakref(scene)
 scene.queue_free()
 await process_frame
 await process_frame
 _check(scene_ref.get_ref() == null and new_ref.get_ref() == null, 'Scene or new body survived exit')
 var valid_exit = 0
 for tween in scene_tweens:
  if tween.is_valid(): valid_exit += 1
 _check(valid_exit == 0, 'Body-bound tweens survived scene exit')
 await create_timer(3.2).timeout
 _check(scene_ref.get_ref() == null and new_ref.get_ref() == null, 'Scene or body reappeared after callbacks would have fired')
 print('LIFECYCLE old_displacement=',before_change.distance_to(old_home),' old_tweens=',before_tweens.size(),' old_valid=',valid_old,' new_tweens=',new_tweens.size(),' new_displacement=',new_dist,' exit_tweens=',scene_tweens.size(),' exit_valid=',valid_exit,' post_exit_wait=3.2 failed=',failed)
 quit(1 if failed else 0)
