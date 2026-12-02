@tool
extends EditorPlugin
## Drop-in: symlink/copy runtime/audio → res://addons/craftera_audio and enable this plugin.


const AUTOLOAD_NAME := "CrafteraAudio"
const AUTOLOAD_PATH := "res://addons/craftera_audio/audio_manager.gd"
const BUS_LAYOUT_HINT := "res://addons/craftera_audio/default_bus_layout.tres"


func _enter_tree() -> void:
	if not ProjectSettings.has_setting("autoload/%s" % AUTOLOAD_NAME):
		add_autoload_singleton(AUTOLOAD_NAME, AUTOLOAD_PATH)
	# Also set Project Settings → Audio → Buses → Default Bus Layout to BUS_LAYOUT_HINT.


func _exit_tree() -> void:
	if ProjectSettings.has_setting("autoload/%s" % AUTOLOAD_NAME):
		remove_autoload_singleton(AUTOLOAD_NAME)
