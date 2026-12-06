'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  KernelError,
  SAVE_FORMAT,
  SCHEMA_VERSION,
  canonicalJson,
  createKernel,
  createReplayLog,
  loadKernel,
  loadSnapshot,
  replay,
  replayLog,
  sha256Hex,
} = require('../simulation/kernel');
const { createSaveDocument } = require('../simulation/kernel/persistence');
const { createSnapshotEnvelope } = require('../simulation/contract');

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof KernelError, `expected KernelError, got ${err && err.name}`);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function cmd(type, payload) {
  return { type, payload };
}

const FIRST = [
  cmd('create-entity', {}),
  cmd('draw-random', { count: 2 }),
];
const SECOND = [
  cmd('advance', { ticks: 3 }),
  cmd('draw-random', { count: 1 }),
];

test('a save document is versioned canonical JSON and does not alias the kernel', () => {
  assert.strictEqual(SAVE_FORMAT, 1);
  assert.strictEqual(SCHEMA_VERSION, 8);
  const kernel = createKernel({ seed: 'alpha' });
  kernel.apply(FIRST);
  const saved = kernel.save();
  assert.deepStrictEqual(Object.keys(saved).sort(), ['format', 'schemaVersion', 'state', 'stateHash']);
  assert.strictEqual(saved.format, 1);
  assert.strictEqual(saved.schemaVersion, 8);
  assert.strictEqual(saved.state.schemaVersion, 8);
  assert.strictEqual(saved.stateHash, kernel.stateHash());
  assert.strictEqual(saved.state.tick, 0);
  assert.strictEqual(saved.state.journal.length, 2);
  assert.strictEqual(saved.state.seed, 'alpha');
  const text = kernel.saveJson();
  assert.strictEqual(text.includes(' '), false);
  assert.strictEqual(text, kernel.saveJson());
  saved.state.tick = 40;
  saved.state.journal.push({ type: 'forged' });
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(kernel.exportState().journal.length, 2);
  assert.strictEqual(kernel.stateHash(), loadKernel(kernel.save()).stateHash());
});

test('load continues the rng and matches a full replay', () => {
  const live = createKernel({ seed: 9 });
  live.apply(FIRST);
  const midway = live.stateHash();
  const loaded = loadKernel(live.saveJson());
  assert.strictEqual(loaded.stateHash(), midway);
  assert.strictEqual(loaded.tick, live.tick);
  assert.deepStrictEqual(loaded.exportState().rng, live.exportState().rng);
  assert.deepStrictEqual(loaded.exportState().journal, live.exportState().journal);
  loaded.apply(SECOND);
  live.apply(SECOND);
  const fromStart = replay(9, [FIRST, SECOND]);
  assert.strictEqual(loaded.stateHash(), live.stateHash());
  assert.strictEqual(fromStart.stateHash(), live.stateHash());
  assert.deepStrictEqual(loaded.exportState(), fromStart.exportState());
  assert.strictEqual(loaded.tick, 3);
  assert.strictEqual(loaded.exportState().journal.length, live.exportState().journal.length);

  const pretty = JSON.stringify(createKernel({ seed: 9 }).save(), null, 2);
  assert.strictEqual(loadKernel(pretty).stateHash(), createKernel({ seed: 9 }).stateHash());
});

test('snapshot reimport preserves the supplied hash and rejects inconsistent snapshots', () => {
  const live = createKernel({ seed: 9 });
  live.apply(FIRST);
  const save = live.saveJson();
  const snapshot = createSnapshotEnvelope(live.snapshot());
  const modifiedState = structuredClone(snapshot);
  modifiedState.state.tick = 4;
  expectCode(() => loadSnapshot(modifiedState), 'hash-mismatch');
  expectCode(() => loadSnapshot({ ...snapshot, tick: 4 }), 'invalid-snapshot');
  expectCode(() => loadSnapshot({ ...snapshot, events: [] }), 'invalid-snapshot');
  expectCode(() => loadSnapshot({ ...snapshot, contract: 2 }), 'invalid-snapshot');
  expectCode(() => loadSnapshot({ ...snapshot, type: 'query' }), 'invalid-snapshot');
  expectCode(() => loadSnapshot({ ...snapshot, stateHash: 'invalid' }), 'invalid-snapshot');
  assert.strictEqual(live.saveJson(), save);

  const restored = loadSnapshot(JSON.stringify(snapshot));
  assert.strictEqual(restored.saveJson(), save);
  snapshot.state.tick = 9;
  assert.strictEqual(restored.saveJson(), save);
  restored.apply(SECOND);
  assert.strictEqual(restored.stateHash(), replay(9, [FIRST, SECOND]).stateHash());
});

test('save and snapshot restore reject an all-zero RNG state even with a matching hash', () => {
  const live = createKernel({ seed: 9 });
  live.apply(FIRST);
  const save = live.save();
  const snapshot = createSnapshotEnvelope(live.snapshot());
  save.state.rng.s = [0, 0, 0, 0];
  save.stateHash = sha256Hex(canonicalJson(save.state));
  snapshot.state = save.state;
  snapshot.stateHash = save.stateHash;

  expectCode(() => loadKernel(save), 'invalid-save');
  expectCode(() => loadSnapshot(snapshot), 'invalid-save');
  expectCode(() => createSaveDocument(save.state), 'invalid-save');
  assert.notStrictEqual(live.stateHash(), save.stateHash);

  save.state.rng.s[3] = 1;
  const partiallyZero = createSaveDocument(save.state);
  assert.deepStrictEqual(loadKernel(partiallyZero).exportState().rng.s, [0, 0, 0, 1]);
});

test('save and snapshot restore reject seeds that cannot be replayed', () => {
  const kernel = createKernel({ seed: 9 });
  kernel.apply(FIRST);
  const snapshot = createSnapshotEnvelope(kernel.snapshot());
  for (const seed of ['', 1.5, 'x'.repeat(1025)]) {
    const save = kernel.save();
    save.state.seed = seed;
    save.stateHash = sha256Hex(canonicalJson(save.state));
    expectCode(() => createReplayLog(seed, []), 'invalid-seed');
    expectCode(() => createSaveDocument(save.state), 'invalid-save');
    expectCode(() => loadKernel(save), 'invalid-save');
    expectCode(() => loadSnapshot({ ...snapshot, state: save.state, stateHash: save.stateHash }), 'invalid-save');
  }
  for (const seed of [Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1, String.fromCharCode(0xd800)]) {
    const save = kernel.save();
    save.state.seed = seed;
    expectCode(() => loadKernel(save), 'invalid-save');
  }
});

test('save and snapshot restore preserve seed boundary cases and match replay', () => {
  for (const seed of [Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 0, -0, '0', 'x'.repeat(1024)]) {
    const kernel = createKernel({ seed });
    kernel.apply(FIRST);
    const save = kernel.saveJson();
    const loaded = loadKernel(save);
    const restored = loadSnapshot(createSnapshotEnvelope(kernel.snapshot()));
    assert.strictEqual(loaded.saveJson(), save);
    assert.strictEqual(restored.saveJson(), save);
    loaded.apply(SECOND);
    restored.apply(SECOND);
    const expected = replayLog(createReplayLog(seed, [FIRST, SECOND])).stateHash();
    assert.strictEqual(loaded.stateHash(), expected);
    assert.strictEqual(restored.stateHash(), expected);
  }
});

test('a replay log repeats the command batches and nothing else', () => {
  const log = createReplayLog(4, [FIRST, SECOND]);
  const text = JSON.stringify(log);
  const fromLog = replayLog(text);
  const direct = replay(4, [FIRST, SECOND]);
  assert.strictEqual(fromLog.stateHash(), direct.stateHash());
  const swapped = replay(4, [SECOND, FIRST]);
  assert.notStrictEqual(swapped.stateHash(), direct.stateHash());
  const empty = replay(4, []);
  assert.strictEqual(empty.stateHash(), createKernel({ seed: 4 }).stateHash());
  const batches = [[cmd('draw-random', { count: 2 })]];
  const detached = createReplayLog(4, batches);
  batches[0][0].payload.count = 9;
  assert.strictEqual(replayLog(detached).exportState().journal[0].values.length, 2);
});

test('replay log creation uses the same seed rules as direct replay', () => {
  for (const seed of [undefined, -0, 0, 'alpha']) {
    const log = createReplayLog(seed, [FIRST, SECOND]);
    assert.strictEqual(log.seed, createKernel({ seed }).exportState().seed);
    assert.strictEqual(replayLog(JSON.stringify(log)).stateHash(), replay(seed, [FIRST, SECOND]).stateHash());
  }
  for (const seed of [true, null, '', 'x'.repeat(1025), 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    expectCode(() => createReplayLog(seed, []), 'invalid-seed');
  }
});

test('save and load reject an allocation counter that would reuse a removed entity ID', () => {
  const kernel = createKernel({ seed: 1 });
  kernel.apply([cmd('create-entity', {}), cmd('remove-entity', { id: 'e1' })]);
  const saved = kernel.save();
  const [created] = loadKernel(saved).apply([cmd('create-entity', {})]);
  assert.strictEqual(created.entityId, 'e2');

  saved.state.nextEntitySeq = 1;
  expectCode(() => loadKernel(saved), 'hash-mismatch');
  saved.stateHash = sha256Hex(canonicalJson(saved.state));
  expectCode(() => loadKernel(JSON.stringify(saved)), 'invalid-save');
  expectCode(() => createSaveDocument(saved.state), 'invalid-save');
});

test('save and load reject an allocation counter that would reuse a destroyed record ID', () => {
  const kernel = createKernel({ seed: 1 });
  const createRecord = cmd('create-record', { id: 'e1', skill: 'heat' });
  kernel.apply([
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    createRecord,
    cmd('destroy-record', { record: 'r1' }),
  ]);
  const saved = kernel.save();
  const [created] = loadKernel(saved).apply([createRecord]);
  assert.strictEqual(created.recordId, 'r2');

  saved.state.nextRecordSeq = 1;
  saved.stateHash = sha256Hex(canonicalJson(saved.state));
  expectCode(() => loadKernel(saved), 'invalid-save');
  expectCode(() => createSaveDocument(saved.state), 'invalid-save');
});

test('save and replay reject other formats and schemas', () => {
  const kernel = createKernel({ seed: 1 });
  kernel.apply(FIRST);
  const saved = kernel.save();

  const older = kernel.save();
  older.schemaVersion = 4;
  expectCode(() => loadKernel(older), 'unsupported-schema');

  const newer = kernel.save();
  newer.schemaVersion = 9;
  expectCode(() => loadKernel(newer), 'unsupported-schema');

  const oldFormat = kernel.save();
  oldFormat.format = 0;
  expectCode(() => loadKernel(oldFormat), 'unsupported-format');

  const newFormat = kernel.save();
  newFormat.format = 2;
  expectCode(() => loadKernel(newFormat), 'unsupported-format');

  const tampered = kernel.save();
  tampered.state.tick = 5;
  expectCode(() => loadKernel(tampered), 'hash-mismatch');

  const nested = kernel.save();
  nested.state.schemaVersion = 4;
  expectCode(() => loadKernel(nested), 'unsupported-schema');

  const dropped = kernel.save();
  delete dropped.state.lives;
  expectCode(() => loadKernel(dropped), 'invalid-save');

  const extra = kernel.save();
  extra.note = true;
  expectCode(() => loadKernel(extra), 'invalid-save');

  expectCode(() => loadKernel('{'), 'invalid-save');
  expectCode(() => loadKernel(null), 'invalid-save');
  expectCode(() => loadKernel('null'), 'invalid-save');

  const replayDoc = createReplayLog(1, [FIRST]);
  replayDoc.schemaVersion = 1;
  expectCode(() => replayLog(replayDoc), 'unsupported-schema');
  replayDoc.schemaVersion = 5;
  replayDoc.format = 2;
  expectCode(() => replayLog(replayDoc), 'unsupported-format');
  expectCode(() => replay(1, [FIRST, { type: 'advance', payload: { ticks: 1 } }]), 'invalid-replay');
  expectCode(() => replayLog('{'), 'invalid-replay');
  assert.strictEqual(saved.stateHash, kernel.stateHash());
});
