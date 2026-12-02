# Slice B headless smoke

Status: smoke only. **Slice B is not complete.** Not a Godot session and not playable.

`runSliceBSmoke()` composes existing Last 100 rules at this call site:

1. Clan trade rolls a dishonest offer, inspects without revealing honesty, accepts with a Gold debit, then records betrayal.
2. A saboteur passes the two-sentence preview, is admitted, and yields a false-sentence quote.
3. Sabotage schedules that arrival, advances the delay, and resolves **tags only**. `appliedToKernel` stays false.

This host does not import `simulation/kernel`. `networkSubmit` is false. `playable` is false. Trade, refugees, and sabotage remain `notInSliceA`.

Out of scope here: tower-defense levels, 2x/5x, leaderboard submit, a full Slice B loop.

Tests: `tests/theLast100SliceBSmoke.test.js`.
