# The Last 100 — content pack status

Last updated: 2026-12-02.

**Playable: no.** This pack is versioned JSON plus a host-agnostic validator. It does not tick a bunker, spawn residents, teach novices, or bind the Godot HUD. The kernel does not load these files yet (SIM-08).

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

Game-rules factories that consume this pack live under `games/the-last-100/rules/` (`rules/STATUS.md`). A headless smoke path is `games/the-last-100/harness/`. Those layers are still not playable and do not bind the kernel.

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

- Skills catalog is data only. No proficiency ticks, teaching loop, or knowledge-loss simulation.
- Pump-controller recipe is data only. No workshop production job runs.
- Clan inventories, prices, and offer honesty tables: not authored (out of Slice A).
- Event tags/flags are data-only; host must compose attraction and stocks (`appliedToKernel` false).
- Refugee generation, hidden intent, and interview text: schema only.
- Tower-defense levels: empty array. Turret-controller not authored.
- Library, laboratory, trade reception, quarantine, defense rooms: later-slice stubs.
- Difficulty multipliers: data only; kernel does not apply them.
- Tutorial gates: ordered ids; no tutorial runtime.
- HUD chip ids: content list; presentation chips stay unbound.
- No second synthetic scenario pack (SIM-09).

## Not claimed

No playable loop, no fake UI, no store, no leaderboard, no kernel resource ledger, no Godot snapshot binding, no working electronics craft, no live teaching.
