extends SceneTree

class ProbeAudio extends "res://scripts/game_audio.gd":
 func _voice_stream_for(cue: String) -> AudioStream:
  if cue == "missing":
   return null
  return AudioStreamGenerator.new()

func _initialize() -> void:
 call_deferred("_run")

func _run() -> void:
 var audio := ProbeAudio.new()
 root.add_child(audio)
 if not audio.has_method("voice_language") or not audio.has_method("play_voice"):
  _fail("Voice API missing"); return
 if audio.call("_system_voice_language", "de_DE") != "de" or audio.call("_system_voice_language", "fr_FR") != "en":
  _fail("System locale mapping"); return
 if not audio.set_voice_language("de-DE") or audio.voice_language() != "de":
  _fail("German manual selection"); return
 var catalog := {"de": {"briefing_ashfall": "Deutsch"}, "en": {"briefing_ashfall": "English", "briefing_seal": "Fallback"}}
 if audio.call("_voice_text_from_catalog", catalog, "briefing_ashfall") != "Deutsch" or audio.call("_voice_text_from_catalog", catalog, "briefing_seal") != "Fallback" or audio.call("_voice_text_from_catalog", {}, "missing") != "":
  _fail("Localized cue text and English fallback"); return
 if FileAccess.file_exists(audio.VOICE_CATALOG) and audio.voice_text("briefing_ashfall").is_empty():
  _fail("Actual cue catalogue did not load"); return
 if audio.set_voice_language("fr") or audio.voice_language() != "de":
  _fail("Unsupported selection must preserve previous choice"); return
 if not audio.play_voice("briefing_ashfall"):
  _fail("Available stream must start"); return
 var player := audio.get_node_or_null("VoicePlayer") as AudioStreamPlayer
 if player == null or not player.playing:
  _fail("Dedicated voice player did not play"); return
 if audio.play_voice("missing") or player.playing:
  _fail("Missing cue must silently stop the previous voice"); return
 if not audio.play_voice("briefing_seal"):
  _fail("Second stream must start"); return
 if not audio.set_voice_language("en") or player.playing:
  _fail("Language change must stop active voice"); return
 if not audio.set_voice_language("de") or not audio.play_voice("briefing_seal"):
  _fail("A new localized cue must play after changing language"); return
 audio.set_muted(true)
 if player.playing or audio.play_voice("briefing_seal"):
  _fail("Mute must stop and prevent voice"); return
 audio.set_muted(false)
 if not audio.play_voice("briefing_seal"):
  _fail("Voice must resume when unmuted"); return
 audio.stop_voice()
 if player.playing:
  _fail("Stop must immediately stop voice"); return
 audio.queue_free()
 await process_frame
 audio = ProbeAudio.new()
 root.add_child(audio)
 if audio.voice_language() != "de":
  _fail("Language must persist through restart"); return
 if not audio.set_voice_language("en") or audio.voice_language() != "en":
  _fail("English manual selection"); return
 if audio.play_voice("../invalid"):
  _fail("Invalid cue must be rejected"); return
 print("PASS voice locale persistence, silent fallback, exclusive playback and mute")
 audio.queue_free()
 await process_frame
 quit(0)

func _fail(message: String) -> void:
 push_error(message)
 quit(1)
