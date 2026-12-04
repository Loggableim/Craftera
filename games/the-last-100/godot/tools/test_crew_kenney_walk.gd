extends SceneTree
var failures=[]
const PACKED_WALK_PATHS := [
 "platformer/adventurer_walk1.png", "platformer/adventurer_walk2.png",
 "platformer/soldier_walk1.png", "platformer/soldier_walk2.png",
 "platformer/player_walk1.png", "platformer/player_walk2.png",
 "toon/female_walk.png", "toon/female_walk1.png",
]
func packed_texture(path: String) -> Texture2D:
 if not ResourceLoader.exists(path):
  check(false, "packed resource missing: " + path)
  return null
 var tex := ResourceLoader.load(path) as Texture2D
 if tex == null or tex is ImageTexture:
  check(false, "packed resource did not load as an imported texture: " + path)
  return null
 var img := tex.get_image()
 if img == null or img.is_empty() or img.get_data().is_empty():
  check(false, "packed texture has no image data: " + path)
  return null
 return tex
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func _run():
 var packed := "--packed" in OS.get_cmdline_user_args()
 var imported: Dictionary = {}
 if packed:
  for relative: String in PACKED_WALK_PATHS:
   var path: String = Last100BewohnerPortrait.ROOT + relative
   imported[path] = packed_texture(path)
  if not failures.is_empty():
   quit(1);return
 var root3=Node3D.new();root.add_child(root3)
 for combo in [['scavenge','generalist'],['scavenge','expert'],['repair','generalist'],['grow','generalist']]:
  var role:String=combo[0]
  var arch:String=combo[1]
  var p={'id':'same-'+role+'-'+arch,'roleTag':role,'archetype':arch}
  var actor=Last100BunkerInhabitants._make_sprite_body(p,0)
  root3.add_child(actor)
  var sprite:Sprite3D=actor.get_node('Sprite')
  var frames=Last100BewohnerPortrait.walk_frames_for(p)
  check(frames.size()==2 and frames[0]!=frames[1],'distinct frames '+arch)
  if frames.size() != 2:
   actor.queue_free();continue
  if packed:
   var paths: Array = (PACKED_WALK_PATHS.slice(0,2) if role == 'scavenge' and arch == 'generalist' else PACKED_WALK_PATHS.slice(2,4) if role == 'scavenge' else PACKED_WALK_PATHS.slice(4,6) if role == 'repair' else PACKED_WALK_PATHS.slice(6,8))
   for i in 2:
    check(frames[i] == imported[Last100BewohnerPortrait.ROOT + str(paths[i])] and not frames[i] is ImageTexture, 'packed walk must use imported resource '+str(paths[i]))
   for pose in ['idle','work']:
    var pose_path: String = Last100BewohnerPortrait.path_for(p,pose)
    var pose_texture := packed_texture(pose_path)
    check(pose_texture != null and Last100BewohnerPortrait.texture_for(p,pose) == pose_texture, 'packed '+pose+' resource '+pose_path)
  var identity=actor.get_meta('person_id');var tint=sprite.modulate
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'walk')
  var seen=[]
  for i in range(25):
   await create_timer(0.05).timeout
   if frames.has(sprite.texture) and not seen.has(sprite.texture):seen.append(sprite.texture)
   var offset=Last100BunkerInhabitants._sprite_foot_offset(sprite)
   var f=(offset*sprite.pixel_size).rotated(sprite.rotation.z)+Vector2(sprite.position.x,sprite.position.y)
   check(f.length()<0.0001,'foot anchor '+arch)
  check(seen.size()==2,'walk frames did not alternate '+arch)
  check(actor.get_meta('person_id')==identity and sprite.modulate==tint,'identity or tint changed '+arch)
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'work')
  var work=sprite.texture
  await create_timer(0.5).timeout
  check(sprite.texture==work and sprite.texture==Last100BewohnerPortrait.texture_for(p,'work'),'walk tween survived work '+arch)
  Last100BunkerInhabitants._set_sprite_pose(sprite,p,'idle')
  await create_timer(0.3).timeout
  check(sprite.texture==Last100BewohnerPortrait.texture_for(p,'idle'),'idle changed '+arch)
  print('WALK ',role,'/',arch,' frames_seen=',seen.size(),' same_id=',actor.get_meta('person_id'),' work_idle_stable=true')
  actor.queue_free();await process_frame
 for role in ['guard','care','unknown']:
  check(Last100BewohnerPortrait.walk_frames_for({'id':'fallback','roleTag':role}).is_empty(),'unexpected fallback override '+role)
 print('MODE ', 'PACKED (resource checks only; provenance verified externally)' if packed else 'SOURCE')
 print('RESULT failures=',failures)
 root3.queue_free();quit(1 if not failures.is_empty() else 0)
