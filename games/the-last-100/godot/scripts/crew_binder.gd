class_name Last100CrewBinder
extends RefCounted
## godot-presentation crew shell binder.
## apply_crew_snapshot(shell, snapshot) copies pointsRemaining, crewSize,
## spent/budget, and optional members onto labels.
## Presentation-only Add generalist / Add expert can be enabled by the crew stub.
## This does not call founding-crew rules and does not import the
## JavaScript kernel. Not a playable game.
##
## Snapshot keys:
##   pointsRemaining — number, shown as "Creation points N" (not gold)
##   spent — optional spent creation points
##   budget — optional founding budget (default 100)
##   crewSize — number, shown as "Crew size N"
##   members — optional array of { archetype, count }
## Missing keys stay an em dash.

const UNBOUND := "—"
const GENERALIST_LABEL := "Add generalist (presentation)"
const EXPERT_LABEL := "Add expert (presentation)"


static func apply_crew_snapshot(shell: Node, snapshot: Dictionary) -> void:
	if shell == null:
		return
	_set_labeled(shell, "BudgetLabel", "Creation points ", snapshot.get("pointsRemaining", null))
	_set_labeled(shell, "SizeLabel", "Crew size ", snapshot.get("crewSize", null))
	_set_spent(shell, snapshot)
	_set_members(shell, snapshot.get("members", null))


static func set_presentation_add_buttons(shell: Node, enabled: bool) -> void:
	if shell == null:
		return
	for entry in [
		{
			"name": "GeneralistButton",
			"text": GENERALIST_LABEL,
			"tip": "Hire a generalist for 8 creation points (presentation). Creation points are not gold. Does not call founding-crew rules.",
		},
		{
			"name": "ExpertButton",
			"text": EXPERT_LABEL,
			"tip": "Hire an expert for 25 creation points (presentation). Creation points are not gold. Does not call founding-crew rules.",
		},
	]:
		var button := shell.find_child(str(entry["name"]), true, false) as Button
		if button == null:
			continue
		button.disabled = not enabled
		button.text = str(entry["text"])
		button.tooltip_text = str(entry["tip"]) if enabled else "Disabled. This shell does not add a resident."
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


static func set_roster_action_buttons(shell: Node, enabled: bool) -> void:
	if shell == null:
		return
	for entry in [
		{"name": "RemoveLastButton", "text": "Remove last", "tip": "Drop the last hired Bewohner and refund creation points (presentation)."},
		{"name": "TemplateScavengerButton", "text": "Preset: 4 scavengers (32)", "tip": "Clear roster and hire 4 generalists (32 pts). Presentation only."},
		{"name": "TemplateMixedButton", "text": "Preset: mixed (98)", "tip": "Clear roster and hire 2 experts + 6 generalists (98 pts). Presentation only."},
		{"name": "SealRosterButton", "text": "Seal roster (local)", "tip": "Persist founding roster to local run state. Not kernel accept."},
	]:
		var button := shell.find_child(str(entry["name"]), true, false) as Button
		if button == null:
			continue
		button.disabled = not enabled
		button.text = str(entry["text"])
		button.tooltip_text = str(entry["tip"]) if enabled else "Disabled until the crew builder enables presentation edits."
		button.auto_translate_mode = Node.AUTO_TRANSLATE_MODE_DISABLED


static func _set_spent(shell: Node, snapshot: Dictionary) -> void:
	var label: Label = shell.find_child("SpentLabel", true, false) as Label
	if label == null:
		return
	var spent_raw: Variant = snapshot.get("spent", null)
	var budget_raw: Variant = snapshot.get("budget", 100)
	if spent_raw is int or spent_raw is float:
		var budget: int = int(budget_raw) if (budget_raw is int or budget_raw is float) else 100
		label.text = "Spent %s / %s" % [str(int(spent_raw)), str(budget)]
	else:
		label.text = "Spent " + UNBOUND


static func _set_labeled(shell: Node, node_name: String, prefix: String, value: Variant) -> void:
	var label: Label = shell.find_child(node_name, true, false) as Label
	if label == null:
		return
	if value is int or value is float:
		label.text = prefix + str(value)
	else:
		label.text = prefix + UNBOUND


static func _set_members(shell: Node, members: Variant) -> void:
	var label: Label = shell.find_child("MembersLabel", true, false) as Label
	if label == null:
		return
	if not members is Array or (members as Array).is_empty():
		label.text = "Members " + UNBOUND
		return
	var parts: PackedStringArray = []
	for entry in members:
		if not entry is Dictionary:
			continue
		var row: Dictionary = entry as Dictionary
		var count_raw: Variant = row.get("count")
		if not row.has("archetype") or not (count_raw is int or count_raw is float):
			continue
		parts.append(str(row["archetype"]) + " " + str(count_raw))
	if parts.is_empty():
		label.text = "Members " + UNBOUND
	else:
		label.text = "Members " + ", ".join(parts)
