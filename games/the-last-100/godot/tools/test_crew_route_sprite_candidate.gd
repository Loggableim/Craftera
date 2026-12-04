extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var scene = (load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell=scene.get_node('BunkerShell')
 var person={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var actor=Last100BunkerInhabitants._make_sprite_body(person,0)
 shell.add_child(actor)
 actor.position=Vector3(-4.25,0.14,3.2)
 var sprite: Sprite3D=actor.get_node('Sprite')
 var data={'old_work':0,'work':0,'work_pos':Vector3.ZERO}
 Last100BunkerInhabitants._set_sprite_pose(sprite,person,'walk')
 var mover=actor.create_tween()
 mover.tween_property(actor,'position',Vector3(-9.25,0.14,3.2),2.0)
 mover.tween_callback(func(): data.old_work+=1)
 await create_timer(0.35).timeout
 var before: Vector3=actor.global_position
 mover.kill()
 var old_valid=mover.is_valid()
 var target=Vector3(-8.5,0.14,3.2)
 var replacement=actor.create_tween()
 replacement.tween_property(actor,'position',target,actor.position.distance_to(target)/2.5)
 replacement.tween_callback(func(): data.work+=1; data.work_pos=actor.position; Last100BunkerInhabitants._set_sprite_pose(sprite,person,'work'))
 var continuity=before.distance_to(actor.global_position)
 await replacement.finished
 print('GREEN_SPRITE id=',actor.get_meta('person_id'),' old_tween_valid=',old_valid,' continuity=',continuity,' work_events=',data,' work_at_target=',data.work_pos.distance_to(target)<0.001,' sprite_work=',sprite.texture==Last100BewohnerPortrait.texture_for(person,'work'))
 await create_timer(0.3).timeout
 print('AFTER work_events=',data)
 scene.queue_free(); quit()
