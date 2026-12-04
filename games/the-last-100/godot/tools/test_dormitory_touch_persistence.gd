extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func tap_at(p:Vector2):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=p;ev.pressed=down
  root.push_input(ev,false);await process_frame
 await process_frame
func tap_control(c:Control):
 var ratio=Vector2(root.size)/root.get_visible_rect().size
 var point=c.get_global_rect().get_center()*ratio
 print('TOUCH control=',c.text if c is Button else c.name,' logical=',c.get_global_rect(),' physical=',point)
 await tap_at(point)
func _run():
 var args=OS.get_cmdline_user_args()
 var is_read=args.has('read')
 var dimensions=Vector2i(960,540) if args.has('960') else Vector2i(800,360)
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS
 root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND
 root.content_scale_size=Vector2i(1280,720)
 root.size=dimensions
 Input.emulate_mouse_from_touch=true
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 if not is_read:
  if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need empty profile');quit(1);return
  Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash'},{'id':'mira','displayName':'Mira'}])
  Last100RunState.set_materials({'wood':4,'metal':2})
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
 var launch=scene.get_node('ScavengeDemo');launch._offline_workshop=true
 var overlay=scene.get_node('NetworkOverlay');overlay._mobile_controls=true
 root.add_child(scene)
 for i in range(10):await process_frame
 launch._layout_column();overlay._layout_toggles(true)
 var view=scene.get_node_or_null('DormitoryView')
 if view==null:push_error('native Android view missing');quit(1);return
 var rig=scene.get_node('CameraRig');rig.rotation_degrees=Vector3(-4,5,0);rig.position.y=7.5;rig._pan_target=rig.position;rig.camera.size=19.5;rig._zoom_target=19.5
 await process_frame
 var room=scene.get_node('BunkerShell/Rooms/room.dormitory')
 var ratio=Vector2(root.size)/root.get_visible_rect().size
 var location:Vector2=rig.camera.unproject_position(room.to_global(Vector3(0,0,2.9)))*ratio
 await tap_at(location)
 check(view._screen.visible,'room touch did not open')
 if is_read:
  var state=Last100RunState.dormitory_state()
  check(state.capacity==6 and state.beds[4]=='ash','restored state mismatch')
  check(view._bed_markers.get_child_count()==6 and view._bed_markers.get_child(4).text=='Ash','restored UI missing Ash')
  check(not view._upgrade.visible and Last100RunState.material_amount('wood')==0 and Last100RunState.material_amount('metal')==0,'restored cost mismatch')
  print('REOPEN size=',dimensions,' state=',state,' label=',view._bed_markers.get_child(4).text,' materials=',Last100RunState.get_materials())
 else:
  check(Last100RunState.dormitory_state().capacity==4 and view._bed_markers.get_child_count()==4,'initial bed count')
  await tap_control(view._upgrade)
  check(Last100RunState.dormitory_state().capacity==6 and view._bed_markers.get_child_count()==6,'upgrade touch failed')
  check(Last100RunState.material_amount('wood')==0 and Last100RunState.material_amount('metal')==0,'upgrade cost incorrect')
  await tap_control(view._bed_markers.get_child(4))
  var pop=view._chooser
  print('POPUP visible=',pop.visible,' pos=',pop.position,' size=',pop.size,' items=',pop.item_count,' item_rect_api=',pop.has_method('get_item_rect'),' embedded=',root.gui_embed_subwindows)
  check(pop.visible and pop.item_count>=2 and pop.get_item_text(1)=='Ash','bed chooser missing Ash')
  var item=Rect2()
  if pop.has_method('get_item_rect'):item=pop.call('get_item_rect',1)
  else:
   var font:Font=pop.get_theme_font('font')
   var fs=pop.get_theme_font_size('font_size')
   var line=maxf(font.get_height(fs)+pop.get_theme_constant('v_separation'),48.0/ratio.y)
   item=Rect2(0,line, float(pop.size.x),line)
  var pos:Vector2=(Vector2(pop.position)+item.get_center())*ratio
  print('POPUP_TOUCH item=',item,' physical=',pos)
  var popup_events=[]
  pop.window_input.connect(func(event):
   if event is InputEventScreenTouch or event is InputEventMouseButton:popup_events.append(event.get_class())
  )
  await tap_at(pos)
  print('POPUP_ROOT_RESULT beds=',Last100RunState.dormitory_state().beds,' visible=',pop.visible,' events=',popup_events,' viewport=',pop.get_visible_rect())
  if Last100RunState.dormitory_state().beds[4]!='ash' and pop.visible:
   for down in [true,false]:
    var ev=InputEventScreenTouch.new();ev.index=0;ev.position=item.get_center();ev.pressed=down
    pop.push_input(ev,false);await process_frame
   print('POPUP_DIRECT_RESULT beds=',Last100RunState.dormitory_state().beds,' visible=',pop.visible,' events=',popup_events)
  if Last100RunState.dormitory_state().beds[4]!='ash' and pop.visible:
   for down in [true,false]:
    var ev=InputEventScreenTouch.new();ev.index=0;ev.position=pos;ev.pressed=down
    Input.parse_input_event(ev);await process_frame
   print('POPUP_INPUT_RESULT beds=',Last100RunState.dormitory_state().beds,' visible=',pop.visible,' events=',popup_events)
  check(Last100RunState.dormitory_state().beds[4]=='ash','real popup touch did not assign Ash')
  print('WRITE size=',dimensions,' state=',Last100RunState.dormitory_state(),' feedback=',view._feedback.text,' materials=',Last100RunState.get_materials())
 print('RESULT failures=',failures,' phase=',('read' if is_read else 'write'))
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
