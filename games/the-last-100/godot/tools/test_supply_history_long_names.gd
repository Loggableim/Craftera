extends SceneTree
var failures=[]
func _initialize():call_deferred('_run')
func check(v:bool,msg:String):
 if not v:failures.append(msg);push_error(msg)
func receipt(resource:String)->Dictionary:
 if resource=='air':return Last100RunState.ventilation_state().lastDay
 if resource=='water':return Last100RunState.water_treatment_state().lastDay
 return Last100RunState.hydroponics_state().lastDay

func swipe_up(scroll: ScrollContainer, scale_factor: float) -> void:
 var rect := scroll.get_global_rect()
 var start := Vector2(rect.get_center().x, rect.end.y - 12) * scale_factor
 var finish := Vector2(rect.get_center().x, rect.position.y + 12) * scale_factor
 var touch := InputEventScreenTouch.new()
 touch.position = start
 touch.pressed = true
 Input.parse_input_event(touch)
 await process_frame
 for part in range(1, 7):
  var drag := InputEventScreenDrag.new()
  drag.position = start.lerp(finish, float(part) / 6.0)
  drag.relative = (finish - start) / 6.0
  Input.parse_input_event(drag)
  await process_frame
 var release := InputEventScreenTouch.new()
 release.position = finish
 Input.parse_input_event(release)
 await process_frame

func _run():
 if FileAccess.file_exists(Last100RunState.SAVE_PATH):push_error('need isolated profile');quit(1);return
 OS.set_environment('LAST100_SIDECAR_URL','http://127.0.0.1:1')
 root.content_scale_mode=Window.CONTENT_SCALE_MODE_CANVAS_ITEMS;root.content_scale_aspect=Window.CONTENT_SCALE_ASPECT_EXPAND;root.content_scale_size=Vector2i(1280,720)
 var long_name='Alexandria Verylongname Eight The Remarkably Patient Water Specialist'.repeat(3)
 for dimensions in [Vector2i(800,360),Vector2i(960,540)]:
  Last100RunState.reset();Last100RunState.survival_chips_seeded=true
  var people=[]
  for i in range(6):people.append({'id':'p'+str(i),'displayName':long_name+' PERSON '+str(i),'roleTag':'scavenge'})
  Last100RunState.set_crew_roster(people,false);Last100RunState.set_built_room_ids(['room.hydroponics'])
  Last100RunState.survival_chips.power=100;Last100RunState.survival_chips.water=40
  check(Last100RunState.set_ventilation_operator('p0') and Last100RunState.set_water_treatment_operator('p1') and Last100RunState.set_hydroponics_operator('p2'),'initial assignments')
  var day_before=Last100RunState.day
  var outcome=Last100RunState.advance_android_day(day_before)
  check(outcome.ok and outcome.shift.active and outcome.waterShift.active and outcome.foodShift.active,'initial day shifts failed')
  var expected_day=Last100RunState.day
  root.size=dimensions
  var scene=(load('res://scenes/bunker_cutaway.tscn') as PackedScene).instantiate();root.add_child(scene)
  for i in range(8):await process_frame
  var actions=scene.get_node('ScavengeDemo')
  for idx in range(3):
   var resource=['air','water','food'][idx]
   var view=null
   for child in scene.get_children():
    if child.has_method('configure_station') and child.get('_resource')==resource:view=child
   check(view!=null,'missing '+resource)
   if resource=='air':actions.ventilation_requested.emit()
   elif resource=='water':actions.water_treatment_requested.emit()
   else:actions.hydroponics_requested.emit()
   await process_frame
   var option:OptionButton=view._operator
   var new_index=idx+4
   check(option.get_item_metadata(new_index)=='p'+str(idx+3),'picker metadata '+resource)
   option.item_selected.emit(new_index)
   check(Last100RunState.save() and Last100RunState.load_from_disk(),'save reload '+resource)
   var history=receipt(resource)
   check(history.get('operatorId')=='p'+str(idx) and history.get('operatorNameAtShift')==people[idx].displayName and history.get('day')==expected_day and history.get('active')==true,'historical data drift '+resource)
   view.apply_snapshot(scene._supply_shift_snapshot(resource));for j in range(3):await process_frame
   check(view._operator.get_selected_metadata()=='p'+str(idx+3),'current ID drift '+resource)
   var result:Label=view._result
   var viewport=root.get_visible_rect()
   var bounds:Rect2=result.get_global_rect()
   var scroll := result.get_parent() as ScrollContainer
   var back := view.get_node('Screen/Back') as Button
   check(viewport.encloses(option.get_global_rect()) and viewport.encloses(back.get_global_rect()),'picker or back outside viewport '+resource)
   check(result.text.contains(people[idx].displayName) and result.text.contains('Day '+str(expected_day)),'receipt text incorrect '+resource)
   check(scroll != null and scroll.is_visible_in_tree() and viewport.encloses(scroll.get_global_rect()),'receipt inaccessible '+resource+' '+str(dimensions))
   if scroll != null:
    check(scroll.get_global_rect().has_point(bounds.position) and not scroll.get_global_rect().intersects(option.get_global_rect()),'receipt starts out of view or covers picker '+resource)
    var bar := scroll.get_v_scroll_bar()
    var maximum := int(ceilf(bar.max_value - bar.page))
    check(maximum > 0,'long receipt did not exercise scrolling '+resource)
    var scale_factor := minf(dimensions.x / viewport.size.x, dimensions.y / viewport.size.y)
    for swipe in range(3):
     if scroll.scroll_vertical >= maximum - 1:break
     await swipe_up(scroll, scale_factor)
    check(scroll.scroll_vertical >= maximum - 1 and result.get_global_rect().end.y <= scroll.get_global_rect().end.y + 1,'touch cannot reach end of receipt %s (%d / %d)' % [resource, scroll.scroll_vertical, maximum])
    check(view._operator.get_selected_metadata()=='p'+str(idx+3),'touch scroll changed operator '+resource)
    view.close();view.open(scene._supply_shift_snapshot(resource));await process_frame
    check(scroll.scroll_vertical == 0,'reopened receipt should start at top '+resource)
    print('HISTORY size=',dimensions,' resource=',resource,' scroll_range=',maximum)
   view.close()
  scene.queue_free();for j in range(3):await process_frame
 var audio=root.get_node_or_null('Last100Audio');if audio:audio.stop_music()
 for i in range(3):await process_frame
 print('RESULT failures=',failures,' gate=android_feature_simulation')
 quit(1 if not failures.is_empty() else 0)
