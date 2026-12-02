# Minigame reward adapter

Host-side stock updates for optional minigames. **Not a playable UI.** Not the kernel.

`applyMinigameResult({ ledger, resources, result, run })` looks up `minigame.scavenge` score 0–100 in `scavenge.json` and adds spare-parts / metal / food / Gold. `playable` is false.

Rewards are `leaderboardSafe`: `scoreInputsFromRun` copies only `schemaVersion`, `seed`, `ticksSurvived`, and `dayLengthTicks`. Minigame score and granted stocks are not score inputs.

Tests: `tests/theLast100Minigames.test.js`.
