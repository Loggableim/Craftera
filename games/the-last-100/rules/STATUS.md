# Last 100 game-rules inventory

Host-agnostic Last 100 rules. **Not playable.** This folder does not import `simulation/kernel`. Modules keep separate snapshots; there is no unified bunker world inside the rules layer.

`require('../rules')` re-exports **25** `create*Rules` factories. Barrel exports match the 25 on-disk module directories. Hosts pass already-parsed content JSON.

**appliedToKernel is false for every factory.** The SIM-08 host may *mirror* Slice A outcomes into the generic kernel; the rules layer itself never binds it.

## Catalog

Seven Slice **A** factories are **host-integrated** (SIM-08 headless host). Two Slice **B** factories and sixteen **later** factories are tested **stubs**. Slice B smoke, TD smoke, and attack interstitial compose some stubs without kernel-binding; those smokes do not change this Host column.

| Factory | Module | Slice | Tested | Host | appliedToKernel |
| --- | --- | --- | --- | --- | --- |
| `createFoundingCrewRules` | `founding-crew/` | A | yes | host-integrated | false |
| `createLaborRules` | `labor/` | A | yes | host-integrated | false |
| `createInfrastructureRules` | `infrastructure/` | A | yes | host-integrated | false |
| `createGoldRules` | `gold/` | A | yes | host-integrated | false |
| `createTeachingRules` | `teaching/` | A | yes | host-integrated | false |
| `createProgressionRules` | `progression/` | A | yes | host-integrated | false |
| `createConstructionRules` | `construction/` | A | yes | host-integrated | false |
| `createRefugeeRules` | `refugees/` | B | yes | stub | false |
| `createTradeRules` | `trade/` | B | yes | stub | false |
| `createTowerDefenseRules` | `tower-defense/` | later | yes | stub | false |
| `createSpeedRules` | `speed/` | later | yes | stub | false |
| `createScoreRules` | `score/` | later | yes | stub | false |
| `createDiseaseRules` | `disease/` | later | yes | stub | false |
| `createWeatherRules` | `weather/` | later | yes | stub | false |
| `createGovernmentRules` | `government/` | later | yes | stub | false |
| `createEventRules` | `events/` | later | yes | stub | false |
| `createDynamicDifficultyRules` | `dynamic-difficulty/` | later | yes | stub | false |
| `createSabotageRules` | `sabotage/` | B+ | yes | stub | false |
| `createMaintenanceRules` | `maintenance/` | later | yes | stub | false |
| `createFamilyRules` | `families/` | later | yes | stub | false |
| `createRecruitmentRules` | `recruitment/` | later | yes | stub | false |
| `createMoraleRules` | `morale/` | later | yes | stub | false |
| `createLogisticsRules` | `logistics/` | later | yes | stub | false |
| `createLootItemRules` | `loot-items/` | later | yes | stub | false |
| `createMinigameRules` | `minigames/` | later | yes | stub | false |

Counts: 7 Slice A host-integrated, 2 Slice B stubs, 16 later/B+ stubs. Total **25**.

Barrel: `tests/theLast100RulesIndex.test.js` (exports equal on-disk directories).

Headless Slice A smoke (not a kernel world): `games/the-last-100/harness/` — `runSliceASmoke()`, `tests/theLast100SliceAHarness.test.js`. Harness uses the same seven Slice A factories and still omits Slice B / later modules.

## Honest limits

- No playable loop and no Godot binding from this folder. SIM-08 host exists and uses Slice A rules only.
- Kernel-bound is **no** for every factory here: the host, not the rules barrel, talks to the kernel. `appliedToKernel` is **false** on every row.
- Construction does not run production chains (hydroponics does not grow food here).
- Teaching practical-work is a stub flag, not an XP economy.
- Paid 2x/5x entitlements exist as flags only (no store). Offline survival score exists; it does not submit to a network.
- Tower-defense combat is not simulated; outcomes are explicit host records.
- Disease stubs are flags only (`notInSliceA`); they do not claim a SEIR model.
- Weather/season stubs cycle from ticks; production/needs tags are not applied to the kernel.
- Government stubs are decrees and detain/release flags (`notInSliceA`); they are not a justice sim or politics UI.
- Event table stubs draw from a seed or injected rng; effect tags are not applied to the kernel and are not narrative AI.
- Dynamic-difficulty stubs raise time-only pressure tags after the tutorial (`notInSliceA`); they do not apply raid/drain tags to the kernel and do not model bunker strength or recovery windows.
- Sabotage stubs schedule delay-then-tag attempts for admitted saboteurs (`notInSliceA`); effect tags are not applied to the kernel. Refugee `falseSentenceQuote` is composed at the call site, not imported here.
- Maintenance stubs accumulate equipment/room wear from ticks and use tags (`notInSliceA`); fail tags are not applied to the kernel. Infrastructure `breakEdge` is composed at the call site from an optional `edge-broken` tag.
- Family stubs record households, child-link tags, and succession preferences (`notInSliceA`); `lifecycle.give-birth` / `lifecycle.succeed` tags are not applied to the kernel. Compose with generic lifecycle at the call site later.
- Recruitment stubs validate clan hire Gold cost and bunker capacity (`notInSliceA`); they do not debit Gold. A host calls gold `purchase` at the call site. Hidden risk tags stay off the preview.
- Morale stubs keep a mood meter and apply overwork / feast / raid-scare tags (`notInSliceA`); band tags are not applied to the kernel and are not a clinical model.
- Logistics stubs queue, assign, and complete hauls (`notInSliceA`); `stock-moved` tags are not applied to kernel stocks.
- Mini-game stubs score scavenge, pipe patch, and power balance from a seed and an input log (`notInSliceA`). Rewards are optional offline bonuses (`leaderboardSafe: false`). `planHostRewards` names host calls and does not apply them. Gold finds would use `gold.credit`; damage tags are composed with maintenance and infrastructure at the call site.
