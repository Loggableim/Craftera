# Tower-defense headless smoke

Descriptor only. **Not playable combat.** Not a combat simulator and not the kernel.

`runTdSmoke({ outcome })` starts `td.level.dust-gate` and records `victory` or `defeat`. Waves stay stubs. `playableCombat` is false. `notInSliceA` is true.

An optional cinematic link is the path string `res://assets/cinematics/attack-approach.jpg`. This host does not load that still or any video.

Tests: `tests/theLast100TowerDefenseSmoke.test.js`.
