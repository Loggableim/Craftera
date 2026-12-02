# Last 100 game-rules inventory

Host-agnostic Last 100 rules. **Not playable.** The kernel is not bound. Modules keep separate snapshots; there is no unified bunker world.

`require('../rules')` re-exports the `create*Rules` factories. Hosts pass already-parsed content JSON. This folder does not import `simulation/kernel`.

## What exists and is tested

| Factory | Module | Test |
| --- | --- | --- |
| `createFoundingCrewRules` | `founding-crew/` | `tests/theLast100FoundingCrew.test.js` |
| `createLaborRules` | `labor/` | `tests/theLast100Labor.test.js` |
| `createInfrastructureRules` | `infrastructure/` | `tests/theLast100Infrastructure.test.js` |
| `createGoldRules` | `gold/` | `tests/theLast100Gold.test.js` |
| `createTeachingRules` | `teaching/` | `tests/theLast100Teaching.test.js` |
| `createProgressionRules` | `progression/` | `tests/theLast100Progression.test.js` |
| `createConstructionRules` | `construction/` | `tests/theLast100Construction.test.js` |
| `createRefugeeRules` | `refugees/` (Slice B) | `tests/theLast100Refugees.test.js` |
| `createTradeRules` | `trade/` (Slice B) | `tests/theLast100Trade.test.js` |
| `createTowerDefenseRules` | `tower-defense/` (after Slice A) | `tests/theLast100TowerDefense.test.js` |
| `createSpeedRules` | `speed/` (entitlement flags) | `tests/theLast100Speed.test.js` |
| `createScoreRules` | `score/` (offline payload) | `tests/theLast100Score.test.js` |
| `createDiseaseRules` | `disease/` (after Slice A) | `tests/theLast100Disease.test.js` |
| `createWeatherRules` | `weather/` (after Slice A) | `tests/theLast100Weather.test.js` |
| `createGovernmentRules` | `government/` (after Slice A) | `tests/theLast100Government.test.js` |
| `createEventRules` | `events/` (after Slice A) | `tests/theLast100Events.test.js` |

Barrel: `tests/theLast100RulesIndex.test.js`.

Headless smoke path (not a kernel world): `games/the-last-100/harness/` — `runSliceASmoke()`, `tests/theLast100SliceAHarness.test.js`.

## Honest limits

- No playable loop, no SIM-08 host, no Godot binding.
- Construction does not run production chains (hydroponics does not grow food here).
- Teaching practical-work is a stub flag, not an XP economy.
- Slice A harness still omits refugees, trade, and TD. Those modules are after Slice A (`sliceBOnly` / `notInSliceA`).
- Paid 2x/5x entitlements exist as flags only (no store). Offline survival score exists; it does not submit to a network.
- Tower-defense combat is not simulated; outcomes are explicit host records.
- Disease stubs are flags only (`notInSliceA`); they do not claim a SEIR model.
- Weather/season stubs cycle from ticks; production/needs tags are not applied to the kernel.
- Government stubs are decrees and detain/release flags (`notInSliceA`); they are not a justice sim or politics UI.
- Event table stubs draw from a seed or injected rng; effect tags are not applied to the kernel and are not narrative AI.
