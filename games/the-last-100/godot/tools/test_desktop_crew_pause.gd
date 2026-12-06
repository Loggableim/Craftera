extends SceneTree

var failures: Array[String] = []
const PERSON := {"id":"a", "displayName":"Ash", "roleTag":"repair"}

func _initialize() -> void:
 call_deferred("_run")

func check(ok: bool, message: String) -> void:
 if not ok:
  failures.append(message)
  push_error(message)

func body(root_node: Node) -> Node3D:
 var holder := root_node.get_node_or_null("BunkerShell/InhabitantBodies")
 if holder:
  for item in holder.get_children():
   if item.get_meta("person_id", "") == "a": return item as Node3D
 return null

func snapshot(paused: Variant) -> Dictionary:
 var s := {"bunkerId":"bunker-a", "sessionEpoch":"epoch-a", "work":{"jobs":[{"id":"job.air", "name":"Circulate air", "roomId":"room.ventilation"}], "residents":[{"id":"e1", "clientResidentId":"a", "jobId":"job.air"}]}}
 if paused is bool: s["paused"] = paused
 return s

func _run() -> void:
 Last100RunState.ensure_loaded()
 Last100RunState.crew_roster = [PERSON.duplicate(true)]
 var bunker := Node3D.new()
 root.add_child(bunker)
 var shell := Node3D.new()
 shell.name = "BunkerShell"
 bunker.add_child(shell)
 var rooms := Node3D.new()
 rooms.name = "Rooms"
 shell.add_child(rooms)
 for room_name in ["room_ventilation", "room_dormitory", "room_generator"]:
  rooms.add_child((load("res://scenes/rooms/%s.tscn" % room_name) as PackedScene).instantiate())
 # With no established host pause state, absence must be a quiet unknown.
 Last100BunkerInhabitants.apply_host_work(bunker, snapshot(null))
 await process_frame
 var unknown := body(bunker)
 if unknown == null: check(false, "Missing initial host body"); quit(1); return
 var unknown_start := unknown.position
 await create_timer(1.7).timeout
 check(unknown.position.distance_to(unknown_start) < 0.01 and (unknown.get_node("Sprite") as Sprite3D).texture == Last100BewohnerPortrait.texture_for(PERSON, "idle"), "Unknown initial host state must stay idle")
 for cycle in range(2):
  Last100BunkerInhabitants.apply_host_work(bunker, snapshot(true))
  await process_frame
  var resident := body(bunker)
  check(resident != null, "Paused host should retain same body")
  if resident == null: quit(1); return
  var sprite := resident.get_node("Sprite") as Sprite3D
  var start := resident.position
  var strip := bunker.get_node("InhabitantStrip")
  var label: String = strip.get_meta("crew_assignments").get("a", {}).get("label", "")
  check(label == "Circulate air" and resident.get_meta("person_id") == "a", "Pause must preserve identity and host job")
  await create_timer(1.7).timeout
  check(resident.position.distance_to(start) < 0.01 and sprite.texture == Last100BewohnerPortrait.texture_for(PERSON, "idle"), "Paused host must not walk or work")
  var old_holder := resident.get_parent()
  Last100BunkerInhabitants.apply_host_work(bunker, snapshot(false))
  check(not old_holder.is_inside_tree(), "Resume must detach the old tween owner immediately")
  await process_frame
  resident = body(bunker)
  check(resident != null and resident.get_meta("person_id") == "a", "Resume must preserve person identity")
  if resident == null: quit(1); return
  var resume_start := resident.position
  await create_timer(0.55).timeout
  check(resident.position.distance_to(resume_start) > 0.02, "Confirmed resume must restart station movement")
  check(strip.get_meta("crew_assignments").get("a", {}).get("label", "") == "Circulate air", "Resume must preserve confirmed job")
 # An omitted pause flag is not a confirmed resume.
 Last100BunkerInhabitants.apply_host_work(bunker, snapshot(true))
 await process_frame
 Last100BunkerInhabitants.apply_host_work(bunker, snapshot(null))
 await process_frame
 var unspecified := body(bunker)
 var unspecified_start := unspecified.position
 await create_timer(1.7).timeout
 check(unspecified.position.distance_to(unspecified_start) < 0.01 and (unspecified.get_node("Sprite") as Sprite3D).texture == Last100BewohnerPortrait.texture_for(PERSON, "idle"), "Omitted pause must not override last confirmed pause")
 # A new epoch without an explicit running state cannot inherit a prior resume.
 Last100BunkerInhabitants.apply_host_work(bunker, snapshot(false))
 await process_frame
 var changed := snapshot(null)
 changed["sessionEpoch"] = "epoch-b"
 Last100BunkerInhabitants.apply_host_work(bunker, changed)
 await process_frame
 var changed_body := body(bunker)
 var changed_start := changed_body.position
 await create_timer(1.7).timeout
 check(changed_body.position.distance_to(changed_start) < 0.01 and (changed_body.get_node("Sprite") as Sprite3D).texture == Last100BewohnerPortrait.texture_for(PERSON, "idle"), "Unknown state after epoch change must not inherit running")
 # Missing bunker/epoch cannot bind a prior running state to a later snapshot.
 var unbound := snapshot(false)
 unbound.erase("sessionEpoch")
 Last100BunkerInhabitants.apply_host_work(bunker, unbound)
 await process_frame
 var unbound_running := body(bunker)
 var unbound_start := unbound_running.position
 await create_timer(0.55).timeout
 check(unbound_running.position.distance_to(unbound_start) > 0.02, "Explicit unbound resume remains directly confirmed")
 var unbound_unknown := snapshot(null)
 unbound_unknown.erase("sessionEpoch")
 Last100BunkerInhabitants.apply_host_work(bunker, unbound_unknown)
 await process_frame
 var unbound_body := body(bunker)
 var unbound_idle := unbound_body.position
 await create_timer(1.7).timeout
 check(unbound_body.position.distance_to(unbound_idle) < 0.01 and (unbound_body.get_node("Sprite") as Sprite3D).texture == Last100BewohnerPortrait.texture_for(PERSON, "idle"), "Unknown unbound snapshot must not inherit running")
 # Separate offline projection is not governed by cached desktop pause state.
 var jobs := {"a":{"label":"Air", "room":"room.ventilation", "active":true}}
 Last100BunkerInhabitants._apply_dormitory_bodies(bunker, [PERSON], jobs, true)
 var offline := body(bunker)
 var offline_start := offline.position
 await create_timer(0.55).timeout
 check(offline.position.distance_to(offline_start) > 0.02, "Offline active shift movement must remain unchanged")
 if failures.is_empty(): print("PASS desktop confirmed pause/resume, identity, unknown pause and offline")
 quit(0 if failures.is_empty() else 1)
