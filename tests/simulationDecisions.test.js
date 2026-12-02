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

function lastDecision(kernel) {
  const journal = kernel.exportState().journal;
  return journal[journal.length - 1];
}

test('relation and option tables start empty', () => {
  assert.strictEqual(SCHEMA_VERSION, 6);
  assert.strictEqual(contract.SCHEMA_VERSION, 1);
  const kernel = createKernel({ seed: 2 });
  const state = kernel.exportState();
  assert.strictEqual(state.schemaVersion, 6);
  assert.deepStrictEqual(state.relationKinds, {});
  assert.deepStrictEqual(state.relations, {});
  assert.deepStrictEqual(state.options, {});
  kernel.apply([
    cmd('create-entity', {}),
    cmd('advance', { ticks: 2 }),
    cmd('draw-random', { count: 1 }),
    cmd('set-component', { id: 'e1', name: 'bond', value: 9 }),
  ]);
  const after = kernel.exportState();
  assert.deepStrictEqual(after.relationKinds, {});
  assert.deepStrictEqual(after.relations, {});
  assert.deepStrictEqual(after.options, {});
  assert.strictEqual(after.entities.e1.components.bond, 9);
  assert.strictEqual(after.journal.some((event) => event.type === 'decision-made'), false);
});

test('a decision journals every score and replays', () => {
  const terms = [
    { source: 'need', name: 'rest', weight: 2 },
    { source: 'constant', value: 1, weight: -1 },
  ];
  const script = [
    cmd('create-entity', {}),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 4 }),
    cmd('define-option', { name: 'rest', terms }),
    cmd('define-option', { name: 'work', terms: [{ source: 'constant', value: 3, weight: 1 }] }),
    cmd('decide', { id: 'e1' }),
  ];
  const batch = world(9, script);
  const stepped = createKernel({ seed: 9 });
  for (const command of script) stepped.apply([command]);
  assert.strictEqual(batch.stateHash(), stepped.stateHash());
  assert.deepStrictEqual(batch.exportState(), stepped.exportState());

  const event = lastDecision(batch);
  assert.strictEqual(event.type, 'decision-made');
  assert.strictEqual(event.choice, 'rest');
  assert.strictEqual(event.score, 7);
  assert.deepStrictEqual(event.considered.map((row) => [row.option, row.score]), [
    ['rest', 7],
    ['work', 3],
  ]);
  const restTerms = event.considered[0].terms;
  assert.deepStrictEqual(restTerms, [
    { source: 'constant', key: '', toward: '', weight: -1, amount: 1, contribution: -1 },
    { source: 'need', key: 'rest', toward: '', weight: 2, amount: 4, contribution: 8 },
  ]);
  assert.strictEqual(batch.tick, 0);
  assert.deepStrictEqual(batch.exportState().rng, createKernel({ seed: 9 }).exportState().rng);
  assert.strictEqual(batch.exportState().needs.e1.rest.value, 4);

  const swapped = world(9, [
    cmd('create-entity', {}),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 4 }),
    cmd('define-option', { name: 'rest', terms: [terms[1], terms[0]] }),
    cmd('define-option', { name: 'work', terms: [{ source: 'constant', value: 3, weight: 1 }] }),
    cmd('decide', { id: 'e1' }),
  ]);
  assert.strictEqual(swapped.stateHash(), batch.stateHash());

  batch.apply([cmd('change-need', { id: 'e1', name: 'rest', delta: -3 })]);
  const shifted = lastDecision(batch.apply([cmd('decide', { id: 'e1' })]).length
    ? batch
    : batch);
  const again = lastDecision(batch);
  assert.strictEqual(again.choice, 'work');
  assert.strictEqual(again.score, 3);
  assert.deepStrictEqual(again.considered.map((row) => [row.option, row.score]), [
    ['rest', 1],
    ['work', 3],
  ]);
  assert.strictEqual(shifted.tick, 0);

  const tied = world(4, [
    cmd('create-entity', {}),
    cmd('define-option', { name: 'work', terms: [{ source: 'constant', value: 5, weight: 1 }] }),
    cmd('define-option', { name: 'rest', terms: [{ source: 'constant', value: 5, weight: 1 }] }),
    cmd('decide', { id: 'e1' }),
  ]);
  assert.strictEqual(lastDecision(tied).choice, 'rest');
  assert.strictEqual(lastDecision(tied).score, 5);
  sameData(tied.exportState().options.rest.terms, [{ source: 'constant', weight: 1, value: 5 }]);
});

test('relation strength and missing skill level change the chosen option', () => {
  const kernel = world(12, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: -5, max: 5 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: -2 }),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-option', { name: 'hold', terms: [{ source: 'constant', value: 1, weight: 1 }] }),
    cmd('define-option', {
      name: 'aid',
      terms: [{ source: 'relation', name: 'trust', toward: 'e2', weight: 1 }],
    }),
    cmd('define-option', {
      name: 'practice',
      terms: [{ source: 'proficiency', name: 'heat', weight: 2 }],
    }),
  ]);
  kernel.apply([cmd('decide', { id: 'e1' })]);
  let event = lastDecision(kernel);
  assert.strictEqual(event.choice, 'hold');
  assert.deepStrictEqual(event.considered.map((row) => [row.option, row.score]), [
    ['aid', -2],
    ['hold', 1],
    ['practice', 0],
  ]);
  const aid = event.considered[0].terms[0];
  assert.strictEqual(aid.toward, 'e2');
  assert.strictEqual(aid.amount, -2);
  assert.strictEqual(aid.contribution, -2);

  kernel.apply([cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: 5 })]);
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 3);
  kernel.apply([cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 })]);
  kernel.apply([cmd('decide', { id: 'e1' })]);
  event = lastDecision(kernel);
  assert.strictEqual(event.choice, 'practice');
  assert.deepStrictEqual(event.considered.map((row) => [row.option, row.score]), [
    ['aid', 3],
    ['hold', 1],
    ['practice', 4],
  ]);
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 3);
  assert.deepStrictEqual(kernel.exportState().rng, world(12).exportState().rng);
});

test('relation bounds reject overflow and do not clamp', () => {
  const kernel = world(7, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: 0, max: 2 }),
  ]);
  kernel.apply([cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 2 })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: 1 }),
  ]), 'out-of-bounds');
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 2);
  kernel.apply([cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: -2 })]);
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 0);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: -1 }),
  ]), 'out-of-bounds');
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 0);

  const fresh = createKernel({ seed: 7 });
  assertUnchanged(fresh, () => fresh.apply([
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: -1, max: 1 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 0 }),
    cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: 5 }),
  ]), 'out-of-bounds');
  assert.deepStrictEqual(fresh.exportState().relations, {});
  assert.deepStrictEqual(fresh.exportState().relationKinds, {});
});

test('decision and relation commands reject bad references', () => {
  const kernel = world(3, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: -2, max: 2 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 1 }),
    cmd('define-option', { name: 'hold', terms: [{ source: 'constant', value: 1, weight: 1 }] }),
  ]);
  const cases = [
    [cmd('define-relation', { name: 'trust', min: 0, max: 1 }), 'duplicate-relation'],
    [cmd('define-relation', { name: 'fear', min: 3, max: 1 }), 'invalid-payload'],
    [cmd('open-relation', { from: 'e1', to: 'e1', name: 'trust', value: 0 }), 'same-entity'],
    [cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 1 }), 'already-related'],
    [cmd('open-relation', { from: 'e1', to: 'e9', name: 'trust', value: 0 }), 'unknown-entity'],
    [cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 3 }), 'invalid-payload'],
    [cmd('open-relation', { from: 'e2', to: 'e1', name: 'missing', value: 0 }), 'unknown-relation'],
    [cmd('change-relation', { from: 'e2', to: 'e1', name: 'trust', delta: 1 }), 'unknown-relation'],
    [cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: 0 }), 'invalid-payload'],
    [cmd('close-relation', { from: 'e2', to: 'e1', name: 'trust' }), 'unknown-relation'],
    [cmd('define-option', { name: 'hold', terms: [{ source: 'constant', value: 1, weight: 1 }] }), 'duplicate-option'],
    [cmd('define-option', { name: 'empty', terms: [] }), 'invalid-payload'],
    [cmd('define-option', { name: 'bad', terms: [{ source: 'mood', weight: 1 }] }), 'invalid-payload'],
    [cmd('define-option', { name: 'zero', terms: [{ source: 'constant', value: 1, weight: 0 }] }), 'invalid-payload'],
    [cmd('define-option', {
      name: 'twice',
      terms: [
        { source: 'constant', value: 1, weight: 1 },
        { source: 'constant', value: 1, weight: 2 },
      ],
    }), 'invalid-payload'],
    [cmd('decide', { id: 'e9' }), 'unknown-entity'],
    [cmd('decide', { id: 'e1', choice: 'hold' }), 'invalid-payload'],
    [{ type: 'choose', payload: { id: 'e1' } }, 'unknown-command'],
  ];
  for (const [command, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 1);

  const bare = world(3, [cmd('create-entity', {})]);
  assertUnchanged(bare, () => bare.apply([cmd('decide', { id: 'e1' })]), 'no-options');
  bare.apply([cmd('define-option', {
    name: 'rest',
    terms: [{ source: 'need', name: 'rest', weight: 1 }],
  })]);
  assertUnchanged(bare, () => bare.apply([cmd('decide', { id: 'e1' })]), 'unknown-need');
  assert.strictEqual(bare.exportState().journal.some((event) => event.type === 'decision-made'), false);

  const heavy = world(3, [
    cmd('create-entity', {}),
    cmd('define-option', {
      name: 'huge',
      terms: [{ source: 'constant', value: 2, weight: Number.MAX_SAFE_INTEGER }],
    }),
  ]);
  assertUnchanged(heavy, () => heavy.apply([cmd('decide', { id: 'e1' })]), 'amount-overflow');
});

test('an open relation blocks removal of either entity', () => {
  const kernel = world(5, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: 0, max: 3 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 1 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([cmd('remove-entity', { id: 'e1' })]), 'entity-has-accounts');
  assertUnchanged(kernel, () => kernel.apply([cmd('remove-entity', { id: 'e2' })]), 'entity-has-accounts');
  const closed = kernel.apply([
    cmd('close-relation', { from: 'e1', to: 'e2', name: 'trust' }),
  ]);
  assert.strictEqual(closed[0].type, 'relation-closed');
  assert.strictEqual(closed[0].value, 1);
  assert.deepStrictEqual(kernel.exportState().relations, {});
  kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
    cmd('remove-entity', { id: 'e2' }),
  ]);
  assert.deepStrictEqual(kernel.exportState().entities, {});
  assert.strictEqual(kernel.exportState().relationKinds.trust.min, 0);
});

test('a failed decision keeps an earlier bond and does not move time', () => {
  const kernel = world(8, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-relation', { name: 'trust', min: 0, max: 4 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'trust', value: 2 }),
    cmd('define-option', {
      name: 'aid',
      terms: [{ source: 'relation', name: 'trust', toward: 'e3', weight: 1 }],
    }),
  ]);
  const committed = kernel.exportState();
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-relation', { from: 'e1', to: 'e2', name: 'trust', delta: 1 }),
    cmd('decide', { id: 'e1' }),
  ]), 'unknown-entity');
  assert.deepStrictEqual(kernel.exportState(), committed);
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(kernel.exportState().relations.e1.trust.e2, 2);
  assertUnchanged(kernel, () => kernel.apply([cmd('decide', { id: 'e1' })]), 'unknown-entity');
});
