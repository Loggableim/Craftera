# Minigame reward adapter

Host-side stock updates for optional minigames. **Not a playable UI.** Not the kernel.

`applyMinigameResult({ ledger, resources, result, run })` looks up host tables by id:
- `minigame.scavenge` (`scavenge.json`) — spare-parts / metal / food / Gold
- `minigame.pipe-patch` (`pipe-patch.json`) — spare-parts / metal (repair tiers from pipe score)
- `minigame.power-balance` (`power-balance.json`) — fuel (green-hit score 0–8)
- `minigame.ruin-crawl` (`ruin-crawl.json`) — construction-material / metal / wood / medicine
- `minigame.cache-crack` (`cache-crack.json`) — spare-parts / electronics / construction-material / Gold
- `minigame.raid` (`raid.json`) — spare-parts / ammunition (mirrors presentation Raid Hold bands)

`playable` is false. Desktop sidecar `minigame-reward` produces granted stocks into the live kernel.

Rewards are `leaderboardSafe`: `scoreInputsFromRun` copies only `schemaVersion`, `seed`, `ticksSurvived`, and `dayLengthTicks`. Minigame score and granted stocks are not score inputs.

Tests: `tests/theLast100Minigames.test.js`.
