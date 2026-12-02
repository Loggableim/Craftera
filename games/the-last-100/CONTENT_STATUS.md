# The Last 100 — content pack status

Last updated: 2026-12-02.

**Playable: no.** This pack is versioned JSON plus a host-agnostic validator. It does not tick a bunker, spawn residents, or bind the Godot HUD. The kernel does not load these files yet (SIM-08).

## What exists

| Path | Role |
| --- | --- |
| `content/manifest.json` | Pack identity, Slice A flags, TD flag, module index, stable ids |
| `content/time.json` | 1 tick = 1 hour, 24 ticks = 1 day |
| `content/rooms.json` | Room types, capacity hints, upgrade tiers, provisional build costs |
| `content/resources.json` | Supplies, materials, Gold dual role, electronics vs clan relative costs |
| `content/founding-crew.json` | Capacity 100, creation-point budget, legal generalist/expert/mixed templates |
| `content/skills.json` | Skill and talent **stubs** |
| `content/difficulty.json` | Player-chosen profiles `calm`, `standard`, `harsh` |
| `content/tutorial.json` | Tutorial-gated unlock sequence |
| `content/labor.json` | Auto-fill + manual assign + job-lock flags |
| `content/infrastructure.json` | Downstream-only faults, critical pause |
| `content/hud.json` | Adaptive HUD chip ids and mini-alert strip |
| `content/refugees.json` | Slice B preview schema only |
| `content/tower-defense.json` | Separate-levels flag; empty `levels` |
| `content/validatePack.js` | Parses nothing; validates already-loaded objects |

Loader tests: `tests/theLast100ContentPack.test.js`.

## Encoded grill answers (data, not engine code)

1. Crew fairness: `day30BalanceTarget` is null; both shapes legal under cap 100.
2. Electronics craft Gold = half a typical clan purchase (`20` / `40`).
3. Labor: `autoFill`, `manualAssign`, `jobLock`.
4. Infra faults: `downstream-only` + `criticalFailurePause`.
5. Refugee preview: two interview sentences + health-only medical; no suspicion meter (Slice B).
6. TD: `separateLevels: true`, not in Slice A.
7. Slice A: `bunker-sim-only`.
8. HUD: adaptive layout, always-on resource chips, mini alert strip.
9. Tutorial-gated unlock; difficulty applies after tutorial.
10. Tick = 1 hour, day = 24 ticks.

Numbers are **unplaytested balance parameters**, not commitments.

## Stubs remaining

- Skills and talents: catalog ids and model flags only. No proficiency, teaching loop, or knowledge-loss simulation.
- Electronics craft recipe: relative Gold cost only. No production job.
- Clan inventories, prices, and offer honesty tables: not authored (out of Slice A).
- Refugee generation, hidden intent, and interview text: schema only.
- Tower-defense levels: empty array.
- Library, laboratory, trade reception, quarantine, defense rooms: later-slice stubs.
- Difficulty multipliers: data only; kernel does not apply them.
- Tutorial gates: ordered ids; no tutorial runtime.
- HUD chip ids: content list; presentation chips stay unbound.
- No second synthetic scenario pack (SIM-09).

## Not claimed

No playable loop, no fake UI, no store, no leaderboard, no kernel resource ledger, no Godot snapshot binding.
