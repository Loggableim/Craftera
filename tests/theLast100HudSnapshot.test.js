'use strict';

/**
 * JS projector for the Godot HUD dictionary.
 * Does not spawn Godot and does not claim a playable game.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('path');

const resourcesTable = require('../games/the-last-100/content/resources.json');
const recipes = require('../games/the-last-100/content/recipes.json');
const { createGoldRules } = require('../games/the-last-100/rules/gold');
const {
  HUD_CHIP_IDS,
  pickHudAlert,
  projectHudSnapshot,
  rankHudAlertSeverity,
} = require('../games/the-last-100/presentation');

const PRESENTATION = path.join(
  path.resolve(__dirname, '..'),
  'games',
  'the-last-100',
  'presentation',
);

test('projectHudSnapshot maps supplies and oxygen onto the air chip', () => {
  const snapshot = projectHudSnapshot({
    resources: {
      food: 4,
      water: 5,
      oxygen: 9,
      air: 1,
      power: 2,
      metal: 8,
    },
  });

  assert.deepStrictEqual(snapshot.chips, {
    [HUD_CHIP_IDS.food]: 4,
    [HUD_CHIP_IDS.water]: 5,
    [HUD_CHIP_IDS.air]: 9,
    [HUD_CHIP_IDS.power]: 2,
  });
  assert.deepStrictEqual(snapshot.resources, {
    food: 4,
    water: 5,
    oxygen: 9,
    power: 2,
  });
  assert.strictEqual(Object.hasOwn(snapshot.resources, 'air'), false);
  assert.strictEqual(Object.hasOwn(snapshot.resources, 'metal'), false);
  assert.strictEqual(Object.hasOwn(snapshot, 'alerts'), false);
});

test('missing resource keys are omitted so Godot keeps the dash', () => {
  const snapshot = projectHudSnapshot({
    resources: { food: 1, water: null, power: '', oxygen: undefined },
  });

  assert.deepStrictEqual(snapshot.chips, {
    [HUD_CHIP_IDS.food]: 1,
  });
  assert.deepStrictEqual(snapshot.resources, { food: 1 });
  assert.strictEqual(Object.hasOwn(snapshot.chips, HUD_CHIP_IDS.water), false);
  assert.strictEqual(Object.hasOwn(snapshot.chips, HUD_CHIP_IDS.air), false);
  assert.strictEqual(Object.hasOwn(snapshot.chips, HUD_CHIP_IDS.power), false);
  assert.strictEqual(Object.hasOwn(snapshot.chips, HUD_CHIP_IDS.gold), false);
});

test('an air alias fills the air chip without inventing oxygen', () => {
  const snapshot = projectHudSnapshot({ resources: { air: 3 } });
  assert.strictEqual(snapshot.chips[HUD_CHIP_IDS.air], 3);
  assert.strictEqual(Object.hasOwn(snapshot.resources, 'oxygen'), false);
});

test('zero is kept and the input object is not mutated', () => {
  const resources = { food: 0, water: 1 };
  const snapshot = projectHudSnapshot({ resources });
  assert.strictEqual(snapshot.chips[HUD_CHIP_IDS.food], 0);
  assert.deepStrictEqual(resources, { food: 0, water: 1 });
});

test('gold prefers a rules ledger over resources.gold', () => {
  const gold = createGoldRules({ resources: resourcesTable, recipes });
  const ledger = gold.craft(gold.createLedger(), 'recipe.pump-controller');
  assert.strictEqual(ledger.gold, 60);

  const snapshot = projectHudSnapshot({
    resources: { gold: 999, food: 1 },
    gold: ledger,
  });

  assert.strictEqual(snapshot.chips[HUD_CHIP_IDS.gold], 60);
  assert.strictEqual(snapshot.resources.gold, 60);
  assert.strictEqual(snapshot.chips[HUD_CHIP_IDS.food], 1);
});

test('gold can be a rules balance call or resources.gold', () => {
  const gold = createGoldRules({ resources: resourcesTable, recipes });
  const ledger = gold.createLedger({ gold: 15 });
  const fromRules = projectHudSnapshot({
    resources: {},
    gold: { rules: gold, ledger },
  });
  assert.strictEqual(fromRules.chips[HUD_CHIP_IDS.gold], 15);
  assert.strictEqual(gold.balance(ledger), 15);

  const fromResources = projectHudSnapshot({ resources: { gold: 7 } });
  assert.strictEqual(fromResources.resources.gold, 7);

  const invalidLedger = projectHudSnapshot({
    resources: { gold: 7 },
    gold: { gold: -1 },
  });
  assert.strictEqual(Object.hasOwn(invalidLedger.chips, HUD_CHIP_IDS.gold), false);
});

test('alerts are normalized and the highest severity wins ties by order', () => {
  assert.strictEqual(rankHudAlertSeverity('info'), 0);
  assert.strictEqual(rankHudAlertSeverity('yellow'), 1);
  assert.strictEqual(rankHudAlertSeverity('red'), 2);

  const alerts = [
    { message: 'filters', severity: 'caution' },
    { text: 'breach', severity: 'critical' },
    'note',
    { text: 'later caution', severity: 'yellow' },
  ];
  assert.deepStrictEqual(pickHudAlert(alerts), {
    text: 'breach',
    severity: 'critical',
  });
  assert.deepStrictEqual(
    pickHudAlert([
      { text: 'first', severity: 'caution' },
      { text: 'second', severity: 'amber' },
    ]),
    { text: 'first', severity: 'caution' },
  );

  const snapshot = projectHudSnapshot({
    resources: { food: 1 },
    alerts,
  });
  assert.deepStrictEqual(snapshot.alerts, [
    { text: 'filters', severity: 'caution' },
    { text: 'breach', severity: 'critical' },
    { text: 'note', severity: 'info' },
    { text: 'later caution', severity: 'caution' },
  ]);
  assert.strictEqual(Object.hasOwn(
    projectHudSnapshot({ resources: {}, alerts: [] }),
    'alerts',
  ), false);
});

test('presentation code does not load Godot or the simulation kernel', () => {
  const files = fs.readdirSync(PRESENTATION).filter((name) => name.endsWith('.js'));
  assert.ok(files.length >= 1);
  const joined = files.map((name) => fs.readFileSync(path.join(PRESENTATION, name), 'utf8')).join('\n');
  assert.match(joined, /function projectHudSnapshot/);
  assert.match(joined, /hud\.chip\.air/);
  assert.doesNotMatch(joined, /require\([^)]*simulation\/kernel/);
  assert.doesNotMatch(joined, /require\([^)]*godot/);
  assert.match(joined, /not a playable game/i);
});
