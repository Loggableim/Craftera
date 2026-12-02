# Mini-games (optional bonuses)

Scoring stubs for The Last 100. They do not replace the bunker sim and they are not required to survive. The scene files under `minigames/godot/` are unbound shells with disabled buttons labeled `TEMPORARY`, and they are not registered in the presentation `godot/project.godot`.

A separate presentation demo lives at `games/the-last-100/godot/scenes/scavenge_sweep.tscn` (bunker **Scavenge** button). It ports scavenge scoring to GDScript for offline play and can emit an input log for `node scripts/score-last100-minigame.js`. Rewards stay presentation-only (`appliedToKernel: false`).

## Session

Each game exports `createGame(seed)`, `applyInput(state, input)`, and `finish(state)`.

`finish` returns:

- `score` and `scoreScale`
- `rewards[]`
- `leaderboardSafe: false`
- `rationale` (offline bonus; replayable, but excluded from ranked survival score)
- `transcriptDigest` and `resultDigest` (pure functions of the seed and inputs)

The same seed and the same inputs always return the same result. Boards come from the seed. Tests may pass `spawns`, `links`, or `drifts` to pin a board; `boardSource` is then `override`. Speed, wall-clock, and store fields are rejected. The timer is a step or attempt budget, not `Date.now`. A UI that maps real time onto missed beats must send those beats as inputs (`pass` or a nudge). That log is the replay.

`leaderboardSafe` stays false. Determinism makes the session replayable. It does not make the run fair for the survival leaderboard, because the rewards change stocks or damage tags and can change how long the bunker lasts. Ranked runs skip these bonuses. The host adapter `host/minigames.applyMinigameResult` is a different path: it maps a bare `minigame.scavenge` score of 0–100 through `scavenge.json` and strips minigame fields from `scoreFromRun`. Do not feed `scavenge-sweep`, `pipe-patch`, or `power-balance` through that adapter, and do not apply both tables to one session.

## Games

| Id | Play | Score | Rewards |
| --- | --- | --- | --- |
| `scavenge-sweep` | 8 lanes. `sweep` or `drag` a lane, or `pass`. Food hit +10, scrap hit +15, hazard hit −5. Clamp 0–100. | `points-0-100` | 0–19 none; 20–49 spare-parts 1; 50–79 spare-parts 1 and food 1; 80–100 spare-parts 2 and food 2. Grants follow the score band, not the lanes touched. Spare-parts are the scrap stock. |
| `pipe-patch` | Connect the inlet-to-outlet chain. 6 attempts. Either endpoint order counts. | 0 if the chain is open. If it is closed, `max(25, 100 - 15 * wrong attempts)`. | Closed chain: `wear.damaged` reduced by 25. No wrong attempts also reduces `infrastructure-fault` by 25. `assetId` and `edgeId` are echoed from `createGame` options. |
| `power-balance` | 8 brownout steps. `nudge` direction −1, 0, or 1 adds ±8 against the drift. Green is needle −15..15. | `green-steps-0-8` | 0–3 none; 4–6 fuel 1; 7–8 fuel 2. |

Default tables do not grant Gold. Gold remains the only currency. A Gold find, if a future table adds one, is a one-time credit on that same stock, never a salary and never a real-money purchase.

## How the host applies rewards

Score first. Then call `createMinigameRules().planHostRewards(result)`. Apply `calls` in order. Do not let the mini-game module touch the kernel.

1. `gold.credit(ledger, call.amount)` when `call.api` is `gold.credit`.
2. Add `call.amount` of `call.resource` on the host stock when `call.api` is `host-resource-grant`, then mirror that stock the same way other host grants are mirrored.
3. `maintenance.repair(bay, { assetId: call.assetId, amount: call.amount })` when `call.api` is `maintenance.repair`, `assetId` is set, and the asset is not already intact.
4. `infrastructure.repairEdge(graph, call.edgeId)` when `call.api` is `infrastructure.repairEdge` and that edge is still broken.

`planHostRewards` sets `appliedToKernel: false` and `excludeFromLeaderboardScore: true` for these stubs. Survival ranking stays on simulated ticks, from the score rules, without mini-game fields.
