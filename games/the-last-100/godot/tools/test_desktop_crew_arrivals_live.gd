extends SceneTree
var client: Last100HostSidecarClient
var strip: CanvasLayer
func _initialize(): call_deferred("run")
func wait_for(pred: Callable) -> bool:
 var deadline := Time.get_ticks_msec() + 10000
 while not pred.call() and Time.get_ticks_msec() < deadline: await process_frame
 return pred.call()
func command(type: String, data: Dictionary = {}) -> bool:
 client.last_snapshot.erase("command")
 client.post_command(type, data)
 return await wait_for(func(): return client.last_snapshot.get("command", {}).get("type") == type)
func has_card(id: String) -> bool:
 for person in strip.get_meta("crew_roster", []):
  if person.get("id", "") == "host:" + id: return true
 return false
func check(ok: bool, message: String) -> bool:
 if not ok: push_error(message); quit(1)
 return ok
func run():
 Last100RunState.ensure_loaded()
 Last100RunState.crew_roster = [{"id":"local-only", "displayName":"Founder", "roleTag":"repair"}]
 var bunker := Node3D.new()
 root.add_child(bunker)
 var shell := Node3D.new()
 shell.name = "BunkerShell"
 bunker.add_child(shell)
 var rooms := Node3D.new()
 rooms.name = "Rooms"
 shell.add_child(rooms)
 for room_name in ["room_dormitory", "room_generator", "room_water_treatment", "room_ventilation"]:
  rooms.add_child((load("res://scenes/rooms/%s.tscn" % room_name) as PackedScene).instantiate())
 client = Last100HostSidecarClient.new()
 client.snapshot_received.connect(func(s): Last100BunkerInhabitants.apply_host_work(bunker, s))
 client.command_failed.connect(func(s): push_error("HOST " + s))
 bunker.add_child(client)
 if not check(await wait_for(func(): return client.connected and client.last_snapshot.get("work") is Dictionary), "No real host snapshot"): return
 strip = bunker.get_node("InhabitantStrip")
 if not check(await command("save-checkpoint", {"name":"before-arrivals"}), "No before checkpoint"): return
 if not check(await command("event-draw", {"eventId":"event.refugee-at-door"}), "No refugee event"): return
 var pending: Dictionary = client.last_snapshot.get("pendingEvent", {})
 if not check(await command("event-choose", {"occurrenceId":str(pending.get("occurrenceId", "")), "choiceId":"admit"}), "Arrival not admitted"): return
 var ids: Array = client.last_snapshot.get("command", {}).get("detail", {}).get("arrival", {}).get("residentIds", [])
 if not check(ids.size() == 3, "Host must confirm three arrival IDs"): return
 for id in ids:
  if not check(has_card(str(id)), "Missing real arrival card " + str(id)): return
 if not check(Last100RunState.get_crew_roster().size() == 1 and shell.get_node("InhabitantBodies").get_child_count() == 1, "Offline crew or bodies changed"): return
 if not check(await command("save-checkpoint", {"name":"after-arrivals"}), "No after checkpoint"): return
 if not check(await command("assign-job", {"residentId":str(ids[0]), "jobId":"job.circulate-air"}), "Host job failed"): return
 var assignments: Dictionary = strip.get_meta("crew_assignments", {})
 if not check(str(assignments.get("host:" + str(ids[0]), {}).get("label", "")) == "Circulate air", "Confirmed job missing"): return
 if not check(await command("restore-checkpoint", {"name":"before-arrivals"}), "Before restore failed"): return
 for id in ids:
  if not check(not has_card(str(id)), "Before restore retained host card"): return
 if not check(await command("restore-checkpoint", {"name":"after-arrivals"}), "After restore failed"): return
 for id in ids:
  if not check(has_card(str(id)), "After restore lost host card"): return
 assignments = strip.get_meta("crew_assignments", {})
 if not check(str(assignments.get("host:" + str(ids[0]), {}).get("label", "")) == "Unassigned", "Restore did not undo job"): return
 print("PASS live host arrivals ", ids, " confirmed job and both restores")
 quit(0)
