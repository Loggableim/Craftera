class_name Last100CrewBinder
extends RefCounted
## godot-presentation crew shell binder.
## apply_crew_snapshot(shell, snapshot) copies pointsRemaining, crewSize,
## and optional members onto labels. Buttons stay disabled.
## This does not call founding-crew rules and does not import the
## JavaScript kernel. Not a playable game.
##
## Snapshot keys:
##   pointsRemaining — number, shown as "Creation points N" (not gold)
##   crewSize — number, shown as "Crew size N"
##   members — optional array of { archetype, count }
## Missing keys stay an em dash.

const UNBOUND := "—"


static func apply_crew_snapshot(shell: Node, snapshot: Dictionary) -> void:
	if shell == null:
		return
	_set_labeled(shell, "BudgetLabel", "Creation points ", snapshot.get("pointsRemaining", null))
	_set_labeled(shell, "SizeLabel", "Crew size ", snapshot.get("crewSize", null))
	_set_members(shell, snapshot.get("members", null))
	_keep_buttons_disabled(shell)


static func _set_labeled(shell: Node, node_name: String, prefix: String, value) -> void:
	var label := shell.find_child(node_name, true, false) as Label
	if label == null:
		return
	if value is int or value is float:
		label.text = prefix + str(value)
	else:
		label.text = prefix + UNBOUND


static func _set_members(shell: Node, members) -> void:
	var label := shell.find_child("MembersLabel", true, false) as Label
	if label == null:
		return
	if not members is Array or members.is_empty():
		label.text = "Members " + UNBOUND
		return
	var parts: PackedStringArray = []
	for entry in members:
		if not entry is Dictionary:
			continue
		if not entry.has("archetype") or not (entry.get("count") is int or entry.get("count") is float):
			continue
		parts.append(str(entry["archetype"]) + " " + str(entry["count"]))
	if parts.is_empty():
		label.text = "Members " + UNBOUND
	else:
		label.text = "Members " + ", ".join(parts)


static func _keep_buttons_disabled(shell: Node) -> void:
	for node_name in ["GeneralistButton", "ExpertButton"]:
		var button := shell.find_child(node_name, true, false) as Button
		if button:
			button.disabled = true
