'use strict';

const test = require('node:test');
const assert = require('node:assert');

const contract = require('../simulation/contract.js');
const {
  KernelError,
  SCHEMA_VERSION,
  canonicalJson,
  createKernel,
} = require('../simulation/kernel');

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof KernelError, `expected KernelError, got ${err && err.name}`);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function assertUnchanged(kernel, fn, code) {
  const before = kernel.exportState();
  const hash = kernel.stateHash();
  expectCode(fn, code);
  assert.deepStrictEqual(kernel.exportState(), before);
  assert.strictEqual(kernel.stateHash(), hash);
  assert.strictEqual(kernel.tick, before.tick);
}

function cmd(type, payload) {
  return { type, payload };
}

function world(seed, commands) {
  const kernel = createKernel({ seed });
  if (commands && commands.length > 0) kernel.apply(commands);
  return kernel;
}

function sameData(actual, expected) {
  assert.strictEqual(canonicalJson(actual), canonicalJson(expected));
}

test('life and role tables start empty and the tick does not age anyone', () => {
  assert.strictEqual(SCHEMA_VERSION, 8);
  assert.strictEqual(contract.SCHEMA_VERSION, 1);
  const kernel = world(2, [
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 4, lifespan: 10 }),
  ]);
  const born = kernel.exportState().lives.e1;
  assert.strictEqual(born.age, 4);
  assert.strictEqual(born.born, 0);
  assert.strictEqual(born.generation, 1);
  assert.deepStrictEqual(born.parents, []);
  const rng = kernel.exportState().rng;
  kernel.apply([cmd('advance', { ticks: 6 })]);
  assert.strictEqual(kernel.tick, 6);
  assert.strictEqual(kernel.exportState().lives.e1.age, 4);
  assert.strictEqual(kernel.exportState().lives.e1.alive, true);
  assert.deepStrictEqual(kernel.exportState().rng, rng);
  assert.deepStrictEqual(kernel.exportState().roles, {});
  const fresh = createKernel({ seed: 2 });
  assert.deepStrictEqual(fresh.exportState().lives, {});
  assert.deepStrictEqual(fresh.exportState().roles, {});
});

test('birth, aging, and succession replay from the journal', () => {
  const script = [
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 1, lifespan: 4 }),
    cmd('define-role', { name: 'lead' }),
    cmd('appoint', { role: 'lead', id: 'e1' }),
    cmd('give-birth', { parents: ['e1'], lifespan: 9 }),
    cmd('age', { id: 'e1', amount: 10 }),
    cmd('succeed', { role: 'lead', id: 'e2' }),
  ];
  const batch = world(11, script);
  const stepped = createKernel({ seed: 11 });
  for (const command of script) stepped.apply([command]);
  assert.strictEqual(batch.stateHash(), stepped.stateHash());
  assert.deepStrictEqual(batch.exportState(), stepped.exportState());

  const state = batch.exportState();
  assert.strictEqual(state.tick, 0);
  assert.strictEqual(state.nextEntitySeq, 3);
  assert.strictEqual(state.lives.e1.alive, false);
  assert.strictEqual(state.lives.e1.age, 4);
  assert.strictEqual(state.lives.e2.age, 0);
  assert.strictEqual(state.lives.e2.generation, 2);
  assert.deepStrictEqual(state.lives.e2.parents, ['e1']);
  assert.strictEqual(state.lives.e2.alive, true);
  assert.strictEqual(state.roles.lead.holder, 'e2');
  assert.deepStrictEqual(state.journal.map((event) => event.type), [
    'entity-created',
    'life-begun',
    'role-defined',
    'role-appointed',
    'entity-created',
    'life-born',
    'life-aged',
    'life-ended',
    'role-succeeded',
  ]);
  const aged = state.journal[6];
  assert.strictEqual(aged.previous, 1);
  assert.strictEqual(aged.age, 4);
  assert.strictEqual(aged.applied, 3);
  assert.strictEqual(aged.requested, 10);
  assert.strictEqual(state.journal[7].cause, 'lifespan');
  assert.strictEqual(state.journal[7].age, 4);
  const passed = state.journal[8];
  assert.strictEqual(passed.from, 'e1');
  assert.strictEqual(passed.to, 'e2');
  assert.strictEqual(passed.fromGeneration, 1);
  assert.strictEqual(passed.toGeneration, 2);
  assert.deepStrictEqual(state.entities.e2.components, {});
  assert.deepStrictEqual(state.proficiency, {});

  const reversed = world(11, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 2, lifespan: 8 }),
    cmd('begin-life', { id: 'e2', age: 2, lifespan: 8 }),
    cmd('give-birth', { parents: ['e2', 'e1'], lifespan: 6 }),
  ]);
  const ordered = world(11, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 2, lifespan: 8 }),
    cmd('begin-life', { id: 'e2', age: 2, lifespan: 8 }),
    cmd('give-birth', { parents: ['e1', 'e2'], lifespan: 6 }),
  ]);
  assert.strictEqual(reversed.stateHash(), ordered.stateHash());
  assert.deepStrictEqual(reversed.exportState().lives.e3.parents, ['e1', 'e2']);
  assert.strictEqual(reversed.exportState().lives.e3.generation, 2);
  sameData(reversed.exportState().lives.e3, ordered.exportState().lives.e3);
});

test('a role passes only to a living descendant after death', () => {
  const kernel = world(6, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 3, lifespan: 6 }),
    cmd('begin-life', { id: 'e2', age: 3, lifespan: 6 }),
    cmd('define-role', { name: 'lead' }),
    cmd('appoint', { role: 'lead', id: 'e1' }),
    cmd('give-birth', { parents: ['e1'], lifespan: 12 }),
    cmd('give-birth', { parents: ['e3'], lifespan: 12 }),
  ]);
  assert.strictEqual(kernel.exportState().lives.e3.generation, 2);
  assert.strictEqual(kernel.exportState().lives.e4.generation, 3);
  assert.deepStrictEqual(kernel.exportState().lives.e4.parents, ['e3']);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('succeed', { role: 'lead', id: 'e3' }),
  ]), 'holder-alive');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('appoint', { role: 'lead', id: 'e3' }),
  ]), 'role-held');
  kernel.apply([cmd('end-life', { id: 'e1', cause: 'injury' })]);
  assert.strictEqual(kernel.exportState().lives.e1.alive, false);
  assert.strictEqual(kernel.exportState().lives.e1.age, 3);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('succeed', { role: 'lead', id: 'e2' }),
  ]), 'not-descendant');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('end-life', { id: 'e3', cause: 'injury' }),
    cmd('succeed', { role: 'lead', id: 'e3' }),
  ]), 'dead');
  assert.strictEqual(kernel.exportState().lives.e3.alive, true);
  kernel.apply([cmd('succeed', { role: 'lead', id: 'e4' })]);
  assert.strictEqual(kernel.exportState().roles.lead.holder, 'e4');
  const passed = kernel.exportState().journal.at(-1);
  assert.strictEqual(passed.type, 'role-succeeded');
  assert.strictEqual(passed.fromGeneration, 1);
  assert.strictEqual(passed.toGeneration, 3);
});

test('death stops action and keeps knowledge until it is forgotten', () => {
  const kernel = world(8, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 1, lifespan: 20 }),
    cmd('begin-life', { id: 'e2', age: 1, lifespan: 20 }),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 }),
    cmd('create-record', { id: 'e1', skill: 'heat' }),
    cmd('grant-access', { record: 'r1', id: 'e2' }),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 3 }),
    cmd('define-option', { name: 'rest', terms: [{ source: 'constant', value: 1, weight: 1 }] }),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 5, value: 1 }),
    cmd('open-health', { id: 'e1', min: 0, max: 8, value: 4 }),
  ]);
  kernel.apply([cmd('end-life', { id: 'e1', cause: 'injury' })]);
  assert.strictEqual(kernel.exportState().proficiency.e1.heat, 2);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 3);
  const blocked = [
    [cmd('age', { id: 'e1', amount: 1 }), 'dead'],
    [cmd('give-birth', { parents: ['e1'], lifespan: 4 }), 'dead'],
    [cmd('perform', { id: 'e1', skill: 'heat', level: 1 }), 'dead'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }), 'dead'],
    [cmd('consume', { id: 'e1', resource: 'grain', amount: 1 }), 'dead'],
    [cmd('transfer', { from: 'e2', to: 'e1', resource: 'grain', amount: 1 }), 'dead'],
    [cmd('open-inventory', { id: 'e1' }), 'dead'],
    [cmd('decide', { id: 'e1' }), 'dead'],
    [cmd('change-need', { id: 'e1', name: 'rest', delta: 1 }), 'dead'],
    [cmd('change-health', { id: 'e1', delta: -1 }), 'dead'],
    [cmd('open-need', { id: 'e1', name: 'hunger', min: 0, max: 3, value: 0 }), 'dead'],
    [cmd('open-health', { id: 'e1', min: 0, max: 5, value: 1 }), 'dead'],
    [cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 }), 'dead'],
    [cmd('create-record', { id: 'e1', skill: 'heat' }), 'dead'],
  ];
  for (const [command, code] of blocked) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  assertUnchanged(kernel, () => kernel.apply([
    cmd('close-inventory', { id: 'e1' }),
  ]), 'inventory-not-empty');

  const moved = kernel.apply([
    cmd('transfer', { from: 'e1', to: 'e2', resource: 'grain', amount: 3 }),
  ]);
  assert.strictEqual(moved[0].type, 'resource-transferred');
  assert.strictEqual(moved[0].fromBalance, 0);
  assert.strictEqual(moved[0].toBalance, 3);
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories.e1, 'grain'), false);
  assert.strictEqual(kernel.exportState().inventories.e2.grain, 3);
  kernel.apply([
    cmd('close-inventory', { id: 'e1' }),
    cmd('close-need', { id: 'e1', name: 'rest' }),
    cmd('close-health', { id: 'e1' }),
  ]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories, 'e1'), false);
  assert.strictEqual(Object.hasOwn(kernel.exportState().needs, 'e1'), false);
  assert.strictEqual(Object.hasOwn(kernel.exportState().health, 'e1'), false);

  kernel.apply([cmd('forget-proficiency', { id: 'e1', skill: 'heat' })]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().proficiency, 'e1'), false);
  assert.strictEqual(kernel.exportState().records.r1.level, 2);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('study-record', { id: 'e1', record: 'r1', ticks: 1 }),
  ]), 'dead');
  kernel.apply([cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 })]);
  assert.strictEqual(kernel.exportState().proficiency.e2.heat, 1);

  assertUnchanged(kernel, () => kernel.apply([
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e3', age: 0, lifespan: 2 }),
    cmd('end-life', { id: 'e3', cause: 'injury' }),
    cmd('open-inventory', { id: 'e3' }),
  ]), 'dead');
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories, 'e3'), false);
});

test('life commands reject bad lineage and a life record cannot be removed', () => {
  const kernel = world(4, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 0, lifespan: 3 }),
    cmd('define-role', { name: 'lead' }),
  ]);
  const cases = [
    [cmd('begin-life', { id: 'e1', age: 0, lifespan: 3 }), 'duplicate-life'],
    [cmd('begin-life', { id: 'e9', age: 0, lifespan: 3 }), 'unknown-entity'],
    [cmd('begin-life', { id: 'e2', age: 3, lifespan: 3 }), 'invalid-payload'],
    [cmd('age', { id: 'e1', amount: 0 }), 'invalid-payload'],
    [cmd('give-birth', { parents: [], lifespan: 2 }), 'invalid-payload'],
    [cmd('give-birth', { parents: ['e1', 'e1'], lifespan: 2 }), 'invalid-payload'],
    [cmd('give-birth', { parents: ['e1', 'e2', 'e3'], lifespan: 2 }), 'invalid-payload'],
    [cmd('end-life', { id: 'e1', cause: 'bad cause' }), 'invalid-payload'],
    [cmd('appoint', { role: 'lead', id: 'e9' }), 'unknown-entity'],
    [cmd('appoint', { role: 'missing', id: 'e1' }), 'unknown-role'],
    [cmd('succeed', { role: 'lead', id: 'e1' }), 'role-vacant'],
    [cmd('define-role', { name: 'lead' }), 'duplicate-role'],
    [cmd('remove-entity', { id: 'e1' }), 'entity-has-life'],
  ];
  for (const [command, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  kernel.apply([cmd('end-life', { id: 'e1', cause: 'injury' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-has-life');
  assert.strictEqual(kernel.exportState().lives.e1.alive, false);
});

test('a failed life command rolls back birth, death, and an earlier life', () => {
  const fresh = createKernel({ seed: 1 });
  assertUnchanged(fresh, () => fresh.apply([
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 0, lifespan: 2 }),
    cmd('age', { id: 'e1', amount: 2 }),
    cmd('appoint', { role: 'lead', id: 'e1' }),
  ]), 'unknown-role');
  assert.deepStrictEqual(fresh.exportState().entities, {});
  assert.deepStrictEqual(fresh.exportState().lives, {});
  assert.strictEqual(fresh.tick, 0);

  const kernel = world(1, [
    cmd('create-entity', {}),
    cmd('begin-life', { id: 'e1', age: 0, lifespan: 2 }),
  ]);
  const committed = kernel.exportState();
  assertUnchanged(kernel, () => kernel.apply([
    cmd('age', { id: 'e1', amount: 2 }),
    cmd('appoint', { role: 'missing', id: 'e1' }),
  ]), 'unknown-role');
  assert.deepStrictEqual(kernel.exportState(), committed);
  assert.strictEqual(kernel.exportState().lives.e1.alive, true);
  assert.strictEqual(kernel.exportState().lives.e1.age, 0);
  const events = kernel.apply([cmd('age', { id: 'e1', amount: 1 })]);
  assert.strictEqual(events.length, 1);
  assert.strictEqual(events[0].type, 'life-aged');
  assert.strictEqual(kernel.exportState().lives.e1.age, 1);
  assert.strictEqual(kernel.exportState().lives.e1.alive, true);
  const died = kernel.apply([cmd('age', { id: 'e1', amount: 1 })]);
  assert.deepStrictEqual(died.map((event) => event.type), ['life-aged', 'life-ended']);
  assert.strictEqual(kernel.exportState().lives.e1.alive, false);
  assert.deepStrictEqual(kernel.exportState().rng, committed.rng);
});
