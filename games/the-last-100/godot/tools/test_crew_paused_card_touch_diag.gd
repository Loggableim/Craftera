extends SceneTree
var received:Array=[]
func _initialize():call_deferred('_run')
func _record(event:InputEvent,path:String):
 if event is InputEventScreenTouch or event is InputEventMouseButton:
  received.append({'path':path,'event':event.get_class(),'pressed':event.pressed})
func _run():
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
 root.content_scale_size=Vector2i(1280,720)
 root.size=Vector2i(800,360)
 Last100RunState.reset()
 Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'}])
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 root.add_child(scene)
 var water=scene._attach_water_treatment_view()
 var actions=scene.get_node('ScavengeDemo')
 actions._offline_workshop=true
 var network=scene.get_node('NetworkOverlay')
 network._mobile_controls=true
 network.set_systems_panel_visible(false)
 network._layout_toggles(true)
 for i in range(5):await process_frame
 actions._layout_column()
 var prior=scene.get_node_or_null('InhabitantStrip')
 if prior:scene.remove_child(prior);prior.queue_free()
 Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
 Last100BunkerInhabitants._ensure_supply_watch(scene)
 actions.water_treatment_requested.emit();water._operator.item_selected.emit(1);water._back.pressed.emit()
 var deadline=Time.get_ticks_msec()+10000
 var worktex=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'work')
 while Time.get_ticks_msec()<deadline:
  await process_frame
  var holder=scene.get_node_or_null('BunkerShell/InhabitantBodies')
  if holder and holder.get_child_count()>0:
   var b=holder.get_child(0)
   if b.get_meta('job_room').name=='room.water-treatment' and b.get_node('Sprite').texture==worktex:break
 Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
 await create_timer(0.7).timeout
 var strip=scene.get_node('InhabitantStrip')
 var all_ok=true
 for dimensions in [Vector2i(800,360),Vector2i(2392,1080)]:
  root.size=dimensions
  actions._layout_column()
  for i in range(5):await process_frame
  received.clear()
  var list=strip.find_child('InhabitantList',true,false)
  var card:Control=null
  for child in list.get_children():
   if child.get_meta('person_id','')=='ash':card=child
  if card==null:push_error('missing ID card');quit(1);return
  var ratio=float(root.size.y)/root.get_visible_rect().size.y
  var canvas_point=card.get_global_rect().get_center()
  var physical=canvas_point*ratio
  var hits=[]
  for n in scene.find_children('*','Control',true,false):
   if n.is_visible_in_tree() and n.get_global_rect().has_point(canvas_point):
    var ancestor=n.get_parent()
    while ancestor and not ancestor is CanvasLayer:ancestor=ancestor.get_parent()
    hits.append({'path':str(scene.get_path_to(n)),'rect':str(n.get_global_rect()),'filter':n.mouse_filter,'layer':ancestor.layer if ancestor else 'none'})
   var callback=_record.bind(str(scene.get_path_to(n)))
   if not n.gui_input.is_connected(callback):n.gui_input.connect(callback)
  var layers=[]
  for layer in scene.find_children('*','CanvasLayer',true,false):
   if layer.visible:layers.append({'name':str(scene.get_path_to(layer)),'layer':layer.layer})
  print('DIAG screen=',root.size,' visible=',root.get_visible_rect(),' scale_ratio=',ratio,' card=',card.get_global_rect(),' canvas_point=',canvas_point,' physical=',physical,' hits=',hits,' layers=',layers)
  for down in [true,false]:
   var event=InputEventScreenTouch.new();event.index=3;event.position=physical;event.pressed=down
   root.push_input(event,false);await process_frame
  var id=str(strip.get_meta('selected_person',''))
  var detail=strip.find_child('InhabitantDetail',true,false)
  var post=strip.find_child('CrewDetailPost',true,false)
  print('DIAG_RESULT screen=',root.size,' selected=',id,' detail_visible=',detail.is_visible_in_tree(),' post=',post.text,' received=',received,' hovered=',root.gui_get_hovered_control())
  all_ok=all_ok and id=='ash' and detail.is_visible_in_tree()
  Last100BunkerInhabitants._close_crew_detail(strip,false)
 scene.queue_free();quit(0 if all_ok else 1)
