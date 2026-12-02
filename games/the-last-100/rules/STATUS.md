# Last 100 game-rules inventory

Host-agnostic Last 100 rules. **Not playable.** This folder does not import `simulation/kernel`. Modules keep separate snapshots; there is no unified bunker world inside the rules layer.

`require('../rules')` re-exports **23** `create*Rules` factories. Hosts pass already-parsed content JSON.

SIM-08's headless host (`games/the-last-100/host/`) imports the seven Slice A factories and mirrors those outcomes into the generic kernel. Later factories are tested stubs only and are not host-integrated.

## Catalog

| Factory | Module | Slice | Tested | Kernel-bound | Playable | Host-integrated |
| --- | --- | --- | --- | --- | --- | --- |
| `createFoundingCrewRules` | `founding-crew/` | A | yes | no | no | yes (SIM-08 host) |
| `createLaborRules` | `labor/` | A | yes | no | no | yes (SIM-08 host) |
| `createInfrastructureRules` | `infrastructure/` | A | yes | no | no | yes (SIM-08 host) |
| `createGoldRules` | `gold/` | A | yes | no | no | yes (SIM-08 host) |
| `createTeachingRules` | `teaching/` | A | yes | no | no | yes (SIM-08 host) |
| `createProgressionRules` | `progression/` | A | yes | no | no | yes (SIM-08 host) |
| `createConstructionRules` | `construction/` | A | yes | no | no | yes (SIM-08 host) |
| `createRefugeeRules` | `refugees/` | B | yes | no | no | no |
| `createTradeRules` | `trade/` | B | yes | no | no | no |
| `createTowerDefenseRules` | `tower-defense/` | later | yes | no | no | no |
| `createSpeedRules` | `speed/` | later | yes | no | no | no |
| `createScoreRules` | `score/` | later | yes | no | no | no |
| `createDiseaseRules` | `disease/` | later | yes | no | no | no |
| `createWeatherRules` | `weather/` | later | yes | no | no | no |
| `createGovernmentRules` | `government/` | later | yes | no | no | no |
| `createEventRules` | `events/` | later | yes | no | no | no |
| `createDynamicDifficultyRules` | `dynamic-difficulty/` | later | yes | no | no | no |
| `createSabotageRules` | `sabotage/` | B+ | yes | no | no | no |
| `createMaintenanceRules` | `maintenance/` | later | yes | no | no | no |
| `createFamilyRules` | `families/` | later | yes | no | no | no |
| `createRecruitmentRules` | `recruitment/` | later | yes | no | no | no |
| `createMoraleRules` | `morale/` | later | yes | no | no | no |
| `createLogisticsRules` | `logistics/` | later | yes | no | no | no |

Barrel: `tests/theLast100RulesIndex.test.js`.

Headless Slice A smoke (not a kernel world): `games/the-last-100/harness/` — `runSliceASmoke()`, `tests/theLast100SliceAHarness.test.js`. Harness uses the same seven Slice A factories and still omits Slice B / later modules.

## Honest limits

- No playable loop and no Godot binding from this folder. SIM-08 host exists and uses Slice A rules only.
- Kernel-bound is **no** for every factory here: the host, not the rules barrel, talks to the kernel.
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
