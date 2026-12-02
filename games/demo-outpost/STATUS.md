# Demo Outpost (Ridge Watch) — status

Last updated: 2026-12-02.

**This is a smoke scenario, not a product.** It exists to prove that Craftera can load a second versioned content pack without copying The Last 100 bunker, tower-defense, or refugee data.

**Playable: no.** The kernel does not load this pack. There is no Godot project, no HUD, and no headless 365-tick harness. This is SIM-09 **prep**, not SIM-09 complete.

## What exists

| Path | Role |
| --- | --- |
| `content/manifest.json` | Pack id `demo-outpost`, `purpose: smoke-scenario`, three modules |
| `content/time.json` | 30-minute ticks, 48 ticks per day (not Last 100's 1h / 24) |
| `content/rooms.json` | Surface ridge rooms: lookout, well, solar shed, bunkhouse, radio hut |
| `content/resources.json` | rations, water, charge, scrap — no Gold |
| `content/validatePack.js` | Demo rules on top of `content-tools/validatePack.js` |

Shared generic checks live in `content-tools/validatePack.js`. They are not The Last 100 grill answers and they are not in `simulation/kernel/`.

## What this is not

- Not a commercial game and not a Last 100 mode.
- Not a bunker, clan, refugee, or tower-defense scenario.
- Not a substitute for SIM-09's harness, balance reports, or acceptance runs.

The Last 100 pack stays at `games/the-last-100/content/` and keeps its own validator.
