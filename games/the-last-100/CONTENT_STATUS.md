# The Last 100 — content pack status

Last updated: 2026-12-05.

**Playable: no (vertical slice incomplete).** This pack is versioned JSON plus a host-agnostic validator. The Last 100 host (`games/the-last-100/host/`) loads it, creates residents, runs the Slice A teaching/build loop, and mirrors outcomes into the generic kernel. The desktop sidecar projects HUD snapshots for Godot. The Godot presentation is still not a complete playable bunker, and Android uses an offline presentation clock.

## What exists

| Path | Role |
| --- | --- |
| `content/manifest.json` | Pack identity, Slice A flags, TD flag, module index, stable ids (v0.2.0) |
| `content/time.json` | 1 tick = 1 hour, 24 ticks = 1 day |
| `content/rooms.json` | Room types, capacity hints, upgrade tiers, provisional build costs |
| `content/resources.json` | Supplies, materials, Gold dual role, electronics vs clan relative costs |
| `content/founding-crew.json` | Capacity 100, creation-point budget, legal generalist/expert/mixed templates |
| `content/skills.json` | Slice A skill/talent/job catalog: proficiency bands, teaching tags, labor flags |
| `content/recipes.json` | One electronics craft: pump-controller at Gold 20; turret-controller deferred |
| `content/difficulty.json` | Player-chosen profiles `calm`, `standard`, `harsh` |
| `content/tutorial.json` | Tutorial-gated unlock sequence |
| `content/labor.json` | Auto-fill + manual assign + job-lock flags; skill-catalog refs |
| `content/infrastructure.json` | Downstream-only faults, critical pause |
| `content/hud.json` | Adaptive HUD chip ids and mini-alert strip |
| `content/refugees.json` | Slice B preview schema only |
| `content/tower-defense.json` | Separate-levels flag; empty `levels` |
| `content/progression.json` | Seal → scavenge → expand → hold arc data; refs presentation daily goals |
| `content/daily-goals.json` | Rotating presentation goals (loot / expand / raid / incident); display juice only |
| `content/loot-missions.json` | Early loot mission catalog funding expansion |
| `content/loot-items.json` | Conditioned loot item drop catalog |
| `content/events.json` | Consequential choice-event catalog (flags, delayed payoffs, attraction) |
| `content/validatePack.js` | Parses nothing; validates already-loaded objects |

Loader tests: `tests/theLast100ContentPack.test.js`.

Game-rules factories that consume this pack live under `games/the-last-100/rules/` (`rules/STATUS.md`). The host in `games/the-last-100/host/` binds the Slice A rules and content to the generic kernel. The harness (`games/the-last-100/harness/`) is a separate headless smoke path. This is not a finished playable bunker.

## Encoded grill answers (data, not engine code)

1. Crew fairness: `day30BalanceTarget` is null; both shapes legal under cap 100.
2. Electronics craft Gold = half a typical clan purchase (`20` / `40`); pump-controller recipe uses that cost.
3. Labor: `autoFill`, `manualAssign`, `jobLock` on the labor module and on every Slice A job.
4. Infra faults: `downstream-only` + `criticalFailurePause`.
5. Refugee preview: two interview sentences + health-only medical; no suspicion meter (Slice B).
6. TD: `separateLevels: true`, not in Slice A; turret-controller is deferred.
7. Slice A: `bunker-sim-only`.
8. HUD: adaptive layout, always-on resource chips, mini alert strip.
9. Tutorial-gated unlock; difficulty applies after tutorial.
10. Tick = 1 hour, day = 24 ticks.

Numbers are **unplaytested balance parameters**, not commitments.

## Stubs remaining

- Skills catalog now feeds the Slice A host teaching step and the kernel `teach` command. Autonomous proficiency ticks and knowledge loss are not wired into a playable loop.
- Pump-controller recipe is crafted by the host and debits the shared Gold stock. No workshop production job runs per tick.
- Clan inventories, prices, and offer honesty tables: rules exist, but the live sidecar does not expose trade to the UI yet.
- Event tags/flags are composed by the host. `event-choose` applies stock tags to the live kernel on desktop (`appliedToKernel` true).
- Refugee generation, hidden intent, and interview text: rules exist, but the live sidecar does not expose arrivals to the UI yet.
- Tower-defense levels: empty array. Turret-controller not authored. Raid Hold is presentation scoring only.
- Library, laboratory, trade reception, quarantine, defense rooms: later-slice stubs.
- Difficulty multipliers: data only; the kernel does not apply them.
- Tutorial gates: ordered ids; the host completes them headlessly, no interactive tutorial runtime.
- HUD chip ids: bound on desktop through the sidecar/host report; Android reads embedded/file snapshots.
- Second synthetic scenario pack exists (`demo-outpost`); see `tests/dualPackIsolation.test.js`.

## Not claimed

No complete playable loop, no fake UI, no store, no leaderboard, no claim of finished live teaching or a finished Godot UI. Desktop sidecar stocks and snapshots are real; Android stays an offline presentation demo.
