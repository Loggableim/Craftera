# Slice A rules harness

Headless smoke path over existing Last 100 **rules** modules. Not the kernel. Not playable.

`runSliceASmoke()` sequences:

1. Founding crew accepts `crew.shape.mixed`
2. Tutorial gates in order, then `setDifficulty('standard')`
3. Gold crafts `recipe.pump-controller` once if the ledger covers the cost
4. Hydroponics start / advance / complete with a host materials bag
5. Labor auto-fill, then job-lock one seated resident
6. Teaching one proficiency step after `teach-novice`
7. Infrastructure downstream break on ventilation, then `acknowledgePause`
8. `projectHudSnapshot` builds `hudSnapshot` from the gold ledger and that infrastructure alert

`hudSnapshot.chips['hud.chip.gold']` is the ledger balance. Food, water, oxygen, and power are not stocks in this smoke, so those chips are omitted and a HUD keeps its em dash. The ventilation power-dark pause becomes a `critical` alert. Godot still must call `apply_snapshot` separately; this harness does not start a presentation runtime.

Modules keep their own snapshots. This harness does not merge them into one world, does not tick SIM-03 resources/needs, and does not grow food after hydroponics is built.

Out of scope remains absent: trade, refugees, TD levels, 2x, 5x, leaderboard.

Tests: `tests/theLast100SliceAHarness.test.js`.
