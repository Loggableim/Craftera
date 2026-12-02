# Headless acceptance harness

Generic tooling over `simulation/kernel` plus the Ridge Watch pack at `games/demo-outpost`. Not a Godot session and not an Android build.

`runAcceptance()` runs four kernel scenarios, one Ridge Watch day, and a clock check of 20 seeds with 100 life records advanced 365 ticks. It prints no survival claim.

What that proves:

- The same commands, a mid-run save, and a fresh replay share one `stateHash`.
- A dead holder leaves a record the learner can study, and `perform` works only after that study.
- Changing a need changes the explained decision.
- One deal delivers and one withhold does not. Repair spends a part. The journal has no salary event because the kernel has no salary command.
- `demo-outpost` binds the same kernel. It is not `the-last-100`, and `playable` stays false.

What that does not prove:

- The 365-day survival gate. `advance` does not consume stock, age anyone, strike, or forget a skill, so all 100 lives are still alive and no stock moves. `meets365DaySurvivalGate` stays false.
- Twenty seeds of a world that can run short of supplies. The clock check opens no inventory.
- A playable Godot or Android loop. Those stay later packages.

`node scripts/sim-accept.js` prints one JSON object for seed 1. `node scripts/sim-accept.js --write` also stores `sim_accept_report.json` under `games/the-last-100/godot/data/live/`. The bunker file bridge prefers that file, then the Slice A host report, and applies `hud` and `overlay`. Godot does not spawn Node. `playable` is false. `meets365DaySurvivalGate` is false. Tests live in `tests/simulationHarness.test.js`.
