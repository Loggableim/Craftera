# Tower-defense level descriptors

After Slice A. **Not in Slice A.** Dedicated levels, not an in-bunker tick. Not the kernel and not playable combat.

`createTowerDefenseRules(table)` catalogs stub level ids, wave lists, and entry-cost **flags**. `startLevel` / `resolveLevel` record an explicit `victory` or `defeat`. There is no combat simulation: the host must pass the outcome. Unknown level ids are rejected.

The content pack (`content/tower-defense.json`) still has `levels: []` because the pack validator forbids authored waves. This module supplies three stub descriptors when that array is empty.

Flags: `notInSliceA: true`, `separateLevels: true`, `combatSimulated: false`, `playableCombat: false`.

Tests: `tests/theLast100TowerDefense.test.js`.
