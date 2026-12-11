# Alpine Watch headless host

Status: headless smoke proof. Not a Godot session and not a product.

`runDemoOutpostScenario({ seed })` loads `games/demo-alpine/content` through the pack validator and records a storehouse on the generic kernel. `runDemoOutpostSoak({ seed, days })` walks a bounded week (default 7 days, 336 ticks). Days above 14 are rejected so CI cannot slip into a fake 365-day run. Game ids stay in this folder. The kernel is not modified.

What one run proves:

- Pack id is `demo-alpine`.
- Rations and timber are produced, then consumed. Water and charge stay at zero.
- One Alpine Watch day advances (`ticksPerDay` 48, 30-minute ticks).
- Surface rooms (lookout, well, solar shed, bunkhouse, radio hut) are copied onto the stock entity.
- The same seed and command batches reload and replay to the same `stateHash`. Another seed keeps the same stocks and a different hash.
- A 7-day soak keeps berries/timber steady (produce 1 / consume 1 per day), ends at tick 336, and replays to the same hash in well under 30s.

Tests: `tests/demoOutpostScenario.test.js`, `tests/demoOutpostSoak.test.js`. Prep checklist: `../SIM09_CHECKLIST.md`.
