class_name CrafteraAudioBuses
extends Object
## Canonical bus names for Craftera games.
## Matches default_bus_layout.tres (Master + Music/SFX/UI/Ambience).


const MASTER := &"Master"
const MUSIC := &"Music"
const SFX := &"SFX"
const UI := &"UI"
const AMBIENCE := &"Ambience"

## Ordered child buses that must exist under Master (excluding Master itself).
const CHILD_BUSES: Array[StringName] = [MUSIC, SFX, UI, AMBIENCE]


static func all_bus_names() -> Array[StringName]:
	var out: Array[StringName] = [MASTER]
	out.append_array(CHILD_BUSES)
	return out
