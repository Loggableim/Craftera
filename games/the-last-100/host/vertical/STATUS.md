# Vertical narrative host

Chains existing Last 100 host flows. **Not Godot-playable.**

`runVerticalNarrative({ seed, templateId, outcome })` sequences:

1. `runIntroFlow` — cinematic path strings and mixed/expert-heavy crew accept.
2. `runSliceAScenario` — kernel-bound Slice A (same seed and template).
3. `runAttackInterstitial` — Dust Gate victory or defeat plus raid-scare morale.
4. `projectHostReport` on the Slice A report.

Returns `{ playable: false, intro, sliceA, attack, presentation }`. This is not a Godot session and not a finished bunker.

Tests: `tests/theLast100VerticalNarrative.test.js`.
