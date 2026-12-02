'use strict';

/**
 * Last 100 rules barrel. Asserts every on-disk create*Rules factory is exported.
 * Catalog of 25: Slice A host-integrated, Slice B / later stubs.
 * appliedToKernel is false. Not playable. Does not import the simulation kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const rules = require('../games/the-last-100/rules');
const { createFoundingCrewRules } = require('../games/the-last-100/rules/founding-crew');
const { createLaborRules } = require('../games/the-last-100/rules/labor');
const { createInfrastructureRules } = require('../games/the-last-100/rules/infrastructure');
const { createGoldRules } = require('../games/the-last-100/rules/gold');
const { createTeachingRules } = require('../games/the-last-100/rules/teaching');
const { createProgressionRules } = require('../games/the-last-100/rules/progression');
const { createConstructionRules } = require('../games/the-last-100/rules/construction');
const { createRefugeeRules } = require('../games/the-last-100/rules/refugees');
const { createTradeRules } = require('../games/the-last-100/rules/trade');
const { createTowerDefenseRules } = require('../games/the-last-100/rules/tower-defense');
const { createSpeedRules } = require('../games/the-last-100/rules/speed');
const { createScoreRules } = require('../games/the-last-100/rules/score');
const { createDiseaseRules } = require('../games/the-last-100/rules/disease');
const { createWeatherRules } = require('../games/the-last-100/rules/weather');
const { createGovernmentRules } = require('../games/the-last-100/rules/government');
const { createEventRules } = require('../games/the-last-100/rules/events');
const { createDynamicDifficultyRules } = require('../games/the-last-100/rules/dynamic-difficulty');
const { createSabotageRules } = require('../games/the-last-100/rules/sabotage');
const { createMaintenanceRules } = require('../games/the-last-100/rules/maintenance');
const { createFamilyRules } = require('../games/the-last-100/rules/families');
const { createRecruitmentRules } = require('../games/the-last-100/rules/recruitment');
const { createMoraleRules } = require('../games/the-last-100/rules/morale');
const { createLogisticsRules } = require('../games/the-last-100/rules/logistics');
const { createLootItemRules } = require('../games/the-last-100/rules/loot-items');
const { createMinigameRules } = require('../games/the-last-100/rules/minigames');

const ROOT = path.resolve(__dirname, '..');
const RULES_ROOT = path.join(ROOT, 'games', 'the-last-100', 'rules');
const BARREL = path.join(RULES_ROOT, 'index.js');

const CATALOG = [
  { factory: 'createFoundingCrewRules', module: 'founding-crew', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createFoundingCrewRules },
  { factory: 'createLaborRules', module: 'labor', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createLaborRules },
  { factory: 'createInfrastructureRules', module: 'infrastructure', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createInfrastructureRules },
  { factory: 'createGoldRules', module: 'gold', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createGoldRules },
  { factory: 'createTeachingRules', module: 'teaching', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createTeachingRules },
  { factory: 'createProgressionRules', module: 'progression', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createProgressionRules },
  { factory: 'createConstructionRules', module: 'construction', slice: 'A', tested: true, host: 'host-integrated', appliedToKernel: false, fn: createConstructionRules },
  { factory: 'createRefugeeRules', module: 'refugees', slice: 'B', tested: true, host: 'stub', appliedToKernel: false, fn: createRefugeeRules },
  { factory: 'createTradeRules', module: 'trade', slice: 'B', tested: true, host: 'stub', appliedToKernel: false, fn: createTradeRules },
  { factory: 'createTowerDefenseRules', module: 'tower-defense', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createTowerDefenseRules },
  { factory: 'createSpeedRules', module: 'speed', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createSpeedRules },
  { factory: 'createScoreRules', module: 'score', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createScoreRules },
  { factory: 'createDiseaseRules', module: 'disease', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createDiseaseRules },
  { factory: 'createWeatherRules', module: 'weather', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createWeatherRules },
  { factory: 'createGovernmentRules', module: 'government', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createGovernmentRules },
  { factory: 'createEventRules', module: 'events', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createEventRules },
  { factory: 'createDynamicDifficultyRules', module: 'dynamic-difficulty', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createDynamicDifficultyRules },
  { factory: 'createSabotageRules', module: 'sabotage', slice: 'B+', tested: true, host: 'stub', appliedToKernel: false, fn: createSabotageRules },
  { factory: 'createMaintenanceRules', module: 'maintenance', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createMaintenanceRules },
  { factory: 'createFamilyRules', module: 'families', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createFamilyRules },
  { factory: 'createRecruitmentRules', module: 'recruitment', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createRecruitmentRules },
  { factory: 'createMoraleRules', module: 'morale', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createMoraleRules },
  { factory: 'createLogisticsRules', module: 'logistics', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createLogisticsRules },
  { factory: 'createLootItemRules', module: 'loot-items', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createLootItemRules },
  { factory: 'createMinigameRules', module: 'minigames', slice: 'later', tested: true, host: 'stub', appliedToKernel: false, fn: createMinigameRules },
];

function onDiskModules() {
  return fs.readdirSync(RULES_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function barrelRequires(source) {
  const found = [];
  const pattern = /require\('\.\/([^']+)'\)/g;
  let match = pattern.exec(source);
  while (match) {
    found.push(match[1]);
    match = pattern.exec(source);
  }
  return found;
}

test('rules barrel exports every create*Rules factory', () => {
  assert.strictEqual(CATALOG.length, 25);
  const modules = CATALOG.map((entry) => entry.module).sort();
  const factories = CATALOG.map((entry) => entry.factory);
  assert.strictEqual(modules.length, 25);
  assert.deepStrictEqual(onDiskModules(), modules);
  assert.deepStrictEqual(Object.keys(rules).sort(), factories.slice().sort());

  const sliceA = CATALOG.filter((entry) => entry.slice === 'A');
  const sliceB = CATALOG.filter((entry) => entry.slice === 'B');
  const later = CATALOG.filter((entry) => entry.slice === 'later' || entry.slice === 'B+');
  assert.strictEqual(sliceA.length, 7);
  assert.strictEqual(sliceB.length, 2);
  assert.strictEqual(later.length, 16);
  assert.ok(sliceA.every((entry) => entry.host === 'host-integrated'));
  assert.ok(sliceB.every((entry) => entry.host === 'stub'));
  assert.ok(later.every((entry) => entry.host === 'stub'));

  for (let i = 0; i < CATALOG.length; i += 1) {
    const entry = CATALOG[i];
    assert.strictEqual(typeof rules[entry.factory], 'function', entry.factory);
    assert.strictEqual(rules[entry.factory], entry.fn, entry.factory);
    assert.strictEqual(entry.tested, true, entry.factory);
    assert.strictEqual(entry.appliedToKernel, false, entry.factory);
  }
});

test('barrel require paths match on-disk directories; appliedToKernel is false', () => {
  const source = fs.readFileSync(BARREL, 'utf8');
  const required = barrelRequires(source).slice().sort();
  assert.deepStrictEqual(required, onDiskModules());
  assert.strictEqual(required.length, 25);
  assert.ok(source.includes('appliedToKernel is false for all 25'));
  assert.strictEqual(source.includes('simulation/kernel'), false);
  assert.strictEqual(source.includes('createKernel'), false);
  assert.strictEqual(source.includes('godot'), false);
  assert.strictEqual(source.includes('Math.random'), false);
  assert.strictEqual(source.includes('Date.now'), false);
  for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
    assert.strictEqual(source.includes(`require('node:${builtin}')`), false);
    assert.strictEqual(source.includes(`require('${builtin}')`), false);
  }
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);

  const stubFactories = [
    () => createTowerDefenseRules({ separateLevels: true, levels: [] }),
    createSpeedRules,
    createScoreRules,
    createDiseaseRules,
    createWeatherRules,
    createGovernmentRules,
    createEventRules,
    createDynamicDifficultyRules,
    createSabotageRules,
    createMaintenanceRules,
    createFamilyRules,
    createRecruitmentRules,
    createMoraleRules,
    createLogisticsRules,
    () => createLootItemRules({
      schemaVersion: 1,
      conditions: { good: { id: 'good', statMultiplier: 1, tradeValueMultiplier: 1, weight: 1 } },
      items: {
        'item.stub': {
          id: 'item.stub',
          category: 'materials',
          name: 'Stub',
          baseTradeValue: 1,
          baseStats: {},
          spriteBase: 'stub',
        },
      },
    }),
    createMinigameRules,
  ];
  for (let i = 0; i < stubFactories.length; i += 1) {
    const instance = stubFactories[i]();
    if (Object.prototype.hasOwnProperty.call(instance, 'appliedToKernel')) {
      assert.strictEqual(instance.appliedToKernel, false);
    }
  }
});
