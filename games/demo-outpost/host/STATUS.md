# Ridge Watch headless host

Status: headless smoke proof. Not a Godot session and not a product.

`runDemoOutpostScenario({ seed })` loads `games/demo-outpost/content` through the pack validator and records a storehouse on the generic kernel. Game ids stay in this folder. The kernel is not modified.

What one run proves:

- Pack id is `demo-outpost`.
- Rations and scrap are produced, then consumed. Water and charge stay at zero.
- One Ridge Watch day advances (`ticksPerDay` 48, 30-minute ticks).
- Surface rooms (lookout, well, solar shed, bunkhouse, radio hut) are copied onto the stock entity.
- The same seed and command batches reload and replay to the same `stateHash`. Another seed keeps the same stocks and a different hash.

Tests: `tests/demoOutpostScenario.test.js`.
