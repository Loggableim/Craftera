extends SceneTree
func _initialize(): call_deferred('_run')
func _run():
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 for i in range(5): await process_frame
 var shell=scene.get_node('BunkerShell')
 var p={'id':'probe','displayName':'Probe','roleTag':'scavenge'}
 var a={'probe':{'room':'room.ventilation','label':'Air','active':true}}
 var b={'probe':{'room':'room.water-treatment','label':'Water','active':true}}
 Last100BunkerInhabitants._render_crew(scene,[p],a,true)
 var before=shell.get_node('InhabitantBodies').get_child(0)
 var rig=before.has_node('CrewRigPreview')
 Last100BunkerInhabitants._render_crew(scene,[p],b,true)
 var after=shell.get_node('InhabitantBodies').get_child(0)
 var x:float=after.global_position.x
 print('RIG_GUARD has_rig=',rig,' immediate_water=',x < -8.0,' x=',x)
 scene.queue_free();quit(0 if rig and x < -8.0 else 1)
