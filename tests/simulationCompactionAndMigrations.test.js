'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  BUILTIN_MIGRATIONS,
  JOURNAL_CHECKPOINT_TYPE,
  KernelError,
  MIN_MIGRATABLE_SCHEMA,
  SAVE_FORMAT,
  SCHEMA_VERSION,
  canonicalJson,
  createKernel,
  createMigrationRegistry,
  loadKernel,
  migrateSaveDocument,
  replayFromCheckpoint,
  sha256Hex,
} = require('../simulation/kernel');
const { deepFreeze } = require('../simulation/kernel/canonical');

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

function makeFixtureSave(state) {
  const encoded = canonicalJson(state);
  return {
    format: SAVE_FORMAT,
    schemaVersion: state.schemaVersion,
    stateHash: sha256Hex(encoded),
    state: JSON.parse(encoded),
  };
}

function buildLegacyState(version, seed = 77) {
  // Build a real Schema-8 world with rich data, then strip fields introduced after `version`.
  const kernel = createKernel({ seed });
  kernel.apply([
    cmd('create-entity', { components: { tag: 'founder', score: 10 } }),
    cmd('create-entity', { components: { tag: 'member', score: 20 } }),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 15 }),
    cmd('define-skill', { name: 'craft' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'craft', level: 2 }),
    cmd('create-record', { id: 'e1', skill: 'craft' }),
    cmd('define-relation', { name: 'ally', min: -10, max: 10 }),
    cmd('open-relation', { from: 'e1', to: 'e2', name: 'ally', value: 4 }),
    cmd('begin-life', { id: 'e1', age: 25, lifespan: 80 }),
    cmd('advance', { ticks: 5 }),
    cmd('draw-random', { count: 2 }),
  ]);
  const full = kernel.exportState();

  const schemaFields = {
    1: ['entities', 'journal', 'nextEntitySeq', 'rng', 'schemaVersion', 'seed', 'tick'],
    2: ['entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq', 'resources', 'rng', 'schemaVersion', 'seed', 'tick'],
    3: ['entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq', 'nextRecordSeq', 'proficiency', 'records', 'resources', 'rng', 'schemaVersion', 'seed', 'skills', 'tick'],
    4: ['entities', 'health', 'inventories', 'journal', 'needs', 'nextEntitySeq', 'nextRecordSeq', 'options', 'proficiency', 'records', 'relationKinds', 'relations', 'resources', 'rng', 'schemaVersion', 'seed', 'skills', 'tick'],
    5: ['entities', 'health', 'inventories', 'journal', 'lives', 'needs', 'nextEntitySeq', 'nextRecordSeq', 'options', 'proficiency', 'records', 'relationKinds', 'relations', 'resources', 'rng', 'roles', 'schemaVersion', 'seed', 'skills', 'tick'],
    6: ['entities', 'health', 'inventories', 'journal', 'lives', 'needs', 'nextEntitySeq', 'nextRecordSeq', 'options', 'plant', 'proficiency', 'records', 'relationKinds', 'relations', 'resources', 'rng', 'roles', 'schemaVersion', 'seed', 'skills', 'tick'],
    7: ['entities', 'exchange', 'health', 'inventories', 'journal', 'lives', 'needs', 'nextEntitySeq', 'nextRecordSeq', 'options', 'plant', 'proficiency', 'records', 'relationKinds', 'relations', 'resources', 'rng', 'roles', 'schemaVersion', 'seed', 'skills', 'tick'],
  };

  const allowed = schemaFields[version];
  const stripped = {};
  for (let i = 0; i < allowed.length; i += 1) {
    const key = allowed[i];
    stripped[key] = full[key];
  }
  stripped.schemaVersion = version;
  return stripped;
}

test('deepFreeze skips already-frozen trees and freezes nested arrays cleanly', () => {
  const frozenLeaf = Object.freeze({ a: 1 });
  const container = { list: [frozenLeaf, { b: 2 }] };
  const result = deepFreeze(container);
  assert.strictEqual(result, container);
  assert.strictEqual(Object.isFrozen(result), true);
  assert.strictEqual(Object.isFrozen(result.list), true);
  assert.strictEqual(Object.isFrozen(result.list[1]), true);
  assert.strictEqual(deepFreeze(result), result);
});

test('compactJournal bounds journal size, keeps seq strictly monotonic, and preserves worldHash', () => {
  const kernel = createKernel({ seed: 101 });
  kernel.apply([
    cmd('create-entity', { components: { name: 'alpha' } }),
    cmd('define-resource', { name: 'coin', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
  ]);
  for (let d = 0; d < 20; d += 1) {
    kernel.apply([
      cmd('produce', { id: 'e1', resource: 'coin', amount: 3 }),
      cmd('advance', { ticks: 1 }),
    ]);
  }
  // 3 + 40 = 43 events (seq 1..43)
  assert.strictEqual(kernel.exportState().journal.length, 43);
  const hashBefore = kernel.stateHash();
  const worldBefore = kernel.worldHash();

  // No-op when retainLast >= regular event count
  const noop = kernel.compactJournal({ retainLast: 50 });
  assert.strictEqual(noop.compacted, false);
  assert.strictEqual(noop.droppedCount, 0);
  assert.strictEqual(kernel.stateHash(), hashBefore);
  assert.strictEqual(kernel.exportState().journal.length, 43);

  // Compact down to retainLast: 5 -> 1 checkpoint + 5 regular events
  const first = kernel.compactJournal({ retainLast: 5 });
  assert.strictEqual(first.compacted, true);
  assert.strictEqual(first.droppedCount, 38);
  assert.strictEqual(first.compactedCount, 38);
  assert.strictEqual(first.compactedThroughSeq, 38);
  assert.strictEqual(first.retainedCount, 5);
  assert.strictEqual(first.journalLength, 6);
  assert.strictEqual(first.previousStateHash, hashBefore);
  assert.strictEqual(first.stateHash, kernel.stateHash());
  assert.strictEqual(kernel.worldHash(), worldBefore);

  const state1 = kernel.exportState();
  assert.strictEqual(state1.journal[0].type, JOURNAL_CHECKPOINT_TYPE);
  assert.strictEqual(state1.journal[0].seq, 38);
  assert.strictEqual(state1.journal[0].compactedCount, 38);
  assert.strictEqual(state1.journal[0].previousCheckpointSeq, null);
  assert.strictEqual(state1.journal[0].previousStateHash, hashBefore);
  assert.deepStrictEqual(state1.journal.map((e) => e.seq), [38, 39, 40, 41, 42, 43]);

  // Appending after compaction continues strictly monotonically from seq 44
  const emitted = kernel.apply([
    cmd('produce', { id: 'e1', resource: 'coin', amount: 7 }),
    cmd('advance', { ticks: 1 }),
  ]);
  assert.deepStrictEqual(emitted.map((e) => e.seq), [44, 45]);
  assert.strictEqual(kernel.exportState().journal.length, 8);

  // Second compaction accumulates compactedCount and chains previousCheckpointSeq
  const hashBeforeSecond = kernel.stateHash();
  const second = kernel.compactJournal({ retainLast: 2 });
  assert.strictEqual(second.compacted, true);
  assert.strictEqual(second.droppedCount, 5);
  assert.strictEqual(second.compactedCount, 43);
  assert.strictEqual(second.compactedThroughSeq, 43);
  assert.strictEqual(second.retainedCount, 2);
  assert.strictEqual(second.journalLength, 3);
  assert.strictEqual(second.checkpoint.previousCheckpointSeq, 38);
  assert.strictEqual(second.checkpoint.previousStateHash, hashBeforeSecond);
  assert.deepStrictEqual(kernel.exportState().journal.map((e) => e.seq), [43, 44, 45]);

  // retainLast: 0 retains only the checkpoint, and subsequent seq still starts at 46
  const zero = kernel.compactJournal({ retainLast: 0 });
  assert.strictEqual(zero.compacted, true);
  assert.strictEqual(zero.journalLength, 1);
  assert.strictEqual(zero.compactedCount, 45);
  assert.strictEqual(zero.compactedThroughSeq, 45);
  const idempotentZero = kernel.compactJournal({ retainLast: 0 });
  assert.strictEqual(idempotentZero.compacted, false);
  const afterZero = kernel.apply([cmd('advance', { ticks: 1 })]);
  assert.strictEqual(afterZero[0].seq, 46);

  // Mutating returned checkpoint does not leak into kernel state
  zero.checkpoint.compactedCount = 999999;
  assert.strictEqual(kernel.exportState().journal[0].compactedCount, 45);
});

test('compacted journal is deterministic, save/load safe, and supports replayFromCheckpoint', () => {
  function runUntilCheckpoint() {
    const k = createKernel({ seed: 'compact-det' });
    k.apply([
      cmd('create-entity', { components: { role: 'lead' } }),
      cmd('define-resource', { name: 'iron', unit: 'mass' }),
      cmd('open-inventory', { id: 'e1' }),
    ]);
    for (let i = 0; i < 15; i += 1) {
      k.apply([
        cmd('draw-random', { count: 2 }),
        cmd('produce', { id: 'e1', resource: 'iron', amount: 2 }),
        cmd('advance', { ticks: 1 }),
      ]);
    }
    k.compactJournal({ retainLast: 6 });
    return k;
  }

  const a = runUntilCheckpoint();
  const b = runUntilCheckpoint();
  assert.strictEqual(a.stateHash(), b.stateHash());
  assert.deepStrictEqual(a.exportState(), b.exportState());

  // Save/load roundtrip preserves compacted journal & stateHash
  const savedJson = a.saveJson();
  const loaded = loadKernel(savedJson);
  assert.strictEqual(loaded.stateHash(), a.stateHash());
  assert.strictEqual(loaded.worldHash(), a.worldHash());
  assert.deepStrictEqual(loaded.exportState(), a.exportState());

  // Subsequent batches applied to live kernel vs replayFromCheckpoint match bit-for-bit
  const laterBatches = [
    [cmd('draw-random', { count: 3 }), cmd('produce', { id: 'e1', resource: 'iron', amount: 5 })],
    [cmd('advance', { ticks: 4 }), cmd('consume', { id: 'e1', resource: 'iron', amount: 4 })],
  ];
  for (let i = 0; i < laterBatches.length; i += 1) {
    a.apply(laterBatches[i]);
  }
  const replayed = replayFromCheckpoint(savedJson, laterBatches);
  assert.strictEqual(replayed.stateHash(), a.stateHash());
  assert.deepStrictEqual(replayed.exportState(), a.exportState());

  // Uncompacted full run still has exact same worldHash (only journal differs)
  const uncompacted = createKernel({ seed: 'compact-det' });
  uncompacted.apply([
    cmd('create-entity', { components: { role: 'lead' } }),
    cmd('define-resource', { name: 'iron', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
  ]);
  for (let i = 0; i < 15; i += 1) {
    uncompacted.apply([
      cmd('draw-random', { count: 2 }),
      cmd('produce', { id: 'e1', resource: 'iron', amount: 2 }),
      cmd('advance', { ticks: 1 }),
    ]);
  }
  for (let i = 0; i < laterBatches.length; i += 1) {
    uncompacted.apply(laterBatches[i]);
  }
  assert.strictEqual(a.worldHash(), uncompacted.worldHash());
  assert.strictEqual(a.exportState().inventories.e1.iron, uncompacted.exportState().inventories.e1.iron);
  assert.deepStrictEqual(a.exportState().rng, uncompacted.exportState().rng);
});

test('compactJournal and journal persistence reject invalid options and corrupted checkpoints', () => {
  const kernel = createKernel({ seed: 9 });
  kernel.apply([cmd('advance', { ticks: 1 }), cmd('advance', { ticks: 1 })]);
  const before = kernel.stateHash();

  expectCode(() => kernel.compactJournal(null), 'invalid-options');
  expectCode(() => kernel.compactJournal({}), 'invalid-options');
  expectCode(() => kernel.compactJournal({ retainLast: -1 }), 'invalid-options');
  expectCode(() => kernel.compactJournal({ retainLast: 1.5 }), 'invalid-options');
  expectCode(() => kernel.compactJournal({ retainLast: '1' }), 'invalid-options');
  expectCode(() => kernel.compactJournal({ retainLast: 1, extra: true }), 'invalid-options');
  assert.strictEqual(kernel.stateHash(), before);

  // Corrupted checkpoint placed at index 1 must be rejected on load
  const badState = kernel.exportState();
  badState.journal.push({
    seq: 3,
    tick: 1,
    type: JOURNAL_CHECKPOINT_TYPE,
    checkpointTick: 2,
    compactedCount: 1,
    compactedThroughSeq: 3,
    compactedThroughTick: 1,
    previousCheckpointSeq: null,
    previousStateHash: 'a'.repeat(64),
    retainLast: 0,
  });
  expectCode(() => loadKernel(makeFixtureSave(badState)), 'invalid-save');

  // Non-monotonic sequence numbers must be rejected on load
  const nonMono = kernel.exportState();
  nonMono.journal[1].seq = 1;
  expectCode(() => loadKernel(makeFixtureSave(nonMono)), 'invalid-save');
});

test('built-in N->N+1 save migrations deterministically upgrade schema 1..7 fixtures to current schema', () => {
  assert.strictEqual(MIN_MIGRATABLE_SCHEMA, 1);
  assert.strictEqual(BUILTIN_MIGRATIONS.length, SCHEMA_VERSION - 1);

  for (const fromVersion of [1, 2, 3, 4, 5, 6, 7]) {
    const legacyState = buildLegacyState(fromVersion, 50 + fromVersion);
    const fixture = makeFixtureSave(legacyState);

    const first = migrateSaveDocument(fixture);
    const second = migrateSaveDocument(JSON.stringify(fixture));

    assert.strictEqual(first.fromSchema, fromVersion);
    assert.strictEqual(first.toSchema, SCHEMA_VERSION);
    assert.strictEqual(first.appliedSteps.length, SCHEMA_VERSION - fromVersion);
    assert.strictEqual(first.originalStateHash, fixture.stateHash);
    assert.strictEqual(first.stateHash, second.stateHash);
    assert.deepStrictEqual(first.document, second.document);

    // Every entity and (for schema >= 3) every record survived migration intact
    assert.deepStrictEqual(
      Object.keys(first.document.state.entities).sort(),
      Object.keys(legacyState.entities).sort(),
    );
    assert.deepStrictEqual(first.document.state.entities, legacyState.entities);
    assert.deepStrictEqual(first.document.state.rng, legacyState.rng);
    assert.strictEqual(first.document.state.tick, legacyState.tick);
    if (fromVersion >= 3) {
      assert.deepStrictEqual(first.document.state.records, legacyState.records);
    }

    // loadKernel directly accepts legacy fixtures and produces a live Schema-8 kernel
    const loaded = loadKernel(fixture);
    assert.strictEqual(loaded.schemaVersion, SCHEMA_VERSION);
    assert.strictEqual(loaded.stateHash(), first.stateHash);
    loaded.apply([cmd('advance', { ticks: 2 })]);
    assert.strictEqual(loaded.tick, legacyState.tick + 2);
    assert.strictEqual(loadKernel(loaded.save()).stateHash(), loaded.stateHash());

    // Strict mode (migrate: false) rejects older schemas cleanly
    expectCode(() => loadKernel(fixture, { migrate: false }), 'unsupported-schema');
  }
});

test('custom versioned migration chains work deterministically and reject tampering or silent loss', () => {
  const kernel = createKernel({ seed: 303 });
  kernel.apply([
    cmd('create-entity', { components: { kind: 'hq', cash: 120000 } }),
    cmd('define-skill', { name: 'ops' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'ops', level: 1 }),
    cmd('create-record', { id: 'e1', skill: 'ops' }),
    cmd('advance', { ticks: 3 }),
  ]);
  const v8Save = kernel.save();

  // Register custom 8->9 and 9->10 migrations
  const registry = createMigrationRegistry([
    {
      from: 8,
      to: 9,
      name: 'add-ledger-meta',
      migrate(state) {
        return Object.assign({}, state, { schemaVersion: 9, ledgerVersion: 1 });
      },
    },
    {
      from: 9,
      to: 10,
      name: 'bump-ledger-meta',
      migrate(state) {
        return Object.assign({}, state, { schemaVersion: 10, ledgerVersion: state.ledgerVersion + 1 });
      },
    },
  ]);

  const migrated = migrateSaveDocument(v8Save, {
    targetSchema: 10,
    migrations: registry,
  });
  assert.strictEqual(migrated.fromSchema, 8);
  assert.strictEqual(migrated.toSchema, 10);
  assert.deepStrictEqual(migrated.appliedSteps, [
    { from: 8, to: 9, name: 'add-ledger-meta' },
    { from: 9, to: 10, name: 'bump-ledger-meta' },
  ]);
  assert.strictEqual(migrated.document.schemaVersion, 10);
  assert.strictEqual(migrated.document.state.ledgerVersion, 2);
  assert.deepStrictEqual(migrated.document.state.entities, v8Save.state.entities);
  assert.deepStrictEqual(migrated.document.state.records, v8Save.state.records);
  assert.strictEqual(migrated.stateHash, sha256Hex(canonicalJson(migrated.document.state)));

  // Tampered legacy save fails with hash-mismatch BEFORE any migration runs
  const legacyV6 = makeFixtureSave(buildLegacyState(6, 88));
  legacyV6.state.tick = 999;
  expectCode(() => loadKernel(legacyV6), 'hash-mismatch');
  expectCode(() => migrateSaveDocument(legacyV6), 'hash-mismatch');

  // Future schema version fails with unsupported-schema
  const futureSave = makeFixtureSave(Object.assign({}, v8Save.state, { schemaVersion: SCHEMA_VERSION + 1 }));
  expectCode(() => loadKernel(futureSave), 'unsupported-schema');

  // Gap in migration chain fails with unsupported-schema
  expectCode(() => migrateSaveDocument(v8Save, {
    targetSchema: 11,
    migrations: registry,
  }), 'unsupported-schema');

  // Buggy migration that silently drops an entity or record is rejected
  const droppingEntity = createMigrationRegistry([
    {
      from: 8,
      to: 9,
      name: 'bad-drop-entity',
      migrate(state) {
        const next = Object.assign({}, state, { schemaVersion: 9, entities: {} });
        return next;
      },
    },
  ]);
  expectCode(() => migrateSaveDocument(v8Save, {
    targetSchema: 9,
    migrations: droppingEntity,
  }), 'invalid-migration');

  const droppingRecord = createMigrationRegistry([
    {
      from: 8,
      to: 9,
      name: 'bad-drop-record',
      migrate(state) {
        const next = Object.assign({}, state, { schemaVersion: 9, records: {} });
        return next;
      },
    },
  ]);
  expectCode(() => migrateSaveDocument(v8Save, {
    targetSchema: 9,
    migrations: droppingRecord,
  }), 'invalid-migration');

  // Invalid registry definitions fail clearly
  expectCode(() => createMigrationRegistry([{ from: 8, to: 10, name: 'skip', migrate: (s) => s }]), 'invalid-migration');
  expectCode(() => createMigrationRegistry([
    { from: 8, to: 9, name: 'a', migrate: (s) => s },
    { from: 8, to: 9, name: 'b', migrate: (s) => s },
  ]), 'invalid-migration');
});

test('365+ tick benchmark proves bounded journal, smaller saves, and speedup with compaction', () => {
  const TICKS = 400;
  const RETAIN_LAST = 50;
  const COMPACT_EVERY = 25;

  function setupKernel(seed) {
    const k = createKernel({ seed });
    k.apply([
      cmd('create-entity', { components: { role: 'company', cash: 100000 } }),
      cmd('create-entity', { components: { role: 'worker', stamina: 100 } }),
      cmd('define-resource', { name: 'cash', unit: 'cent' }),
      cmd('open-inventory', { id: 'e1' }),
      cmd('open-need', { id: 'e2', name: 'energy', min: 0, max: 100, value: 80 }),
    ]);
    return k;
  }

  function tickBatch(day) {
    const delta = day % 2 === 0 ? -5 : 5;
    return [
      cmd('draw-random', { count: 4 }),
      cmd('produce', { id: 'e1', resource: 'cash', amount: 250 }),
      cmd('change-need', { id: 'e2', name: 'energy', delta }),
      cmd('set-component', { id: 'e1', name: 'dayTag', value: { day, active: true } }),
      cmd('set-component', { id: 'e2', name: 'status', value: { day, busy: day % 2 === 0 } }),
      cmd('advance', { ticks: 1 }),
    ];
  }

  // Run 1: uncompacted baseline (calling exportState + stateHash periodically like a game host)
  const rawKernel = setupKernel('bench-365');
  const rawStart = performance.now();
  for (let d = 1; d <= TICKS; d += 1) {
    rawKernel.apply(tickBatch(d));
    if (d % 5 === 0) {
      rawKernel.exportState();
      rawKernel.stateHash();
    }
  }
  const rawSaveBytes = rawKernel.saveJson().length;
  const rawMs = performance.now() - rawStart;

  // Run 2: periodic compaction every 25 ticks retaining last 50 events
  const compactKernel = setupKernel('bench-365');
  const compactStart = performance.now();
  for (let d = 1; d <= TICKS; d += 1) {
    compactKernel.apply(tickBatch(d));
    if (d % COMPACT_EVERY === 0) {
      compactKernel.compactJournal({ retainLast: RETAIN_LAST });
    }
    if (d % 5 === 0) {
      compactKernel.exportState();
      compactKernel.stateHash();
    }
  }
  const compactSaveJson = compactKernel.saveJson();
  const compactSaveBytes = compactSaveJson.length;
  const compactMs = performance.now() - compactStart;

  const rawJournalLen = rawKernel.exportState().journal.length;
  const compactJournalLen = compactKernel.exportState().journal.length;

  // Exact world-state equivalence (only journal differs)
  assert.strictEqual(compactKernel.worldHash(), rawKernel.worldHash());
  assert.strictEqual(compactKernel.tick, TICKS);
  assert.strictEqual(rawJournalLen, 5 + TICKS * 6);
  assert.ok(
    compactJournalLen <= RETAIN_LAST + 1,
    `expected bounded journal <= ${RETAIN_LAST + 1}, got ${compactJournalLen}`,
  );
  assert.ok(
    compactSaveBytes < rawSaveBytes / 5,
    `expected >5x smaller save (${compactSaveBytes} vs ${rawSaveBytes} bytes)`,
  );
  assert.ok(
    compactMs < rawMs,
    `expected compaction speedup (${compactMs.toFixed(1)}ms vs ${rawMs.toFixed(1)}ms)`,
  );
  // Save/load roundtrip on the 400-tick compacted world
  const reloaded = loadKernel(compactSaveJson);
  assert.strictEqual(reloaded.stateHash(), compactKernel.stateHash());
  assert.strictEqual(reloaded.worldHash(), rawKernel.worldHash());
});
