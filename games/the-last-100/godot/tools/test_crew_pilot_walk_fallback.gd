extends SceneTree
func _initialize():call_deferred('_run')
func _run():
 var root3=Node3D.new();root.add_child(root3)
 var p={'id':'pilot-probe','roleTag':'scavenge','archetype':'generalist'}
 var b=Last100BunkerInhabitants._make_sprite_body(p,0);root3.add_child(b)
 var s:Sprite3D=b.get_node('Sprite')
 var pilot=Last100BewohnerPortrait._pilot_texture(p,'walk')
 var frames=Last100BewohnerPortrait.walk_frames_for(p)
 Last100BunkerInhabitants._set_sprite_pose(s,p,'walk')
 var ok=pilot!=null and frames.is_empty() and s.texture==pilot and not s.has_meta('crew_walk_frames')
 print('PILOT ok=',ok,' empty_frames=',frames.is_empty(),' same_texture=',s.texture==pilot,' no_walk_tween=',not s.has_meta('crew_walk_frames'))
 root3.queue_free();quit(0 if ok else 1)
