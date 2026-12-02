# Attack interstitial host

Not playable combat. Not a Godot session and not the kernel.

`runAttackInterstitial({ seed, outcome, cinematicAsset })` sequences:

1. Optional cinematic path strings under `design/cinematics/` (attack still, attack video, intro still/video). Bytes are not loaded.
2. `runTdSmoke({ outcome })` for Dust Gate victory or defeat.
3. `createMoraleRules().applyEvent(..., 'raid-scare')`. Tags stay off the kernel.

Returns `{ playable: false, td, morale, cinematic }`.

Tests: `tests/theLast100AttackInterstitial.test.js`.
