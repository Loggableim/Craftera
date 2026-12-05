extends SceneTree
func _initialize(): call_deferred("run")
func run():
 OS.set_environment("LAST100_SIDECAR_URL","http://127.0.0.1:1")
 Last100RunState.reset()
 var roster: Array = [{"id":"a","displayName":"Ash","roleTag":"scavenge"}]
 var scene = load("res://scenes/bunker_cutaway.tscn").instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 await Last100BunkerProps.apply_room_backdrops(scene)
 var backdrop: Sprite3D = scene.get_node("BunkerShell/Rooms/room.water-treatment/RoomBackdrop")
 var prop: CSGBox3D = scene.get_node("BunkerShell/Rooms/room.water-treatment/Props/FilterUnit")
 var original := prop.material
 var assignment := {"a":{"room":"room.water-treatment","label":"Water","active":true}}
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, assignment, true, false)
 var body: Node3D = scene.find_child("BewohnerBody1",true,false)
 var sprite: Sprite3D = body.get_node("Sprite")
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 if prop.material == original or backdrop.modulate == Color.WHITE:
  push_error("RED confirmed water work did not activate machine and backdrop")
  quit(1)
  return
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"idle")
 if prop.material != original or backdrop.modulate != Color.WHITE:
  push_error("work end did not restore original material and backdrop")
  quit(1)
  return
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 Last100BunkerInhabitants._clear_bodies(scene)
 if prop.material != original:
  push_error("body clear did not restore material")
  quit(1)
  return
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, assignment, true, false)
 body = scene.find_child("BewohnerBody1",true,false)
 sprite = body.get_node("Sprite")
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 paused = true
 if prop.material != original:
  push_error("scene pause did not restore original material")
  quit(1)
  return
 paused = false
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 scene.get_node("WaterMachineBeat").notification(Node.NOTIFICATION_APPLICATION_PAUSED)
 if prop.material != original:
  push_error("application pause did not restore original material")
  quit(1)
  return
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 body.free()
 if prop.material != original:
  push_error("actor removal did not restore original material")
  quit(1)
  return
 var blocked := {"a":{"room":"room.water-treatment","label":"Water · paused","active":false}}
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, blocked, true, false)
 body = scene.find_child("BewohnerBody1",true,false)
 sprite = body.get_node("Sprite")
 Last100BunkerInhabitants._set_sprite_pose(sprite,roster[0],"work")
 if prop.material != original:
  push_error("blocked shift incorrectly activated")
  quit(1)
  return
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, assignment, true, false)
 var old_body: Node3D = scene.find_child("BewohnerBody1",true,false)
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, assignment, true, false)
 var new_body: Node3D = scene.find_child("BewohnerBody1",true,false)
 var machine = scene.get_node("WaterMachineBeat")
 machine.phase(new_body, true)
 machine.phase(old_body, false)
 if prop.material == original:
  push_error("old actor changed the newly bound actor state")
  quit(1)
  return
 machine.phase(new_body, false)
 Last100BunkerInhabitants._apply_dormitory_bodies(scene, roster, assignment, true, false)
 var seen_work := false
 var seen_rest := false
 for i in range(90):
  await create_timer(0.05).timeout
  if prop.material != original:
   seen_work = true
  elif seen_work:
   seen_rest = true
   break
 if not seen_work or not seen_rest:
  push_error("timed work beat did not activate and restore")
  quit(1)
  return
 print("PASS real water pose, end, clear/restore, pause, actor removal, blocked shift, timed beat")
 quit(0)
