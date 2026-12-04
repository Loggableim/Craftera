extends SceneTree
var events=[]
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func tap_root(pos:Vector2):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=pos;ev.pressed=down
  root.push_input(ev,false);await process_frame
 await process_frame
func tap_engine(pos:Vector2):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=pos;ev.pressed=down
  Input.parse_input_event(ev);await process_frame
 await process_frame
func popup_point(pop:PopupMenu,ratio:Vector2)->Vector2:
 var font:Font=pop.get_theme_font('font')
 var size=pop.get_theme_font_size('font_size')
 var line=maxf(font.get_height(size)+pop.get_theme_constant('v_separation'),48.0/ratio.y)
 return (Vector2(pop.position)+Vector2(pop.size.x*0.5,line*1.5))*ratio
func watch(event:InputEvent):
 if event is InputEventScreenTouch or event is InputEventMouseButton:events.append(event.get_class()+(' down' if event.pressed else ' up'))
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS;root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND;root.content_scale_size=Vector2i(1280,720);root.size=Vector2i(800,360)
 print('SETTINGS project_mouse=',ProjectSettings.get_setting('input_devices/pointing/emulate_mouse_from_touch'),' runtime_mouse=',Input.emulate_mouse_from_touch,' root_embedded=',root.gui_embed_subwindows,' android=',OS.has_feature('android'),' display=',DisplayServer.get_name())
 Last100RunState.set_crew_roster([{'id':'ash','displayName':'Ash'}])
 var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate();root.add_child(scene)
 for i in range(8):await process_frame
 var dorm=scene.get_node('DormitoryView');var actions=scene.get_node('ScavengeDemo')
 var ratio=Vector2(root.size)/root.get_visible_rect().size
 actions.dormitory_requested.emit();await process_frame
 var marker:Button=dorm._bed_markers.get_child(0)
 await tap_root(marker.get_global_rect().get_center()*ratio)
 var dp:PopupMenu=dorm._chooser
 check(dp.visible,'dorm popup not visible')
 dp.window_input.connect(watch)
 var point=popup_point(dp,ratio)
 events.clear();await tap_root(point)
 var root_selected=Last100RunState.dormitory_state().beds[0]=='ash'
 print('DORM_ROOT point=',point,' events=',events,' selected=',root_selected,' popup_visible=',dp.visible)
 events.clear();await tap_engine(point)
 var engine_selected=Last100RunState.dormitory_state().beds[0]=='ash'
 print('DORM_ENGINE point=',point,' events=',events,' selected=',engine_selected,' popup_visible=',dp.visible)
 check(engine_selected,'engine touch did not assign bed')
 dorm._back.pressed.emit()
 var water=scene.get_node('VentilationView2') if scene.has_node('VentilationView2') else null
 # Select the actual water view by station resource, not generated node numbering.
 for child in scene.get_children():
  if child.has_method('configure_station') and child.get('_resource')=='water':water=child
 check(water!=null,'water panel missing')
 actions.water_treatment_requested.emit();await process_frame
 var opt:OptionButton=water._operator
 await tap_root(opt.get_global_rect().get_center()*ratio)
 var wp:PopupMenu=opt.get_popup()
 check(wp.visible,'water option popup not visible')
 wp.window_input.connect(watch)
 var wpoint=popup_point(wp,ratio)
 events.clear();await tap_root(wpoint)
 var root_water=Last100RunState.water_treatment_state().operatorId=='ash'
 print('WATER_ROOT point=',wpoint,' events=',events,' selected=',root_water,' popup_visible=',wp.visible)
 events.clear();await tap_engine(wpoint)
 var engine_water=Last100RunState.water_treatment_state().operatorId=='ash'
 print('WATER_ENGINE point=',wpoint,' events=',events,' selected=',engine_water,' popup_visible=',wp.visible)
 check(engine_water,'engine touch did not assign water')
 print('RESULT failures=',failures,' gate=android_feature_simulation')
 scene.queue_free();quit(1 if not failures.is_empty() else 0)
