'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  KernelError,
  SAVE_FORMAT,
  SCHEMA_VERSION,
  createKernel,
  createReplayLog,
  loadKernel,
  replay,
  replayLog,
} = require('../simulation/kernel');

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
  assert.strictEqual(SCHEMA_VERSION, 6);
  const kernel = createKernel({ seed: 'alpha' });
  kernel.apply(FIRST);
  const saved = kernel.save();
  assert.deepStrictEqual(Object.keys(saved).sort(), ['format', 'schemaVersion', 'state', 'stateHash']);
  assert.strictEqual(saved.format, 1);
  assert.strictEqual(saved.schemaVersion, 6);
  assert.strictEqual(saved.state.schemaVersion, 6);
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

test('save and replay reject other formats and schemas', () => {
  const kernel = createKernel({ seed: 1 });
  kernel.apply(FIRST);
  const saved = kernel.save();

  const older = kernel.save();
  older.schemaVersion = 4;
  expectCode(() => loadKernel(older), 'unsupported-schema');

  const newer = kernel.save();
  newer.schemaVersion = 7;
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
