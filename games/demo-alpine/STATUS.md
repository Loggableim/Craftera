# Demo Outpost (Alpine Watch) — status

Last updated: 2026-12-02.

**This is a smoke scenario, not a product.** It exists to prove that Craftera can load a second versioned content pack without copying The Last 100 bunker, tower-defense, or refugee data.

**Playable: no.** A headless host records Alpine Watch stocks on the generic kernel. The kernel still has no pack loader of its own. There is no Godot project, no HUD, and no headless 365-tick harness. This is SIM-09 **prep**, not SIM-09 complete.

## What exists

| Path | Role |
| --- | --- |
| `content/manifest.json` | Pack id `demo-alpine`, `purpose: smoke-scenario`, three modules |
| `content/time.json` | 30-minute ticks, 48 ticks per day (not Last 100's 1h / 24) |
| `content/rooms.json` | Surface ridge rooms: lookout, well, solar shed, bunkhouse, radio hut |
| `content/resources.json` | berries, water, charge, timber — no Gold |
| `content/validatePack.js` | Demo rules on top of `content-tools/validatePack.js` |
| `host/index.js` | Headless `runDemoOutpostScenario({ seed })` and bounded `runDemoOutpostSoak({ seed, days })` |
| `SIM09_CHECKLIST.md` | Prep acceptance list with pass/fail/n/a evidence slots |

Shared generic checks live in `content-tools/validatePack.js`. They are not The Last 100 grill answers and they are not in `simulation/kernel/`.

The host produces and consumes berries and timber, advances one 48-tick day, and save/load-replays to the same `stateHash`. Pack id on the world is `demo-alpine`, not `the-last-100`.

`tests/dualPackIsolation.test.js` runs Slice A and Alpine Watch sequentially on the same kernel API and the same seed. Pack ids, Gold vs timber/berries, and `stateHash` stay on their own worlds.

A bounded soak walks **7 days = 336 ticks** (48 per day), replays to the same hash, and must finish in CI under ~30s. It is not 20 seeds, not 365 days, and not a balance report. That is still SIM-09 **prep**, not SIM-09 complete. See `SIM09_CHECKLIST.md`.

## What this is not

- Not a commercial game and not a Last 100 mode.
- Not a bunker, clan, refugee, or tower-defense scenario.
- Not a substitute for SIM-09's harness, balance reports, or acceptance runs.

The Last 100 pack stays at `games/the-last-100/content/` and keeps its own validator.
