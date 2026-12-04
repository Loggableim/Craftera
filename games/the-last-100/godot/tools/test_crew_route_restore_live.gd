extends SceneTree
var reply={}
var failure=''
func _initialize(): call_deferred('_run')
func _until(test:Callable)->bool:
 var deadline=Time.get_ticks_msec()+12000
 while not test.call() and failure.is_empty() and Time.get_ticks_msec()<deadline:
  await process_frame
 return failure.is_empty() and test.call()
func _body(scene):
 var holder=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if holder:
  for n in holder.get_children():
   if n.get_meta('person_id','')=='mira': return n
 return null
func _cmd(client,kind,payload={})->bool:
 reply={}
 client.post_command(kind,payload)
 return await _until(func(): return reply.get('command',{}).get('type')==kind and reply.get('command',{}).get('ok')==true)
func _fail(message):
 push_error('FAIL '+message+' '+failure); quit(1)
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH) or OS.get_environment('LAST100_SIDECAR_URL').is_empty(): _fail('isolated profile/sidecar required');return
 Last100RunState.set_crew_roster([{'id':'mira','displayName':'Mira','archetype':'generalist'},{'id':'holt','displayName':'Holt','archetype':'generalist'},{'id':'ivy','displayName':'Ivy','archetype':'generalist'},{'id':'rook','displayName':'Rook','archetype':'expert'}])
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene); current_scene=scene
 var client=scene.get_node('HostReportStub/HostSidecarClient')
 client.snapshot_received.connect(func(v): if v.has('command'): reply=v)
 client.command_failed.connect(func(v): failure=v)
 if not await _until(func(): return client.connected and client.last_snapshot.get('work') is Dictionary and _body(scene)!=null): _fail('initial snapshot');return
 var resident=''
 for row in client.last_snapshot.work.residents:
  if row.get('clientResidentId')=='mira': resident=row.id
 if resident.is_empty(): _fail('missing unique host identity');return
 if bool(client.last_snapshot.get('paused',true)):
  if not await _cmd(client,'resume'): _fail('resume');return
 if not await _cmd(client,'save-checkpoint',{'name':'crew-route'}): _fail('save');return
 var saved_hash=str(reply.stateHash); var saved_epoch=str(reply.sessionEpoch)
 var before=_body(scene)
 if before.get_meta('job_room').name!='room.water-treatment': _fail('expected initial water');return
 var earlier_tweens=get_processed_tweens().duplicate()
 if not await _cmd(client,'assign-job',{'residentId':resident,'jobId':'job.circulate-air'}): _fail('assign air');return
 var air_hash=str(reply.stateHash)
 if not await _until(func(): return _body(scene)!=null and _body(scene).get_meta('job_room').name=='room.ventilation'): _fail('air projection');return
 var moving=_body(scene)
 var route_tweens=[]
 for tween in get_processed_tweens():
  if not earlier_tweens.has(tween): route_tweens.append(tween)
 if route_tweens.is_empty(): _fail('no route-associated tweens observed');return
 var start:Vector3=moving.global_position
 await create_timer(0.25).timeout
 var underway:Vector3=moving.global_position
 if underway.x-start.x<0.01: _fail('actual route did not start');return
 var moving_ref=weakref(moving)
 if not await _cmd(client,'restore-checkpoint',{'name':'crew-route'}): _fail('restore');return
 var restore_hash=str(reply.stateHash);var restore_epoch=str(reply.sessionEpoch)
 if restore_hash!=saved_hash or restore_epoch==saved_epoch: _fail('hash/epoch restore mismatch');return
 if not await _until(func(): return _body(scene)!=null and _body(scene).get_meta('job_room').name=='room.water-treatment'): _fail('restore projection');return
 var restored=_body(scene)
 var restore_pos:Vector3=restored.global_position
 for i in range(3): await process_frame
 if moving_ref.get_ref()!=null: _fail('old moving actor survived');return
 var old_valid=0
 for tween in route_tweens:
  if tween.is_valid(): old_valid+=1
 if old_valid != 0: _fail('old route-associated tween survived restore: '+str(old_valid));return
 if absf(restore_pos.x-(-12.25))>0.05: _fail('restore not immediate to water '+str(restore_pos));return
 if not await _cmd(client,'assign-job',{'residentId':resident,'jobId':'job.circulate-air'}): _fail('reassign air');return
 if str(reply.stateHash)!=air_hash: _fail('replay hash mismatch');return
 if not await _until(func(): return _body(scene)!=null and _body(scene).get_meta('job_room').name=='room.ventilation'): _fail('second projection');return
 var next=_body(scene)
 var next_start:Vector3=next.global_position
 await create_timer(0.25).timeout
 var next_end:Vector3=next.global_position
 if next_end.x-next_start.x<0.01: _fail('new context route did not move');return
 print('LIVE_PASS id=mira host=',resident,' saved_hash=',saved_hash,' assigned_hash=',air_hash,' restore_hash=',restore_hash,' old_epoch=',saved_epoch,' new_epoch=',restore_epoch,' initial_route=',start,'->',underway,' restored=',restore_pos,' old_freed=',moving_ref.get_ref()==null,' captured_tweens=',route_tweens.size(),' old_tweens_valid=',old_valid,' replay_route=',next_start,'->',next_end)
 scene.queue_free();quit(0)
