'use strict';

/**
 * Last 100 rules barrel. Asserts every on-disk create*Rules factory is exported.
 * Not playable. Does not import the simulation kernel.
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

const ROOT = path.resolve(__dirname, '..');
const RULES_ROOT = path.join(ROOT, 'games', 'the-last-100', 'rules');
const BARREL = path.join(RULES_ROOT, 'index.js');

const MODULES = [
  'construction',
  'disease',
  'dynamic-difficulty',
  'events',
  'families',
  'founding-crew',
  'gold',
  'government',
  'infrastructure',
  'labor',
  'logistics',
  'maintenance',
  'morale',
  'progression',
  'recruitment',
  'refugees',
  'sabotage',
  'score',
  'speed',
  'teaching',
  'tower-defense',
  'trade',
  'weather',
];

const FACTORIES = [
  'createFoundingCrewRules',
  'createLaborRules',
  'createInfrastructureRules',
  'createGoldRules',
  'createTeachingRules',
  'createProgressionRules',
  'createConstructionRules',
  'createRefugeeRules',
  'createTradeRules',
  'createTowerDefenseRules',
  'createSpeedRules',
  'createScoreRules',
  'createDiseaseRules',
  'createWeatherRules',
  'createGovernmentRules',
  'createEventRules',
  'createDynamicDifficultyRules',
  'createSabotageRules',
  'createMaintenanceRules',
  'createFamilyRules',
  'createRecruitmentRules',
  'createMoraleRules',
  'createLogisticsRules',
];

function onDiskModules() {
  return fs.readdirSync(RULES_ROOT, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

test('rules barrel exports every create*Rules factory', () => {
  assert.strictEqual(FACTORIES.length, 23);
  assert.strictEqual(MODULES.length, 23);
  assert.deepStrictEqual(onDiskModules(), MODULES);
  assert.deepStrictEqual(Object.keys(rules).sort(), FACTORIES.slice().sort());
  assert.strictEqual(rules.createFoundingCrewRules, createFoundingCrewRules);
  assert.strictEqual(rules.createLaborRules, createLaborRules);
  assert.strictEqual(rules.createInfrastructureRules, createInfrastructureRules);
  assert.strictEqual(rules.createGoldRules, createGoldRules);
  assert.strictEqual(rules.createTeachingRules, createTeachingRules);
  assert.strictEqual(rules.createProgressionRules, createProgressionRules);
  assert.strictEqual(rules.createConstructionRules, createConstructionRules);
  assert.strictEqual(rules.createRefugeeRules, createRefugeeRules);
  assert.strictEqual(rules.createTradeRules, createTradeRules);
  assert.strictEqual(rules.createTowerDefenseRules, createTowerDefenseRules);
  assert.strictEqual(rules.createSpeedRules, createSpeedRules);
  assert.strictEqual(rules.createScoreRules, createScoreRules);
  assert.strictEqual(rules.createDiseaseRules, createDiseaseRules);
  assert.strictEqual(rules.createWeatherRules, createWeatherRules);
  assert.strictEqual(rules.createGovernmentRules, createGovernmentRules);
  assert.strictEqual(rules.createEventRules, createEventRules);
  assert.strictEqual(rules.createDynamicDifficultyRules, createDynamicDifficultyRules);
  assert.strictEqual(rules.createSabotageRules, createSabotageRules);
  assert.strictEqual(rules.createMaintenanceRules, createMaintenanceRules);
  assert.strictEqual(rules.createFamilyRules, createFamilyRules);
  assert.strictEqual(rules.createRecruitmentRules, createRecruitmentRules);
  assert.strictEqual(rules.createMoraleRules, createMoraleRules);
  assert.strictEqual(rules.createLogisticsRules, createLogisticsRules);
  for (let i = 0; i < FACTORIES.length; i += 1) {
    assert.strictEqual(typeof rules[FACTORIES[i]], 'function', FACTORIES[i]);
  }
});

test('rules barrel stays free of kernel and host builtins', () => {
  const source = fs.readFileSync(BARREL, 'utf8');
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
});
