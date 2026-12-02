extends CanvasLayer
## Landscape HUD shell. Chips stay unbound; nav slots stay disabled.
## Wait for an authoritative snapshot before showing numbers (SIM-10).

@onready var status_label: Label = $Root/TopBar/TopRow/Status


func _ready() -> void:
	if status_label:
		status_label.text = "Presentation shell — kernel snapshot not connected"
