extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func tap(control:Control):
 var ratio=float(root.size.y)/root.get_visible_rect().size.y
 var point=control.get_global_rect().get_center()*ratio
 for down in [true,false]:
  var event=InputEventScreenTouch.new();event.index=3;event.position=point;event.pressed=down
  root.push_input(event,false);await process_frame
func body(scene):
 var holder=scene.get_node_or_null('BunkerShell/InhabitantBodies')
 if holder:
  for n in holder.get_children():
   if n.get_meta('person_id','')=='ash':return n
 return null
func rect(camera,item,size):
 var result=Rect2();var first=true
 var scale:Vector3=item.global_basis.get_scale()
 for x in [-size.x*0.5,size.x*0.5]:
  for y in [-size.y*0.5,size.y*0.5]:
   var point:Vector2=camera.unproject_position(item.global_position+camera.global_basis.x*x*scale.x+camera.global_basis.y*y*scale.y)
   if first:result=Rect2(point,Vector2.ZERO);first=false
   else:result=result.expand(point)
 return result
func _run():
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
 root.content_scale_size=Vector2i(1280,720)
 for dimensions in [Vector2i(800,360),Vector2i(2392,1080)]:
  Last100RunState.reset()
  Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash','roleTag':'scavenge'}])
  root.size=dimensions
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
  var rig:Node3D=scene.get_node('CameraRig');rig.set_process(false);rig.rotation_degrees=Vector3(-4,5,0);rig.position.y=7.5
  var camera:Camera3D=rig.get_node('Camera3D');camera.size=19.5
  var existing=scene.get_node_or_null('InhabitantStrip')
  if existing:scene.remove_child(existing);existing.queue_free()
  Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
  Last100BunkerInhabitants._ensure_supply_watch(scene)
  actions.water_treatment_requested.emit();water._operator.item_selected.emit(1);water._back.pressed.emit()
  var deadline=Time.get_ticks_msec()+10000
  var worktex=Last100BewohnerPortrait.texture_for(Last100RunState.get_crew_roster()[0],'work')
  while Time.get_ticks_msec()<deadline:
   await process_frame
   var b=body(scene)
   if b and b.get_meta('job_room').name=='room.water-treatment' and b.get_node('Sprite').texture==worktex:break
  var before=body(scene)
  check(before!=null and before.get_node('Sprite').texture==worktex,'initial work missing')
  var strip=scene.get_node('InhabitantStrip')
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=true
  await create_timer(0.7).timeout
  var paused=body(scene)
  var position:Vector3=paused.global_position
  var list=strip.find_child('InhabitantList',true,false)
  var card:Control=null
  for child in list.get_children():
   if child.get_meta('person_id','')=='ash':card=child
  check(card!=null,'paused Ash card missing')
  if card==null:scene.queue_free();quit(1);return
  var card_events=[]
  card.gui_input.connect(func(event):
   if event is InputEventScreenTouch and event.pressed:card_events.append(event.get_class())
  )
  await tap(card)
  var post:Label=strip.find_child('CrewDetailPost',true,false)
  check(strip.get_meta('selected_person','')=='ash' and post.is_visible_in_tree() and post.text=='Water · paused','paused detail identity/status')
  check(card_events.has('InputEventScreenTouch'),'card did not receive ScreenTouch')
  var back:Button=strip.find_child('InhabitantDetailBack',true,false)
  await tap(back)
  var detail:Control=strip.find_child('InhabitantDetail',true,false)
  check(not detail.visible,'screen touch back failed')
  Last100BunkerInhabitants._fit_mobile_strip(scene)
  var panel:Rect2=strip.find_child('InhabitantPanel',true,false).get_global_rect()
  var sprite:Sprite3D=paused.get_node('Sprite')
  var label:Label3D=paused.get_node('Name')
  var font:Font=label.font if label.font else ThemeDB.fallback_font
  var labelsize=font.get_multiline_string_size(label.text,HORIZONTAL_ALIGNMENT_CENTER,-1,label.font_size)+Vector2.ONE*float(label.outline_size*2)
  var sb:Rect2=rect(camera,sprite,Vector2(sprite.texture.get_size())*sprite.pixel_size)
  var lb:Rect2=rect(camera,label,labelsize*label.pixel_size)
  check(not panel.intersects(sb) and not panel.intersects(lb),'paused bounds overlap panel')
  var home:Vector3=paused.get_meta('home_pos')
  Last100RunState.room_devices['devices']['device.water-pumps']['onFire']=false
  deadline=Time.get_ticks_msec()+6000
  var got=false
  while Time.get_ticks_msec()<deadline:
   await process_frame
   var b=body(scene)
   if b and b.get_meta('supply_active') and b.get_node('Sprite').texture==worktex:
    got=absf(b.position.x-(home.x+0.25))<0.03;break
  check(got,'resume original home/work failed')
  print('FORMAT ',dimensions,' pause=',position,' panel=',panel,' sprite=',sb,' label=',lb,' card_touch=',card_events,' screen_touch_back=',not detail.visible,' home=',home,' resumed_work=',got)
  scene.queue_free();for i in range(3):await process_frame
 print('RESULT failures=',failures,' gate=desktop_manual_mobile')
 quit(1 if not failures.is_empty() else 0)
