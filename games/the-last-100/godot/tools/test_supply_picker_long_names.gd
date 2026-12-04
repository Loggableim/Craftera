extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func tap(pos:Vector2,engine:bool):
 for down in [true,false]:
  var ev=InputEventScreenTouch.new();ev.index=0;ev.position=pos;ev.pressed=down
  if engine:Input.parse_input_event(ev)
  else:root.push_input(ev,false)
  await process_frame
 await process_frame
func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS;root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND;root.content_scale_size=Vector2i(1280,720)
 var long_name='Alexandria Verylongname Eight The Remarkably Patient Water Specialist'.repeat(3)
 if OS.get_cmdline_user_args().has('short'):long_name='Ash'
 for dimensions in [Vector2i(800,360),Vector2i(960,540)]:
  for resource in ['air','water','food']:
   Last100RunState.reset()
   Last100RunState.set_crew_roster([{'id':'one','displayName':long_name,'roleTag':'scavenge'},{'id':'two','displayName':long_name+' Mira','roleTag':'repair'}])
   Last100RunState.set_built_room_ids(['room.hydroponics'])
   root.size=dimensions
   var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate();root.add_child(scene)
   for i in range(8):await process_frame
   var actions=scene.get_node('ScavengeDemo')
   var view=null
   for child in scene.get_children():
    if child.has_method('configure_station') and child.get('_resource')==resource:view=child
   if view==null:check(false,'missing view '+resource);scene.queue_free();continue
   if resource=='air':actions.ventilation_requested.emit()
   elif resource=='water':actions.water_treatment_requested.emit()
   else:actions.hydroponics_requested.emit()
   await process_frame
   var ratio=Vector2(root.size)/root.get_visible_rect().size
   var opt:OptionButton=view._operator
   var opt_rect=opt.get_global_rect()
   await tap(opt_rect.get_center()*ratio,false)
   var pop:PopupMenu=opt.get_popup()
   check(pop.visible and pop.get_item_count()==3,'popup not open '+resource)
   if not pop.visible:scene.queue_free();continue
   var popup_rect=Rect2(Vector2(pop.position),Vector2(pop.size))
   var viewport=root.get_visible_rect()
   var font:Font=pop.get_theme_font('font')
   var fs=pop.get_theme_font_size('font_size')
   var line=maxf(font.get_height(fs)+pop.get_theme_constant('v_separation'),48.0/ratio.y)
   var logical=Vector2(pop.position)+Vector2(minf(pop.size.x*0.5,maxf(4.0,viewport.size.x-float(pop.position.x)-4.0)),line*2.5)
   print('PICKER size=',dimensions,' resource=',resource,' option=',opt_rect,' popup=',popup_rect,' viewport=',viewport,' whole=',viewport.encloses(popup_rect),' item1=',pop.get_item_text(1),' item2=',pop.get_item_text(2),' ids=',opt.get_item_metadata(1),'/',opt.get_item_metadata(2),' point=',logical*ratio)
   check(viewport.encloses(popup_rect),'popup overflow '+resource+' '+str(dimensions))
   check(viewport.encloses(opt_rect),'option control overflow '+resource+' '+str(dimensions))
   check(pop.get_item_text(1)!=pop.get_item_text(2),'indistinguishable names '+resource)
   if OS.get_cmdline_user_args().has('short'):check(pop.get_item_text(1)=='Ash' and pop.get_item_text(2)=='Ash Mira','short names changed')
   await tap(logical*ratio,true)
   var id=''
   if resource=='air':id=Last100RunState.ventilation_state().operatorId
   elif resource=='water':id=Last100RunState.water_treatment_state().operatorId
   else:id=Last100RunState.hydroponics_state().operatorId
   check(id=='two','wrong selected ID '+resource+' got '+id)
   await tap(view._back.get_global_rect().get_center()*ratio,false)
   if resource=='air':actions.ventilation_requested.emit()
   elif resource=='water':actions.water_treatment_requested.emit()
   else:actions.hydroponics_requested.emit()
   await process_frame
   check(str(view._operator.get_selected_metadata())=='two','reopened UI ID wrong '+resource)
   check(Last100RunState.load_from_disk(),'disk reload failed '+resource)
   if resource=='air':id=Last100RunState.ventilation_state().operatorId
   elif resource=='water':id=Last100RunState.water_treatment_state().operatorId
   else:id=Last100RunState.hydroponics_state().operatorId
   check(id=='two','disk ID wrong '+resource)
   print('SELECT_SECOND size=',dimensions,' resource=',resource,' selected=',id,' option_reopen=',view._operator.get_selected_metadata())
   await tap(view._operator.get_global_rect().get_center()*ratio,false)
   pop=view._operator.get_popup()
   check(pop.visible and view._operator.get_item_metadata(1)=='one','first option missing')
   font=pop.get_theme_font('font')
   fs=pop.get_theme_font_size('font_size')
   line=maxf(font.get_height(fs)+pop.get_theme_constant('v_separation'),48.0/ratio.y)
   logical=Vector2(pop.position)+Vector2(minf(pop.size.x*0.5,maxf(4.0,viewport.size.x-float(pop.position.x)-4.0)),line*1.5)
   await tap(logical*ratio,true)
   if resource=='air':id=Last100RunState.ventilation_state().operatorId
   elif resource=='water':id=Last100RunState.water_treatment_state().operatorId
   else:id=Last100RunState.hydroponics_state().operatorId
   check(id=='one','wrong first selected ID '+resource+' got '+id)
   await tap(view._back.get_global_rect().get_center()*ratio,false)
   if resource=='air':actions.ventilation_requested.emit()
   elif resource=='water':actions.water_treatment_requested.emit()
   else:actions.hydroponics_requested.emit()
   await process_frame
   check(str(view._operator.get_selected_metadata())=='one','first reopened ID wrong '+resource)
   check(Last100RunState.load_from_disk(),'first disk reload failed '+resource)
   if resource=='air':id=Last100RunState.ventilation_state().operatorId
   elif resource=='water':id=Last100RunState.water_treatment_state().operatorId
   else:id=Last100RunState.hydroponics_state().operatorId
   check(id=='one','first disk ID wrong '+resource)
   print('SELECT_FIRST size=',dimensions,' resource=',resource,' selected=',id,' option_reopen=',view._operator.get_selected_metadata())
   scene.queue_free();for i in range(3):await process_frame
 var audio=root.get_node_or_null('Last100Audio');if audio:audio.stop_music()
 for i in range(3):await process_frame
 print('RESULT failures=',failures,' gate=android_feature_simulation')
 quit(1 if not failures.is_empty() else 0)
