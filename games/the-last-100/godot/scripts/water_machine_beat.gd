extends Node
## Presentation-only feedback for a confirmed local water worker.

var _filter: CSGBox3D
var _original: Material
var _working: Material
var _actor: Node
var _generation := 0

func configure(filter: CSGBox3D) -> void:
 _filter = filter
 _original = filter.material
 var tint := StandardMaterial3D.new()
 if _original is StandardMaterial3D:
  tint = _original.duplicate() as StandardMaterial3D
 tint.albedo_color = Color(0.28, 0.48, 0.48)
 tint.emission_enabled = true
 tint.emission = Color(0.08, 0.30, 0.30)
 tint.emission_energy_multiplier = 0.35
 _working = tint

func bind(actor: Node) -> void:
 reset()
 _generation += 1
 var generation := _generation
 _actor = actor
 actor.tree_exiting.connect(func() -> void:
  if generation == _generation:
   reset()
 , CONNECT_ONE_SHOT)

func phase(actor: Node, working: bool) -> void:
 if not is_instance_valid(_actor) or actor != _actor:
  return
 if is_instance_valid(_filter) and not get_tree().paused and working:
  _filter.material = _working
  var room := _filter.get_parent().get_parent()
  var backdrop := room.get_node_or_null("RoomBackdrop") as Sprite3D
  if backdrop:
   backdrop.modulate = Color(0.90, 1.12, 1.12)
 else:
  reset()

func reset() -> void:
 if is_instance_valid(_filter):
  _filter.material = _original
  var room := _filter.get_parent().get_parent()
  var backdrop := room.get_node_or_null("RoomBackdrop") as Sprite3D
  if backdrop:
   backdrop.modulate = Color.WHITE

func _notification(what: int) -> void:
 if what == NOTIFICATION_PAUSED or what == NOTIFICATION_APPLICATION_PAUSED or what == NOTIFICATION_EXIT_TREE:
  reset()
