'use strict';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const contract = require('../simulation/contract.js');
const {
  COMMAND_TYPES,
  ID_STRATEGY,
  KernelError,
  SCHEMA_VERSION,
  STATE_FIELDS,
  canonicalJson,
  createKernel,
  nextUint32,
  sha256Hex,
} = require('../simulation/kernel');
const { SEED_PREFIX, createInitialRngState, seedLabel } = require('../simulation/kernel/rng.js');

const ROOT = path.resolve(__dirname, '..');
const FIPS_56 = 'abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq';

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

function script() {
  return [
    { type: 'create-entity', payload: { components: { role: 'marker', n: 1 } } },
    { type: 'create-entity', payload: {} },
    { type: 'set-component', payload: { id: 'e1', name: 'n', value: 2 } },
    { type: 'draw-random', payload: { count: 3 } },
    { type: 'advance', payload: { ticks: 4 } },
    { type: 'remove-component', payload: { id: 'e1', name: 'role' } },
    { type: 'remove-entity', payload: { id: 'e2' } },
    { type: 'create-entity', payload: { components: { after: true, note: null, tags: ['a'] } } },
  ];
}

test('sha256 matches published vectors and the host digest', () => {
  const vectors = [
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    [FIPS_56, '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ];
  assert.strictEqual(FIPS_56.length, 56);
  for (const [text, hex] of vectors) {
    assert.strictEqual(sha256Hex(text), hex);
    assert.strictEqual(crypto.createHash('sha256').update(text, 'utf8').digest('hex'), hex);
  }
  const samples = ['café', '😀', 'a\0b', 'a'.repeat(4096), 'craftera-sim-seed-v1\0n:1'];
  for (const text of samples) {
    assert.strictEqual(
      sha256Hex(text),
      crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
    );
  }
});

test('canonical JSON sorts keys and rejects values JSON would change', () => {
  assert.strictEqual(
    canonicalJson({ b: 1, a: { d: true, c: null } }),
    '{"a":{"c":null,"d":true},"b":1}',
  );
  assert.notStrictEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
  assert.strictEqual(/\s/.test(canonicalJson({ a: 1, b: [2, 3] })), false);

  const bad = [undefined, () => {}, Symbol('x'), 1n, NaN, Infinity, -Infinity, -0, new Date(0), new Map()];
  for (const value of bad) {
    expectCode(() => canonicalJson(value), 'invalid-value');
  }
  expectCode(() => canonicalJson({ a: undefined }), 'invalid-value');
  expectCode(() => canonicalJson({ n: -0 }), 'invalid-value');
  const hole = [1, 2, 3];
  delete hole[1];
  expectCode(() => canonicalJson(hole), 'invalid-value');
  const hidden = {};
  Object.defineProperty(hidden, 'secret', { value: 1, enumerable: false });
  expectCode(() => canonicalJson(hidden), 'invalid-value');
  let deep = { n: 0 };
  for (let i = 0; i < 70; i += 1) deep = { n: deep };
  expectCode(() => canonicalJson(deep), 'invalid-value');
});

test('xoshiro128** reference step does not mutate its input', () => {
  const start = [1, 2, 3, 4];
  const first = nextUint32(start);
  assert.deepStrictEqual(start, [1, 2, 3, 4]);
  assert.strictEqual(first.value, 11520);
  assert.deepStrictEqual(first.state, [7, 0, 1026, 12288]);
  const second = nextUint32(first.state);
  assert.strictEqual(second.value, 0);
  assert.deepStrictEqual(second.state, [12295, 1029, 1029, 25165824]);
  const wide = nextUint32([0, 2147483648, 0, 0]);
  assert.strictEqual(wide.value, 576);
  assert.deepStrictEqual(wide.state, [2147483648, 2147483648, 0, 1024]);
});

test('fresh kernel state is only the canonical schema', () => {
  const kernel = createKernel({ seed: 1 });
  const state = kernel.exportState();
  assert.strictEqual(SCHEMA_VERSION, 8);
  assert.strictEqual(kernel.schemaVersion, 8);
  assert.strictEqual(ID_STRATEGY, contract.ID_STRATEGY);
  assert.strictEqual(kernel.idStrategy, 'deterministic-counter-from-seed');
  assert.deepStrictEqual(Object.keys(state).sort(), [...STATE_FIELDS].sort());
  assert.deepStrictEqual(COMMAND_TYPES, [
    'admit',
    'advance',
    'age',
    'appoint',
    'arm-director',
    'arm-wave',
    'begin-life',
    'break-link',
    'change-health',
    'change-need',
    'change-relation',
    'change-trust',
    'close-health',
    'close-inventory',
    'close-need',
    'close-relation',
    'close-trust',
    'collect',
    'connect',
    'consume',
    'create-entity',
    'create-record',
    'decide',
    'define-alert',
    'define-network',
    'define-option',
    'define-relation',
    'define-resource',
    'define-role',
    'define-skill',
    'define-trust',
    'deny',
    'destroy-record',
    'disburse',
    'dismiss',
    'draw-random',
    'end-life',
    'enlist',
    'escalate',
    'finish-structure',
    'forget-proficiency',
    'found-faction',
    'give-birth',
    'grant-access',
    'grant-proficiency',
    'inflict',
    'lock-post',
    'maintain-structure',
    'need-utility',
    'open-health',
    'open-integrity',
    'open-inventory',
    'open-need',
    'open-post',
    'open-relation',
    'open-structure',
    'open-trust',
    'perform',
    'produce',
    'propose-deal',
    'raise-alert',
    'record-arrival',
    'remove-component',
    'remove-entity',
    'repair',
    'repair-link',
    'reveal-arrival',
    'reveal-deal',
    'revoke-access',
    'run-structure',
    'sabotage',
    'seat',
    'set-component',
    'set-output',
    'settle-deal',
    'start-structure',
    'strike-wave',
    'study-record',
    'succeed',
    'supply',
    'teach',
    'transfer',
    'unlock-post',
    'unseat',
    'withdraw-deal',
    'work-structure',
  ]);
  assert.strictEqual(state.schemaVersion, 8);
  assert.strictEqual(state.seed, 1);
  assert.strictEqual(state.tick, 0);
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(state.nextEntitySeq, 1);
  assert.deepStrictEqual(state.defense, {
    alerts: {},
    director: { armed: false, level: 0, step: 1, ceiling: 0 },
    waves: {},
    nextWaveSeq: 1,
    integrity: {},
    acts: {},
    nextActSeq: 1,
  });
  assert.deepStrictEqual(state.entities, {});
  assert.deepStrictEqual(state.exchange, {
    factions: {},
    trustKinds: {},
    trust: {},
    deals: {},
    nextDealSeq: 1,
    arrivals: {},
  });
  assert.deepStrictEqual(state.resources, {});
  assert.deepStrictEqual(state.inventories, {});
  assert.deepStrictEqual(state.needs, {});
  assert.deepStrictEqual(state.health, {});
  assert.deepStrictEqual(state.skills, {});
  assert.deepStrictEqual(state.proficiency, {});
  assert.deepStrictEqual(state.records, {});
  assert.strictEqual(state.nextRecordSeq, 1);
  assert.deepStrictEqual(state.relationKinds, {});
  assert.deepStrictEqual(state.relations, {});
  assert.deepStrictEqual(state.options, {});
  assert.deepStrictEqual(state.plant, {
    structures: {},
    posts: {},
    networks: {},
    links: {},
    supplies: {},
    needs: {},
    status: {},
  });
  assert.deepStrictEqual(state.lives, {});
  assert.deepStrictEqual(state.roles, {});
  assert.deepStrictEqual(state.journal, []);
  assert.strictEqual(state.rng.algorithm, 'xoshiro128**');
  assert.strictEqual(state.rng.s.length, 4);
  assert.match(kernel.stateHash(), /^[0-9a-f]{64}$/);
  assert.throws(() => {
    kernel.tick = 5;
  }, TypeError);
});

test('seeds distinguish worlds and -0 collapses to 0', () => {
  assert.strictEqual(createKernel().stateHash(), createKernel({ seed: 0 }).stateHash());
  assert.strictEqual(createKernel({}).stateHash(), createKernel({ seed: 0 }).stateHash());
  assert.strictEqual(createKernel({ seed: -0 }).stateHash(), createKernel({ seed: 0 }).stateHash());
  assert.notStrictEqual(createKernel({ seed: 0 }).stateHash(), createKernel({ seed: 1 }).stateHash());
  assert.notStrictEqual(createKernel({ seed: 1 }).stateHash(), createKernel({ seed: '1' }).stateHash());
  expectCode(() => createKernel({ seed: 1.5 }), 'invalid-seed');
  expectCode(() => createKernel({ seed: '' }), 'invalid-seed');
  expectCode(() => createKernel({ seed: 'x'.repeat(1025) }), 'invalid-seed');
  expectCode(() => createKernel({ seed: '\uD800' }), 'invalid-seed');
  expectCode(() => createKernel({ seed: null }), 'invalid-seed');
  expectCode(() => createKernel({ bunker: true }), 'invalid-options');
  expectCode(() => createKernel(null), 'invalid-options');
});

test('rng seed state is the host digest of the domain string', () => {
  const text = SEED_PREFIX + seedLabel(1);
  const hex = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
  assert.strictEqual(sha256Hex(text), hex);
  const expected = [0, 1, 2, 3].map((i) => parseInt(hex.slice(i * 8, i * 8 + 8), 16));
  assert.deepStrictEqual(createInitialRngState(1).s, expected);
  assert.deepStrictEqual(createKernel({ seed: 1 }).exportState().rng.s, expected);
});

test('draw-random records the pure rng stream and continues it', () => {
  const kernel = createKernel({ seed: 42 });
  let s = kernel.exportState().rng.s.slice();
  const firstValues = [];
  for (let i = 0; i < 3; i += 1) {
    const next = nextUint32(s);
    firstValues.push(next.value);
    s = next.state;
  }
  kernel.apply([{ type: 'draw-random', payload: { count: 3 } }]);
  assert.deepStrictEqual(kernel.exportState().journal[0].values, firstValues);
  assert.deepStrictEqual(kernel.exportState().rng.s, s);
  for (const value of firstValues) {
    assert.ok(Number.isInteger(value) && value >= 0 && value <= 0xffffffff);
  }
  const third = nextUint32(s);
  kernel.apply([{ type: 'draw-random', payload: { count: 1 } }]);
  assert.deepStrictEqual(kernel.exportState().journal[1].values, [third.value]);
  assert.deepStrictEqual(kernel.exportState().rng.s, third.state);
  assert.notDeepStrictEqual(
    createKernel({ seed: 1 }).apply([{ type: 'draw-random', payload: { count: 4 } }])[0].values,
    createKernel({ seed: 2 }).apply([{ type: 'draw-random', payload: { count: 4 } }])[0].values,
  );
});

test('same seed and command sequence replay to the same canonical state', () => {
  const batch = createKernel({ seed: 21 });
  const events = batch.apply(script());
  const stepped = createKernel({ seed: 21 });
  for (const command of script()) stepped.apply([command]);
  const replay = createKernel({ seed: 21 });
  replay.apply(script());

  assert.strictEqual(batch.stateHash(), stepped.stateHash());
  assert.strictEqual(batch.stateHash(), replay.stateHash());
  assert.deepStrictEqual(batch.exportState(), stepped.exportState());
  assert.deepStrictEqual(batch.exportState(), replay.exportState());
  assert.strictEqual(canonicalJson(batch.exportState()), canonicalJson(replay.exportState()));

  const state = batch.exportState();
  assert.strictEqual(state.tick, 4);
  assert.strictEqual(state.nextEntitySeq, 4);
  assert.deepStrictEqual(Object.keys(state.entities).sort(), ['e1', 'e3']);
  assert.deepStrictEqual(state.entities.e1.components, { n: 2 });
  assert.deepStrictEqual(state.entities.e3.components, { after: true, note: null, tags: ['a'] });
  assert.strictEqual(state.journal.length, 8);
  assert.deepStrictEqual(events, state.journal);
  assert.deepStrictEqual(state.journal.map((event) => event.type), [
    'entity-created',
    'entity-created',
    'component-set',
    'random-drawn',
    'tick-advanced',
    'component-removed',
    'entity-removed',
    'entity-created',
  ]);
  assert.deepStrictEqual(state.journal[0].components, { n: 1, role: 'marker' });
  assert.strictEqual(state.journal[4].tick, 0);
  assert.strictEqual(state.journal[4].ticks, 4);
  assert.strictEqual(state.journal[4].nextTick, 4);
  assert.strictEqual(state.journal[5].tick, 4);
  assert.strictEqual(state.journal[6].entityId, 'e2');
  assert.deepStrictEqual(state.journal[6].components, {});
  for (let i = 0; i < state.journal.length; i += 1) {
    assert.strictEqual(state.journal[i].seq, i + 1);
    if (i > 0) assert.ok(state.journal[i].tick >= state.journal[i - 1].tick);
  }
  const json = canonicalJson(state);
  assert.strictEqual(batch.stateHash(), crypto.createHash('sha256').update(json, 'utf8').digest('hex'));
  assert.strictEqual(json.includes(' '), false);
});

test('command order changes which entity receives which data', () => {
  const left = createKernel({ seed: 9 });
  const right = createKernel({ seed: 9 });
  left.apply([
    { type: 'create-entity', payload: { components: { mark: 1 } } },
    { type: 'create-entity', payload: { components: { mark: 2 } } },
  ]);
  right.apply([
    { type: 'create-entity', payload: { components: { mark: 2 } } },
    { type: 'create-entity', payload: { components: { mark: 1 } } },
  ]);
  assert.strictEqual(left.exportState().entities.e1.components.mark, 1);
  assert.strictEqual(right.exportState().entities.e1.components.mark, 2);
  assert.notStrictEqual(left.stateHash(), right.stateHash());
});

test('component key order does not change the hash', () => {
  const left = createKernel({ seed: 5 });
  const right = createKernel({ seed: 5 });
  left.apply([{ type: 'create-entity', payload: { components: { b: 1, a: 2 } } }]);
  right.apply([{ type: 'create-entity', payload: { components: { a: 2, b: 1 } } }]);
  assert.strictEqual(left.stateHash(), right.stateHash());
  assert.deepStrictEqual(left.exportState(), right.exportState());
});

test('different seeds keep allocated ids and change the rng', () => {
  function run(seed) {
    const kernel = createKernel({ seed });
    kernel.apply([
      { type: 'create-entity', payload: { components: { n: 1 } } },
      { type: 'create-entity', payload: {} },
    ]);
    return kernel;
  }
  const left = run(1);
  const right = run(2);
  assert.deepStrictEqual(Object.keys(left.exportState().entities).sort(), ['e1', 'e2']);
  assert.deepStrictEqual(Object.keys(right.exportState().entities).sort(), ['e1', 'e2']);
  assert.deepStrictEqual(left.exportState().entities, right.exportState().entities);
  assert.notDeepStrictEqual(left.exportState().rng, right.exportState().rng);
  assert.notStrictEqual(left.stateHash(), right.stateHash());
});

test('removed entity ids are not reused', () => {
  const kernel = createKernel({ seed: 3 });
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'remove-entity', payload: { id: 'e1' } },
    { type: 'create-entity', payload: {} },
  ]);
  const state = kernel.exportState();
  assert.deepStrictEqual(Object.keys(state.entities).sort(), ['e2', 'e3']);
  assert.strictEqual(state.nextEntitySeq, 4);
  assert.strictEqual(state.entities.e3.id, 'e3');
});

test('journal appends and returned events are copies', () => {
  const kernel = createKernel({ seed: 4 });
  const created = kernel.apply([{ type: 'create-entity', payload: { components: { n: 1 } } }]);
  const first = kernel.exportState().journal[0];
  kernel.apply([{ type: 'advance', payload: { ticks: 1 } }]);
  const journal = kernel.exportState().journal;
  assert.strictEqual(journal.length, 2);
  assert.deepStrictEqual(journal[0], first);
  assert.strictEqual(journal[0].seq, 1);
  assert.strictEqual(journal[1].seq, 2);
  assert.strictEqual(journal[1].type, 'tick-advanced');
  journal.push({ seq: 9, tick: 0, type: 'forged' });
  first.type = 'forged';
  created[0].components.n = 9;
  const again = kernel.exportState().journal;
  assert.strictEqual(again.length, 2);
  assert.strictEqual(again[0].type, 'entity-created');
  assert.strictEqual(again[0].components.n, 1);
});

test('caller mutations do not change committed components', () => {
  const kernel = createKernel({ seed: 6 });
  const payload = { components: { crew: { n: 1 } } };
  kernel.apply([{ type: 'create-entity', payload }]);
  payload.components.crew.n = 9;
  assert.strictEqual(kernel.exportState().entities.e1.components.crew.n, 1);
  const returned = kernel.apply([{
    type: 'set-component',
    payload: { id: 'e1', name: 'crew', value: { n: 2 } },
  }]);
  returned[0].value.n = 8;
  assert.strictEqual(kernel.exportState().entities.e1.components.crew.n, 2);
});

test('a batch sees earlier commands and rolls back when a later one fails', () => {
  const committed = createKernel({ seed: 11 });
  committed.apply([
    { type: 'create-entity', payload: {} },
    { type: 'set-component', payload: { id: 'e1', name: 'flag', value: true } },
  ]);
  assert.strictEqual(committed.exportState().entities.e1.components.flag, true);

  const rolled = createKernel({ seed: 11 });
  assertUnchanged(rolled, () => rolled.apply([
    { type: 'create-entity', payload: {} },
    { type: 'set-component', payload: { id: 'e2', name: 'flag', value: true } },
  ]), 'unknown-entity');
  assert.deepStrictEqual(rolled.exportState().entities, {});
  assert.deepStrictEqual(rolled.exportState().journal, []);
});

test('invalid commands are rejected without changing state', () => {
  const kernel = createKernel({ seed: 12 });
  const cases = [
    [[{ type: 'nope', payload: {} }], 'unknown-command'],
    [[{ type: 'advance ', payload: { ticks: 1 } }], 'unknown-command'],
    [[{ type: '', payload: {} }], 'invalid-command'],
    [[{ type: 'advance' }], 'invalid-payload'],
    [[{ type: 'advance', payload: {} }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: 0 } }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: -3 } }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: 1.5 } }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: '1' } }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: 1, extra: true } }], 'invalid-payload'],
    [[{ type: 'draw-random', payload: { count: 0 } }], 'invalid-payload'],
    [[{ type: 'draw-random', payload: { count: 33 } }], 'invalid-payload'],
    [[{ type: 'remove-entity', payload: { id: 'missing' } }], 'unknown-entity'],
    [[{ type: 'remove-entity', payload: { id: '' } }], 'invalid-payload'],
    [[{ type: 'set-component', payload: { id: 'e1', name: 'n', value: 1 } }], 'unknown-entity'],
    [[{ type: 'create-entity', payload: { gold: 1 } }], 'invalid-payload'],
    [[{ type: 'create-entity', payload: { components: { 'bad name': 1 } } }], 'invalid-payload'],
    [[{ type: 'create-entity', payload: { components: [] } }], 'invalid-payload'],
    [[{ type: 'advance', payload: { ticks: 1 }, meta: 1 }], 'invalid-command'],
    [contract.createCommandEnvelope(0, []), 'invalid-command'],
  ];
  for (const [commands, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply(commands), code);
  }
  const sparse = [];
  sparse[1] = { type: 'advance', payload: { ticks: 1 } };
  assertUnchanged(kernel, () => kernel.apply(sparse), 'invalid-command');
  assert.strictEqual(kernel.exportState().journal.length, 0);
});

test('a failed apply keeps an earlier successful command', () => {
  const kernel = createKernel({ seed: 13 });
  kernel.apply([{ type: 'create-entity', payload: { components: { n: 1 } } }]);
  assertUnchanged(kernel, () => kernel.apply([
    { type: 'set-component', payload: { id: 'e1', name: 'n', value: NaN } },
  ]), 'invalid-value');
  assertUnchanged(kernel, () => kernel.apply([
    { type: 'set-component', payload: { id: 'e1', name: 'n', value: -0 } },
  ]), 'invalid-value');
  assertUnchanged(kernel, () => kernel.apply([
    { type: 'remove-component', payload: { id: 'e1', name: 'missing' } },
  ]), 'unknown-component');
  assert.deepStrictEqual(kernel.exportState().entities.e1.components, { n: 1 });
  assert.strictEqual(kernel.exportState().journal.length, 1);
  try {
    kernel.apply([{ type: 'nope', payload: {} }]);
    assert.fail('expected rejection');
  } catch (err) {
    const error = contract.createErrorEnvelope(kernel.tick, err.code, err.message);
    assert.strictEqual(error.type, 'error');
    assert.strictEqual(error.code, 'unknown-command');
    assert.strictEqual(Object.hasOwn(error, 'state'), false);
  }
  assert.strictEqual(kernel.tick, 0);
});

test('advance moves the logical tick only forward', () => {
  const kernel = createKernel({ seed: 14 });
  const events = kernel.apply([{ type: 'advance', payload: { ticks: 1 } }]);
  assert.strictEqual(kernel.tick, 1);
  assert.strictEqual(events[0].tick, 0);
  assert.strictEqual(events[0].nextTick, 1);
  kernel.apply([{ type: 'advance', payload: { ticks: 5 } }]);
  assert.strictEqual(kernel.tick, 6);
  const atLimit = createKernel({ seed: 14 });
  atLimit.apply([{ type: 'advance', payload: { ticks: Number.MAX_SAFE_INTEGER } }]);
  assert.strictEqual(atLimit.tick, Number.MAX_SAFE_INTEGER);
  assertUnchanged(atLimit, () => atLimit.apply([
    { type: 'advance', payload: { ticks: 1 } },
  ]), 'invalid-tick');
});

test('envelopes must match the current tick and can publish a snapshot', () => {
  const kernel = createKernel({ seed: 8 });
  const events = kernel.applyEnvelope(contract.createCommandEnvelope(0, [
    { type: 'advance', payload: { ticks: 2 } },
  ]));
  assert.strictEqual(events[0].type, 'tick-advanced');
  assert.strictEqual(kernel.tick, 2);
  assertUnchanged(kernel, () => kernel.applyEnvelope(contract.createCommandEnvelope(0, [])), 'tick-mismatch');
  kernel.applyEnvelope(contract.createCommandEnvelope(2, []));
  assert.strictEqual(kernel.tick, 2);

  const mismatched = contract.createCommandEnvelope(2, []);
  mismatched.contract = 2;
  assertUnchanged(kernel, () => kernel.applyEnvelope(mismatched), 'invalid-envelope');
  const extra = contract.createCommandEnvelope(2, []);
  extra.note = true;
  assertUnchanged(kernel, () => kernel.applyEnvelope(extra), 'invalid-envelope');
  assertUnchanged(
    kernel,
    () => kernel.applyEnvelope(contract.createQueryEnvelope(2, 'snapshot')),
    'invalid-envelope',
  );

  const snap = kernel.snapshot();
  const envelope = contract.createSnapshotEnvelope(snap);
  assert.strictEqual(envelope.contract, 1);
  assert.strictEqual(envelope.type, 'snapshot');
  assert.strictEqual(envelope.tick, 2);
  assert.strictEqual(envelope.stateHash, kernel.stateHash());
  assert.deepStrictEqual(envelope.state, kernel.exportState());
  assert.deepStrictEqual(envelope.events, kernel.exportState().journal);
});

test('snapshots do not share mutable state with the kernel', () => {
  const kernel = createKernel({ seed: 15 });
  kernel.apply([{ type: 'create-entity', payload: { components: { n: 1 } } }]);
  const hash = kernel.stateHash();
  const snap = kernel.snapshot();
  assert.strictEqual(snap.stateHash, hash);
  assert.strictEqual(kernel.snapshot().stateHash, hash);
  snap.state.tick = 99;
  snap.state.entities.e1.components.n = 5;
  snap.events.push({ type: 'forged' });
  snap.events[0].type = 'forged';
  assert.strictEqual(kernel.stateHash(), hash);
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(kernel.exportState().entities.e1.components.n, 1);
  assert.strictEqual(kernel.exportState().journal[0].type, 'entity-created');
  assert.notStrictEqual(snap.state.journal[0], snap.events[0]);
});

test('separate kernels do not share state', () => {
  const left = createKernel({ seed: 1 });
  const right = createKernel({ seed: 1 });
  left.apply([{ type: 'advance', payload: { ticks: 2 } }]);
  assert.strictEqual(left.tick, 2);
  assert.strictEqual(right.tick, 0);
  assert.notStrictEqual(left.stateHash(), right.stateHash());
  const empty = right.apply([]);
  assert.deepStrictEqual(empty, []);
  assert.strictEqual(right.tick, 0);
});

test('kernel modules stay free of host builtins and scenario rules', () => {
  const dir = path.join(ROOT, 'simulation', 'kernel');
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.js')).sort();
  assert.deepStrictEqual(files, [
    'accounts.js',
    'canonical.js',
    'clock.js',
    'commands.js',
    'decisions.js',
    'defense.js',
    'entities.js',
    'errors.js',
    'exchange.js',
    'health.js',
    'ids.js',
    'index.js',
    'journal.js',
    'knowledge.js',
    'lifecycle.js',
    'names.js',
    'needs.js',
    'persistence.js',
    'plant.js',
    'protocol.js',
    'relations.js',
    'resources.js',
    'rng.js',
    'sha256.js',
    'state.js',
  ]);
  const banned = [
    'Math.random',
    'Date.now',
    'new Date',
    'setTimeout',
    'setInterval',
    'setImmediate',
    'queueMicrotask',
    'structuredClone',
    'child_process',
    'node:crypto',
    'node:fs',
    'process.',
    'Buffer',
    'fetch(',
    'the-last-100',
    'Godot',
    'godot',
    'GDScript',
    'bunker',
    'salary',
    'refugee',
    'clan',
  ];
  const standalone = ['errors.js', 'protocol.js', 'sha256.js', 'state.js'];
  for (const name of files) {
    const source = fs.readFileSync(path.join(dir, name), 'utf8');
    const requires = source.match(/require\((['"])(.*?)\1\)/g) || [];
    assert.ok(requires.length > 0 || standalone.includes(name), name);
    for (const req of requires) {
      assert.match(req, /require\((['"])\.\//, `${name} ${req}`);
    }
    for (const word of banned) {
      assert.strictEqual(source.includes(word), false, `${name} contains ${word}`);
    }
  }
});
