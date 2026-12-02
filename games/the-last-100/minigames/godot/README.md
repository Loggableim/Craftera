# Mini-game scene shells

Unbound Control scenes for Scavenge Sweep, Pipe Patch, and Power Balance. **Not a playable Godot runtime.** The Godot editor or binary may be missing. These files are not registered in `games/the-last-100/godot/project.godot` and are not instanced by the bunker presentation.

Each shell is a `Control` with disabled buttons whose text is `TEMPORARY`. The buttons do not score, grant resources, or load a script. Scoring lives in the JavaScript modules next to this folder.

The presentation project has a separate playable-enough demo at `games/the-last-100/godot/scenes/scavenge_sweep.tscn` (opened from the bunker **Scavenge** button). That scene does not replace these unbound shells. Re-score a Godot input log with `node scripts/score-last100-minigame.js --in <log.json>`.
