'use strict';

/**
 * The Last 100 founding-crew creation rules.
 * Does not tick a world or import the simulation kernel.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const table = require('../games/the-last-100/content/founding-crew.json');
const {
  ERROR_CODES,
  FoundingCrewError,
  createFoundingCrewRules,
} = require('../games/the-last-100/rules/founding-crew');

const ROOT = path.resolve(__dirname, '..');
const RULES_DIR = path.join(ROOT, 'games', 'the-last-100', 'rules', 'founding-crew');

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

function codes(report) {
  return report.errors.map((error) => error.code);
}

test('pack templates for generalists and experts are both legal under budget and cap', () => {
  const rules = createFoundingCrewRules(table);
  assert.strictEqual(rules.capacity, 100);
  assert.strictEqual(rules.budget, 100);
  assert.strictEqual(rules.minimumCrewSize, 4);
  assert.strictEqual(rules.creationPointsAreNotGold, true);

  const scavenger = rules.fromTemplate('crew.shape.scavenger');
  assert.strictEqual(scavenger.ok, true);
  assert.strictEqual(scavenger.size, 4);
  assert.strictEqual(scavenger.cost, 32);
  assert.strictEqual(scavenger.residents[0].archetype, 'generalist');
  assert.ok(scavenger.size < rules.capacity);

  const generalists = rules.fromTemplate('crew.shape.generalist-heavy');
  assert.strictEqual(generalists.ok, true);
  assert.strictEqual(generalists.size, 12);
  assert.strictEqual(generalists.cost, 96);
  assert.strictEqual(generalists.remainingPoints, 4);
  assert.strictEqual(generalists.remainingCapacity, 88);
  assert.strictEqual(generalists.residents.length, 12);
  assert.strictEqual(generalists.residents[0].archetype, 'generalist');
  assert.strictEqual(generalists.residents[0].talentCount, 0);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(generalists, 'gold'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(generalists, 'remainingGold'), false);

  const experts = rules.fromTemplate('crew.shape.expert-heavy');
  assert.strictEqual(experts.ok, true);
  assert.strictEqual(experts.size, 4);
  assert.strictEqual(experts.cost, 100);
  assert.strictEqual(experts.remainingPoints, 0);
  assert.strictEqual(experts.residents.length, 4);
  assert.strictEqual(experts.residents[0].archetype, 'expert');
  assert.strictEqual(experts.residents[0].talentCount, 2);
  assert.ok(experts.size >= rules.minimumCrewSize);
  assert.ok(experts.size <= rules.capacity);
  assert.ok(experts.cost <= rules.budget);

  const mixed = rules.fromTemplate('crew.shape.mixed');
  assert.strictEqual(mixed.ok, true);
  assert.strictEqual(mixed.size, 8);
  assert.strictEqual(mixed.cost, 98);
});

test('evaluate accounts creation points without spending Gold', () => {
  const rules = createFoundingCrewRules(table);
  const report = rules.evaluate({
    members: [
      { archetype: 'expert', count: 2 },
      { archetype: 'generalist', count: 6 },
    ],
  });
  assert.strictEqual(report.ok, true);
  assert.strictEqual(report.cost, 2 * 25 + 6 * 8);
  assert.strictEqual(report.size, 8);
  assert.strictEqual(report.remainingPoints, 100 - report.cost);
  assert.strictEqual(rules.costOf({ members: [{ archetype: 'generalist', count: 12 }] }), 96);
  assert.strictEqual(rules.sizeOf({ members: [{ archetype: 'expert', count: 4 }] }), 4);
  assert.deepStrictEqual(report.members, [
    { archetype: 'expert', count: 2, unitCost: 25, cost: 50 },
    { archetype: 'generalist', count: 6, unitCost: 8, cost: 48 },
  ]);
});

test('accept expands a resident roster from members or residents', () => {
  const rules = createFoundingCrewRules(table);
  const fromMembers = rules.accept({ members: [{ archetype: 'expert', count: 4 }] });
  assert.strictEqual(fromMembers.residents.length, 4);
  assert.strictEqual(fromMembers.residents[3].index, 3);
  assert.strictEqual(fromMembers.residents[3].creationPointCost, 25);

  const fromResidents = rules.accept({
    residents: [
      { archetype: 'generalist' },
      { archetype: 'generalist' },
      { archetype: 'generalist' },
      { archetype: 'expert' },
    ],
  });
  assert.strictEqual(fromResidents.ok, true);
  assert.strictEqual(fromResidents.size, 4);
  assert.strictEqual(fromResidents.cost, 8 * 3 + 25);
  assert.strictEqual(fromResidents.members[0].archetype, 'generalist');
  assert.strictEqual(fromResidents.members[0].count, 3);
});

test('rejects empty crew, below-minimum, over-budget, and over-cap', () => {
  const rules = createFoundingCrewRules(table);

  const empty = rules.evaluate({ members: [] });
  assert.strictEqual(empty.ok, false);
  assert.deepStrictEqual(codes(empty), [ERROR_CODES.EMPTY_CREW]);
  assert.throws(
    () => rules.accept({ members: [] }),
    (error) => error instanceof FoundingCrewError && error.code === ERROR_CODES.EMPTY_CREW,
  );

  const small = rules.evaluate({ members: [{ archetype: 'expert', count: 3 }] });
  assert.strictEqual(small.ok, false);
  assert.strictEqual(small.size, 3);
  assert.strictEqual(small.cost, 75);
  assert.deepStrictEqual(codes(small), [ERROR_CODES.BELOW_MINIMUM]);

  const overBudget = rules.evaluate({ members: [{ archetype: 'generalist', count: 13 }] });
  assert.strictEqual(overBudget.ok, false);
  assert.strictEqual(overBudget.cost, 104);
  assert.ok(codes(overBudget).includes(ERROR_CODES.OVER_BUDGET));

  const fiveExperts = rules.evaluate({ members: [{ archetype: 'expert', count: 5 }] });
  assert.strictEqual(fiveExperts.ok, false);
  assert.strictEqual(fiveExperts.cost, 125);
  assert.deepStrictEqual(codes(fiveExperts), [ERROR_CODES.OVER_BUDGET]);

  const cheap = createFoundingCrewRules({
    capacity: 100,
    creationPointBudget: 200,
    minimumCrewSize: 4,
    creationPointsAreNotGold: true,
    recurringSalaries: false,
    archetypes: [{ id: 'generalist', creationPointCost: 1, talentCount: 0, skillHint: 'broad-low' }],
  });
  const overCap = cheap.evaluate({ members: [{ archetype: 'generalist', count: 101 }] });
  assert.strictEqual(overCap.ok, false);
  assert.strictEqual(overCap.size, 101);
  assert.ok(codes(overCap).includes(ERROR_CODES.OVER_CAPACITY));
  assert.strictEqual(codes(overCap).includes(ERROR_CODES.OVER_BUDGET), false);
});

test('rejects unknown archetypes and invalid selections', () => {
  const rules = createFoundingCrewRules(table);
  const unknown = rules.evaluate({ members: [{ archetype: 'hero', count: 4 }] });
  assert.strictEqual(unknown.ok, false);
  assert.ok(codes(unknown).includes(ERROR_CODES.UNKNOWN_ARCHETYPE));

  const zero = rules.evaluate({ members: [{ archetype: 'generalist', count: 0 }] });
  assert.ok(codes(zero).includes(ERROR_CODES.INVALID_COUNT));

  assert.throws(
    () => rules.fromTemplate('crew.shape.missing'),
    (error) => error instanceof FoundingCrewError && error.code === ERROR_CODES.UNKNOWN_TEMPLATE,
  );
  assert.throws(() => createFoundingCrewRules({ capacity: 100 }), FoundingCrewError);
  assert.throws(
    () => createFoundingCrewRules({
      capacity: 100,
      creationPointBudget: 100,
      minimumCrewSize: 4,
      creationPointsAreNotGold: false,
      archetypes: [{ id: 'generalist', creationPointCost: 8 }],
    }),
    (error) => error instanceof FoundingCrewError && error.code === ERROR_CODES.INVALID_TABLE,
  );
});

test('rules sources stay free of kernel and Node host builtins', () => {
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
    assert.strictEqual(source.includes('Math.random'), false, label);
    assert.strictEqual(source.includes('Date.now'), false, label);
    for (const builtin of ['fs', 'path', 'child_process', 'http', 'net', 'crypto']) {
      assert.strictEqual(source.includes(`require('node:${builtin}')`), false, label);
      assert.strictEqual(source.includes(`require('${builtin}')`), false, label);
    }
  }
  assert.strictEqual(fs.existsSync(path.join(RULES_DIR, 'STATUS.md')), true);
});
