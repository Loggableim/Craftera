extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func tap_root(p:Vector2):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=p;ev.pressed=down
  root.push_input(ev,false);await process_frame
 await process_frame
func tap_engine(p:Vector2):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=p;ev.pressed=down
  Input.parse_input_event(ev);await process_frame
 await process_frame
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS;root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND;root.content_scale_size=Vector2i(1280,720)
 var long_name='Alexandria Verylongname Eight The Remarkably Patient Water Specialist'
 if OS.get_cmdline_user_args().has('extreme'):long_name=long_name.repeat(3)
 for dimensions in [Vector2i(800,360),Vector2i(960,540)]:
  Last100RunState.reset()
  Last100RunState.set_crew_roster([{'id':'long-id','displayName':long_name,'roleTag':'scavenge'},{'id':'second-id','displayName':long_name+' / Mira','roleTag':'repair'}])
  root.size=dimensions
  var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate()
  var actions=scene.get_node('ScavengeDemo');actions._offline_workshop=true
  var network=scene.get_node('NetworkOverlay');network._mobile_controls=true
  root.add_child(scene)
  for i in range(8):await process_frame
  actions._layout_column();network._layout_toggles(true)
  var view=scene.get_node('DormitoryView')
  var strip=scene.get_node_or_null('InhabitantStrip')
  if strip:scene.remove_child(strip);strip.queue_free()
  Last100BunkerInhabitants._render_crew(scene,Last100RunState.get_crew_roster(),Last100BunkerInhabitants._mobile_supply_assignments(),true)
  strip=scene.get_node('InhabitantStrip')
  actions.dormitory_requested.emit();await process_frame
  var ratio=Vector2(root.size)/root.get_visible_rect().size
  var marker:Button=view._bed_markers.get_child(0)
  await tap_root(marker.get_global_rect().get_center()*ratio)
  var popup:PopupMenu=view._chooser
  check(popup.visible and not popup.get_item_text(1).is_empty() and view._resident_ids[1]=='long-id' and view._resident_ids[2]=='second-id','popup name/identity')
  var font:Font=popup.get_theme_font('font')
  var fs=popup.get_theme_font_size('font_size')
  var textwidth=font.get_string_size(long_name,HORIZONTAL_ALIGNMENT_LEFT,-1,fs).x
  var line=maxf(font.get_height(fs)+popup.get_theme_constant('v_separation'),48.0/ratio.y)
  var logical=Vector2(popup.position)+Vector2(minf(popup.size.x*0.5,maxf(4.0,root.get_visible_rect().size.x-float(popup.position.x)-4.0)),line*1.5)
  var point=logical*ratio
  var popup_rect=Rect2(Vector2(popup.position),Vector2(popup.size))
  var viewport=root.get_visible_rect()
  check(viewport.encloses(popup_rect),'popup exceeds viewport '+str(dimensions))
  check(popup.get_item_text(1)!=popup.get_item_text(2),'similar names indistinguishable')
  print('POPUP size=',dimensions,' rect=',popup_rect,' viewport=',viewport,' text_width=',textwidth,' item=',popup.get_item_text(1),' selectable_physical=',point,' whole_popup_inside=',viewport.encloses(popup_rect),' text_exceeds_popup=',textwidth>popup.size.x)
  await tap_engine(point)
  check(Last100RunState.dormitory_state().beds[0]=='long-id','long-name selection wrong ID')
  await tap_root(view._bed_markers.get_child(1).get_global_rect().get_center()*ratio)
  popup=view._chooser
  check(popup.visible and view._resident_ids[2]=='second-id','second named choice missing')
  font=popup.get_theme_font('font')
  fs=popup.get_theme_font_size('font_size')
  line=maxf(font.get_height(fs)+popup.get_theme_constant('v_separation'),48.0/ratio.y)
  logical=Vector2(popup.position)+Vector2(minf(popup.size.x*0.5,maxf(4.0,root.get_visible_rect().size.x-float(popup.position.x)-4.0)),line*2.5)
  await tap_engine(logical*ratio)
  check(Last100RunState.dormitory_state().beds[0]=='long-id' and Last100RunState.dormitory_state().beds[1]=='second-id','second similar name selected wrong ID')
  check(Last100RunState.load_from_disk() and Last100RunState.dormitory_state().beds[0]=='long-id' and Last100RunState.dormitory_state().beds[1]=='second-id','saved IDs not restored')
  await tap_root(view._back.get_global_rect().get_center()*ratio)
  actions.dormitory_requested.emit();await process_frame
  var current=view._bed_markers.get_child(0)
  check(current.text==long_name and Last100RunState.dormitory_state().beds[0]=='long-id' and Last100RunState.dormitory_state().beds[1]=='second-id' and view._bed_markers.get_child(1).text==long_name+' / Mira','reopen mismatch')
  print('BED size=',dimensions,' full_text=',current.text,' clipping=',current.text_overrun_behavior,' rect=',current.get_global_rect())
  await tap_root(view._back.get_global_rect().get_center()*ratio)
  var list=strip.find_child('InhabitantList',true,false)
  var card:Control=null
  for child in list.get_children():
   if child.get_meta('person_id','')=='long-id':card=child
  check(card!=null,'card missing')
  var card_rect:Rect2=card.get_global_rect()
  var card_label:Label=card.get_child(1)
  var card_text:String=card_label.text
  var card_clipped:bool=card_label.clip_text
  await tap_root(card_rect.get_center()*ratio)
  var name_label:Label=strip.find_child('InhabitantDetailText',true,false)
  check(strip.get_meta('selected_person','')=='long-id' and name_label.text==long_name,'detail full name or ID mismatch')
  print('CARD size=',dimensions,' id=',strip.get_meta('selected_person',''),' card=',card_rect,' card_text=',card_text,' clipped=',card_clipped,' detail_name=',name_label.text,' detail_visible=',name_label.is_visible_in_tree())
  scene.queue_free();for i in range(3):await process_frame
 var audio=root.get_node_or_null('Last100Audio')
 if audio and audio.has_method('stop_music'):audio.stop_music()
 for i in range(3):await process_frame
 print('RESULT failures=',failures,' gate=android_feature_simulation')
 quit(1 if not failures.is_empty() else 0)
