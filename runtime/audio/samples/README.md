# Engine audio samples

CC0 UI clicks are vendored under:

`runtime/assets/audio/kenney-ui-audio/`

Do not duplicate WAVs here. Games should copy/symlink that pack to `res://vendor/audio/kenney-ui-audio/` and call `CrafteraAudio.play_ui(...)`.
