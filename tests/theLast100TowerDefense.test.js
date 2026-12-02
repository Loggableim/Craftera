'use strict';

/**
 * The Last 100 tower-defense level descriptors.
 * Separate levels, explicit outcomes, no combat sim, no kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const table = require('../games/the-last-100/content/tower-defense.json');
const {
  ERROR_CODES,
  OUTCOMES,
  TowerDefenseError,
  createTowerDefenseRules,
} = require('../games/the-last-100/rules/tower-defense');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'tower-defense');

function walk(dir, visit) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      walk(full, visit);
    } else {
      visit(full);
    }
  }
}

function rules() {
  return createTowerDefenseRules(table);
}

test('pack is not Slice A; separate levels; combat is an honest stub', () => {
  assert.strictEqual(table.includedInSliceA, false);
  assert.strictEqual(table.notInSliceA, true);
  assert.strictEqual(table.separateLevels, true);
  assert.strictEqual(table.inBunkerTickOnly, false);
  assert.strictEqual(table.combatSimulated, false);
  assert.strictEqual(table.playableCombat, false);
  assert.deepStrictEqual(table.levels, []);

  const td = rules();
  assert.strictEqual(td.notInSliceA, true);
  assert.strictEqual(td.includedInSliceA, false);
  assert.strictEqual(td.separateLevels, true);
  assert.strictEqual(td.inBunkerTickOnly, false);
  assert.strictEqual(td.combatSimulated, false);
  assert.strictEqual(td.playableCombat, false);
  assert.strictEqual(td.packLevelsEmpty, true);
  assert.deepStrictEqual(td.levelIds, [
    'td.level.dust-gate',
    'td.level.pump-yard',
    'td.level.salt-ridge',
  ]);

  const dust = td.levelOf('td.level.dust-gate');
  assert.strictEqual(dust.combatSimulated, false);
  assert.strictEqual(dust.separateLevel, true);
  assert.strictEqual(dust.inBunkerTick, false);
  assert.deepStrictEqual(dust.entryCost, { ammunition: true, power: true, gold: false });
  assert.ok(dust.waves.every((wave) => wave.stub === true));

  assert.throws(
    () => createTowerDefenseRules({ ...table, includedInSliceA: true }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.SLICE_A_FORBIDDEN,
  );
  assert.throws(
    () => createTowerDefenseRules({ ...table, inBunkerTickOnly: true }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.BUNKER_TICK_FORBIDDEN,
  );
});

test('startLevel and resolveLevel record explicit victory or defeat without simulating combat', () => {
  const td = rules();
  let campaign = td.createCampaign();
  campaign = td.startLevel(campaign, { levelId: 'td.level.dust-gate' });
  assert.strictEqual(campaign.active.levelId, 'td.level.dust-gate');
  assert.strictEqual(campaign.active.status, 'in-progress');
  assert.strictEqual(campaign.active.combatSimulated, false);
  assert.strictEqual(campaign.events[0].type, 'td-level-started');

  campaign = td.resolveLevel(campaign, {
    levelId: 'td.level.dust-gate',
    outcome: OUTCOMES.VICTORY,
  });
  assert.strictEqual(campaign.active, null);
  assert.strictEqual(campaign.results[0].outcome, 'victory');
  assert.strictEqual(campaign.results[0].combatSimulated, false);
  assert.strictEqual(campaign.events[0].type, 'td-level-resolved');
  assert.strictEqual(Object.prototype.hasOwnProperty.call(campaign.results[0], 'kills'), false);

  campaign = td.startLevel(campaign, { levelId: 'td.level.pump-yard' });
  campaign = td.resolveLevel(campaign, {
    levelId: 'td.level.pump-yard',
    outcome: OUTCOMES.DEFEAT,
  });
  assert.strictEqual(campaign.results[1].outcome, 'defeat');
  assert.strictEqual(campaign.results[1].combatSimulated, false);
});

test('unknown levels and implicit outcomes are rejected', () => {
  const td = rules();
  const fresh = td.createCampaign();
  assert.throws(
    () => td.startLevel(fresh, { levelId: 'td.level.missing' }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.UNKNOWN_LEVEL,
  );
  assert.throws(
    () => td.levelOf('td.level.bunker-raid'),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.UNKNOWN_LEVEL,
  );

  const started = td.startLevel(fresh, { levelId: 'td.level.salt-ridge' });
  assert.throws(
    () => td.startLevel(started, { levelId: 'td.level.dust-gate' }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.ALREADY_IN_PROGRESS,
  );
  assert.throws(
    () => td.resolveLevel(started, { levelId: 'td.level.dust-gate', outcome: 'victory' }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.LEVEL_MISMATCH,
  );
  assert.throws(
    () => td.resolveLevel(started, { levelId: 'td.level.salt-ridge' }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.UNKNOWN_OUTCOME,
  );
  assert.throws(
    () => td.resolveLevel(fresh, { levelId: 'td.level.salt-ridge', outcome: 'victory' }),
    (error) => error instanceof TowerDefenseError && error.code === ERROR_CODES.NOTHING_IN_PROGRESS,
  );
});

test('tower-defense sources stay free of kernel and host builtins', () => {
  const files = [];
  walk(RULES_DIR, (file) => {
    if (file.endsWith('.js')) files.push(file);
  });
  assert.ok(files.length >= 1);
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const label = path.relative(ROOT, file);
    assert.strictEqual(source.includes('simulation/kernel'), false, label);
    assert.strictEqual(source.includes('createKernel'), false, label);
    assert.strictEqual(source.includes('godot'), false, label);
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
  const loadedKernel = Object.keys(require.cache).some((id) => /simulation[\\/]+kernel/.test(id));
  assert.strictEqual(loadedKernel, false);
});
