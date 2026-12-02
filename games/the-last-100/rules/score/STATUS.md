# Offline survival score

Local ranking payload. **No network.** Not the kernel and not a fake global leaderboard.

`createScoreRules(table?)` scores a finished run by **simulated ticks survived**. `survivalDays` is `ticksSurvived / dayLengthTicks` (default 24). Wall-clock speed is not an input; passing `wallClockFactor` / `speed` is rejected. Optional `entitlements` are ignored for the numeric score.

`buildLeaderboardPayload` hashes canonical fields (`schemaVersion|seed|ticksSurvived|dayLengthTicks`) with a stub unsigned digest. `networkSubmit` is false. `submit()` throws.

Tests: `tests/theLast100Score.test.js`.
