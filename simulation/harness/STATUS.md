# Headless acceptance harness

Generic tooling over `simulation/kernel` plus the Ridge Watch pack at `games/demo-outpost`. Not a Godot session and not an Android build.

`runAcceptance()` runs four kernel scenarios, one Ridge Watch day, and a survival clock check of 20 seeds with 100 life records over 365 day-steps. Each day-step issues real `consume`, `age` (end-of-run bulk age for the long gate), and `strike-wave` commands around kernel `advance`. Kernel `advance` alone still only moves the clock.

What that proves:

- The same commands, a mid-run save, and a fresh replay share one `stateHash`.
- A dead holder leaves a record the learner can study, and `perform` works only after that study.
- Changing a need changes the explained decision.
- One deal delivers and one withhold does not. Repair spends a part. The journal has no salary event because the kernel has no salary command.
- `demo-outpost` binds the same kernel. It is not `the-last-100`, and `playable` stays false.
- The 365-day survival gate when stock, lives, and an armed wave are set up: rations drain, ages reach 365, one wave strikes, same seed replays to the same hash, and different seeds differ. `meets365DaySurvivalGate` is true for that run.

What that does not prove:

- That kernel `advance` by itself consumes, ages, or strikes. Hosts must still issue those commands (see `survivalStep.js` and `games/the-last-100/host/dayCycle.js`).
- A playable Godot or Android loop. Those stay later packages.
- That the seeded HUD/`sim_accept_report.json` is a survival pass. That file keeps `meets365DaySurvivalGate` false on purpose.

`node scripts/sim-accept.js` prints one JSON object for seed 1. `node scripts/sim-accept.js --write` also stores `sim_accept_report.json` under `games/the-last-100/godot/data/live/`. The bunker file bridge prefers that file, then the Slice A host report, and applies `hud` and `overlay`. Godot does not spawn Node. `playable` is false. Tests live in `tests/simulationHarness.test.js`.
