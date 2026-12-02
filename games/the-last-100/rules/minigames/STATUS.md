# Optional mini-game rules

After Slice A. **Not in Slice A.** Not the kernel. Not a playable session.

`createMinigameRules(table?)` exposes three scoring stubs: `scavenge-sweep`, `pipe-patch`, and `power-balance`. `createGame(seed)`, `applyInput`, and `finish` return `{ score, rewards, leaderboardSafe: false, rationale }`. The score is a pure function of the seed and the input log. A step or attempt budget stands in for the timer. There is no wall clock.

Rewards are optional bonuses. They are not required to survive. `planHostRewards` turns `rewards` into host calls and does not apply them:

- `gold.credit` for a Gold find on the single Gold stock. Default tables do not grant Gold. Do not pay salaries.
- `host-resource-grant` for food, spare-parts (scrap), fuel, and the other pack resources.
- `maintenance.repair` for an infra damage-tag reduction, then `infrastructure.repairEdge` only when the reward carried an edge id and that edge is still broken.

`leaderboardPolicy` is `offline-bonus-only`. Ranked survival score must exclude these results (`excludeFromLeaderboardScore`).

Flags: `notInSliceA`, `optionalSlice: true`, `mandatoryForSurvival: false`, `appliedToKernel: false`, `playable: false`.

This folder does not import `gold/`, `maintenance/`, `infrastructure/`, the host, or `simulation/kernel`.

Design note: `games/the-last-100/minigames/MINIGAMES.md`.

Tests: `tests/theLast100Minigames.test.js`.
