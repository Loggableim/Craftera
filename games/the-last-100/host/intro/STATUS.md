# Intro host flow

Not playable. Not a Godot session and not a kernel world step.

`runIntroFlow({ seed, templateId })` sequences:

1. Path strings for `design/cinematics/intro-bunker.mp4` and `design/mockups/` stills. Bytes are not loaded.
2. Founding-crew `fromTemplate` / `accept` for `crew.shape.mixed` (default) or `crew.shape.expert-heavy`.
3. Optional `projectCrewSnapshot` for the crew-shell dictionary.

`playable` is false. `kernelStepsWorld` is false.

Tests: `tests/theLast100IntroFlow.test.js`.
