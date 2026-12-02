'use strict';

const test = require('node:test');
const assert = require('node:assert');

const contract = require('../simulation/contract.js');
const {
  KernelError,
  SCHEMA_VERSION,
  STATE_FIELDS,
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

function level(state, id, skill) {
  if (!Object.hasOwn(state.proficiency, id)) return 0;
  if (!Object.hasOwn(state.proficiency[id], skill)) return 0;
  return state.proficiency[id][skill];
}

function fold(journal) {
  const skills = {};
  const proficiency = {};
  const records = {};
  let nextRecordSeq = 1;
  let tick = 0;
  function held(id, skill) {
    if (!Object.hasOwn(proficiency, id) || !Object.hasOwn(proficiency[id], skill)) return 0;
    return proficiency[id][skill];
  }
  function put(id, skill, value) {
    if (!Object.hasOwn(proficiency, id)) proficiency[id] = {};
    proficiency[id][skill] = value;
  }
  function clear(id, skill) {
    delete proficiency[id][skill];
    if (Object.keys(proficiency[id]).length === 0) delete proficiency[id];
  }
  for (const event of journal) {
    if (event.type === 'skill-defined') {
      skills[event.skill] = { prerequisites: event.prerequisites };
    } else if (event.type === 'proficiency-granted') {
      assert.strictEqual(held(event.entityId, event.skill), 0);
      put(event.entityId, event.skill, event.level);
    } else if (event.type === 'proficiency-forgotten') {
      assert.strictEqual(held(event.entityId, event.skill), event.previous);
      clear(event.entityId, event.skill);
    } else if (event.type === 'knowledge-taught') {
      assert.strictEqual(held(event.learner, event.skill), event.previous);
      assert.strictEqual(event.level, event.previous + 1);
      assert.ok(event.teacherLevel >= event.level);
      assert.strictEqual(event.tick, tick);
      put(event.learner, event.skill, event.level);
      tick = event.nextTick;
    } else if (event.type === 'record-created') {
      assert.strictEqual(event.recordId, `r${nextRecordSeq}`);
      records[event.recordId] = {
        skill: event.skill,
        level: event.level,
        creator: event.creator,
        access: [event.creator],
      };
      nextRecordSeq += 1;
    } else if (event.type === 'access-granted') {
      const access = records[event.recordId].access.concat([event.entityId]);
      access.sort();
      records[event.recordId].access = access;
    } else if (event.type === 'access-revoked') {
      records[event.recordId].access = records[event.recordId].access.filter((id) => id !== event.entityId);
    } else if (event.type === 'record-destroyed') {
      delete records[event.recordId];
    } else if (event.type === 'record-studied') {
      assert.strictEqual(held(event.entityId, event.skill), event.previous);
      assert.strictEqual(event.level, event.previous + 1);
      assert.ok(event.level <= event.recordLevel);
      assert.strictEqual(event.tick, tick);
      put(event.entityId, event.skill, event.level);
      tick = event.nextTick;
    } else if (event.type === 'tick-advanced') {
      assert.strictEqual(event.tick, tick);
      tick = event.nextTick;
    }
  }
  return { skills, proficiency, records, nextRecordSeq, tick };
}

test('knowledge tables start empty and a tick does not fill them', () => {
  assert.strictEqual(SCHEMA_VERSION, 6);
  assert.strictEqual(contract.SCHEMA_VERSION, 1);
  const kernel = createKernel({ seed: 4 });
  const state = kernel.exportState();
  assert.strictEqual(state.schemaVersion, 6);
  assert.deepStrictEqual(Object.keys(state).sort(), [...STATE_FIELDS].sort());
  assert.deepStrictEqual(state.skills, {});
  assert.deepStrictEqual(state.proficiency, {});
  assert.deepStrictEqual(state.records, {});
  assert.strictEqual(state.nextRecordSeq, 1);
  kernel.apply([
    cmd('create-entity', {}),
    cmd('advance', { ticks: 3 }),
    cmd('draw-random', { count: 1 }),
    cmd('set-component', { id: 'e1', name: 'heat', value: 9 }),
  ]);
  const after = kernel.exportState();
  assert.deepStrictEqual(after.skills, {});
  assert.deepStrictEqual(after.proficiency, {});
  assert.deepStrictEqual(after.records, {});
  assert.strictEqual(after.nextRecordSeq, 1);
  assert.strictEqual(after.entities.e1.components.heat, 9);
  assert.strictEqual(after.tick, 3);
});

test('teaching spends ticks and replay rebuilds holders', () => {
  const script = [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join', prerequisites: [{ skill: 'heat', level: 1 }] }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'join', level: 1 }),
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 2 }),
    cmd('create-record', { id: 'e1', skill: 'join' }),
    cmd('grant-access', { record: 'r1', id: 'e2' }),
    cmd('study-record', { id: 'e2', record: 'r1', ticks: 3 }),
    cmd('perform', { id: 'e2', skill: 'join', level: 1 }),
  ];
  const batch = world(30, script);
  const stepped = createKernel({ seed: 30 });
  for (const command of script) stepped.apply([command]);
  assert.strictEqual(batch.stateHash(), stepped.stateHash());
  assert.deepStrictEqual(batch.exportState(), stepped.exportState());

  const state = batch.exportState();
  assert.strictEqual(state.tick, 5);
  assert.deepStrictEqual(state.journal.map((event) => event.type), [
    'entity-created',
    'entity-created',
    'skill-defined',
    'skill-defined',
    'proficiency-granted',
    'proficiency-granted',
    'knowledge-taught',
    'record-created',
    'access-granted',
    'record-studied',
    'action-performed',
  ]);
  assert.strictEqual(state.journal[6].tick, 0);
  assert.strictEqual(state.journal[6].previous, 0);
  assert.strictEqual(state.journal[6].level, 1);
  assert.strictEqual(state.journal[6].teacherLevel, 2);
  assert.strictEqual(state.journal[6].ticks, 2);
  assert.strictEqual(state.journal[6].nextTick, 2);
  assert.strictEqual(state.journal[9].tick, 2);
  assert.strictEqual(state.journal[9].previous, 0);
  assert.strictEqual(state.journal[9].level, 1);
  assert.strictEqual(state.journal[9].recordLevel, 1);
  assert.strictEqual(state.journal[9].ticks, 3);
  assert.strictEqual(state.journal[9].nextTick, 5);
  assert.strictEqual(state.journal[10].tick, 5);
  assert.strictEqual(state.journal[10].held, 1);
  sameData(state.skills.join.prerequisites, [{ skill: 'heat', level: 1 }]);
  assert.strictEqual(level(state, 'e1', 'heat'), 2);
  assert.strictEqual(level(state, 'e1', 'join'), 1);
  assert.strictEqual(level(state, 'e2', 'heat'), 1);
  assert.strictEqual(level(state, 'e2', 'join'), 1);
  sameData(state.records.r1, {
    skill: 'join',
    level: 1,
    creator: 'e1',
    access: ['e1', 'e2'],
  });
  assert.strictEqual(state.nextRecordSeq, 2);
  const folded = fold(state.journal);
  sameData(folded.skills, state.skills);
  sameData(folded.proficiency, state.proficiency);
  sameData(folded.records, state.records);
  assert.strictEqual(folded.nextRecordSeq, state.nextRecordSeq);
  assert.strictEqual(folded.tick, state.tick);

  const rng = state.rng;
  assert.deepStrictEqual(batch.exportState().rng, rng);
  batch.apply([cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 })]);
  assert.strictEqual(level(batch.exportState(), 'e2', 'heat'), 2);
  assert.strictEqual(batch.tick, 6);
  assert.deepStrictEqual(batch.exportState().rng, rng);
  assertUnchanged(batch, () => batch.apply([
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 }),
  ]), 'teacher-not-ahead');
  assert.strictEqual(batch.tick, 6);

  const forward = world(8, [
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'join', level: 1 }),
  ]);
  const reverse = world(8, [
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'join', level: 1 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
  ]);
  assert.strictEqual(level(forward.exportState(), 'e1', 'heat'), 1);
  assert.strictEqual(level(reverse.exportState(), 'e1', 'join'), 1);
  assert.notStrictEqual(forward.stateHash(), reverse.stateHash());

  function defined(prerequisites) {
    return world(8, [
      cmd('create-entity', {}),
      cmd('define-skill', { name: 'base' }),
      cmd('define-skill', { name: 'heat' }),
      cmd('define-skill', { name: 'join', prerequisites }),
    ]);
  }
  const left = defined([{ skill: 'heat', level: 1 }, { skill: 'base', level: 1 }]);
  const right = defined([{ skill: 'base', level: 1 }, { skill: 'heat', level: 1 }]);
  assert.strictEqual(left.stateHash(), right.stateHash());
  sameData(left.exportState().skills.join.prerequisites, [
    { skill: 'base', level: 1 },
    { skill: 'heat', level: 1 },
  ]);
});

test('prerequisites gate new levels and dependent actions', () => {
  const kernel = world(11, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join', prerequisites: [{ skill: 'heat', level: 1 }] }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'join', level: 1 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('grant-proficiency', { id: 'e2', skill: 'join', level: 1 }),
  ]), 'missing-prerequisite');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'join', ticks: 2 }),
  ]), 'missing-prerequisite');
  assert.strictEqual(kernel.tick, 0);
  kernel.apply([cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 })]);
  kernel.apply([cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'join', ticks: 4 })]);
  assert.strictEqual(kernel.tick, 5);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'join'), 1);
  kernel.apply([cmd('perform', { id: 'e1', skill: 'join', level: 1 })]);
  kernel.apply([cmd('forget-proficiency', { id: 'e1', skill: 'heat' })]);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'join'), 1);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('perform', { id: 'e1', skill: 'join', level: 1 }),
  ]), 'missing-prerequisite');
  kernel.apply([cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 })]);
  kernel.apply([cmd('perform', { id: 'e1', skill: 'join', level: 1 })]);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'join'), 1);
  assert.strictEqual(kernel.exportState().journal.at(-1).type, 'action-performed');
});

test('a forgotten level stays gone until teach or study', () => {
  const kernel = world(15, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 }),
  ]);
  kernel.apply([cmd('perform', { id: 'e1', skill: 'heat', level: 2 })]);
  kernel.apply([cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 2 })]);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 1);
  kernel.apply([cmd('forget-proficiency', { id: 'e1', skill: 'heat' })]);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'heat'), 0);
  assert.strictEqual(Object.hasOwn(kernel.exportState().proficiency, 'e1'), false);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('perform', { id: 'e1', skill: 'heat', level: 1 }),
  ]), 'missing-proficiency');
  const tick = kernel.tick;
  kernel.apply([cmd('advance', { ticks: 4 })]);
  assert.strictEqual(kernel.tick, tick + 4);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'heat'), 0);
  kernel.apply([cmd('perform', { id: 'e2', skill: 'heat', level: 1 })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('perform', { id: 'e2', skill: 'heat', level: 2 }),
  ]), 'missing-proficiency');

  const reader = world(16, [
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 }),
    cmd('create-record', { id: 'e1', skill: 'heat' }),
  ]);
  reader.apply([cmd('forget-proficiency', { id: 'e1', skill: 'heat' })]);
  reader.apply([cmd('advance', { ticks: 3 })]);
  assert.strictEqual(level(reader.exportState(), 'e1', 'heat'), 0);
  assert.strictEqual(reader.exportState().records.r1.level, 2);
  const studied = reader.apply([
    cmd('study-record', { id: 'e1', record: 'r1', ticks: 1 }),
  ]);
  assert.strictEqual(studied[0].previous, 0);
  assert.strictEqual(studied[0].level, 1);
  assert.strictEqual(studied[0].recordLevel, 2);
  assert.strictEqual(level(reader.exportState(), 'e1', 'heat'), 1);
  reader.apply([cmd('study-record', { id: 'e1', record: 'r1', ticks: 1 })]);
  assert.strictEqual(level(reader.exportState(), 'e1', 'heat'), 2);
  assertUnchanged(reader, () => reader.apply([
    cmd('study-record', { id: 'e1', record: 'r1', ticks: 1 }),
  ]), 'already-known');
  assert.strictEqual(reader.tick, 5);
});

test('records require creation and access, and destroyed ids stay retired', () => {
  const kernel = world(21, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 2 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('create-record', { id: 'e2', skill: 'heat' }),
  ]), 'missing-proficiency');
  const created = kernel.apply([cmd('create-record', { id: 'e1', skill: 'heat' })]);
  assert.strictEqual(created[0].recordId, 'r1');
  assert.strictEqual(created[0].level, 2);
  assert.deepStrictEqual(kernel.exportState().records.r1.access, ['e1']);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 }),
  ]), 'access-denied');
  assert.strictEqual(kernel.tick, 0);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('grant-access', { record: 'r1', id: 'e1' }),
  ]), 'duplicate-access');
  kernel.apply([cmd('grant-access', { record: 'r1', id: 'e2' })]);
  kernel.apply([cmd('study-record', { id: 'e2', record: 'r1', ticks: 2 })]);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 1);
  kernel.apply([cmd('revoke-access', { record: 'r1', id: 'e2' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 }),
  ]), 'access-denied');
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 1);
  assert.strictEqual(kernel.tick, 2);
  kernel.apply([cmd('destroy-record', { record: 'r1' })]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().records, 'r1'), false);
  assert.strictEqual(kernel.exportState().nextRecordSeq, 2);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('study-record', { id: 'e1', record: 'r1', ticks: 1 }),
  ]), 'unknown-record');
  const again = kernel.apply([cmd('create-record', { id: 'e1', skill: 'heat' })]);
  assert.strictEqual(again[0].recordId, 'r2');
  assert.strictEqual(kernel.exportState().nextRecordSeq, 3);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'heat'), 2);
});

test('knowledge commands reject bad references without changing state', () => {
  const kernel = world(18, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join', prerequisites: [{ skill: 'heat', level: 1 }] }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('create-record', { id: 'e1', skill: 'heat' }),
  ]);
  const cases = [
    [cmd('define-skill', { name: 'heat' }), 'duplicate-skill'],
    [cmd('define-skill', { name: 'loop', prerequisites: [{ skill: 'loop', level: 1 }] }), 'invalid-payload'],
    [cmd('define-skill', { name: 'child', prerequisites: [{ skill: 'missing', level: 1 }] }), 'unknown-skill'],
    [cmd('define-skill', { name: 'child', prerequisites: [{ skill: 'heat', level: 1 }, { skill: 'heat', level: 2 }] }), 'invalid-payload'],
    [cmd('define-skill', { name: 'bad name' }), 'invalid-payload'],
    [cmd('grant-proficiency', { id: 'e9', skill: 'heat', level: 1 }), 'unknown-entity'],
    [cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }), 'already-known'],
    [cmd('grant-proficiency', { id: 'e2', skill: 'join', level: 1 }), 'missing-prerequisite'],
    [cmd('grant-proficiency', { id: 'e2', skill: 'nope', level: 1 }), 'unknown-skill'],
    [cmd('grant-proficiency', { id: 'e2', skill: 'heat', level: 0 }), 'invalid-payload'],
    [cmd('grant-proficiency', { id: 'e2', skill: 'heat', level: 1.5 }), 'invalid-payload'],
    [cmd('forget-proficiency', { id: 'e2', skill: 'heat' }), 'missing-proficiency'],
    [cmd('teach', { teacher: 'e1', learner: 'e1', skill: 'heat', ticks: 1 }), 'same-entity'],
    [cmd('teach', { teacher: 'e2', learner: 'e1', skill: 'heat', ticks: 1 }), 'missing-proficiency'],
    [cmd('teach', { teacher: 'e9', learner: 'e2', skill: 'heat', ticks: 1 }), 'unknown-entity'],
    [cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'nope', ticks: 1 }), 'unknown-skill'],
    [cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 0 }), 'invalid-payload'],
    [cmd('create-record', { id: 'e2', skill: 'heat' }), 'missing-proficiency'],
    [cmd('grant-access', { record: 'r9', id: 'e2' }), 'unknown-record'],
    [cmd('grant-access', { record: 'r1', id: 'e1' }), 'duplicate-access'],
    [cmd('grant-access', { record: '', id: 'e2' }), 'invalid-payload'],
    [cmd('revoke-access', { record: 'r1', id: 'e2' }), 'unknown-access'],
    [cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 }), 'access-denied'],
    [cmd('study-record', { id: 'e2', record: 'missing', ticks: 1 }), 'unknown-record'],
    [cmd('destroy-record', { record: 'r9' }), 'unknown-record'],
    [cmd('perform', { id: 'e2', skill: 'heat', level: 1 }), 'missing-proficiency'],
    [cmd('perform', { id: 'e1', skill: 'heat', level: 2 }), 'missing-proficiency'],
    [cmd('perform', { id: 'e1', skill: 'join', level: 1 }), 'missing-proficiency'],
    [{ type: 'set-proficiency', payload: { id: 'e2', skill: 'heat', level: 1 } }, 'unknown-command'],
    [{ type: 'teach', payload: { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 }, meta: 1 }, 'invalid-command'],
  ];
  for (const [command, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'heat'), 1);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 0);
  assert.strictEqual(Object.keys(kernel.exportState().records).join(','), 'r1');
});

test('a failed lesson rolls back its time and keeps an earlier grant', () => {
  const fresh = createKernel({ seed: 3 });
  assertUnchanged(fresh, () => fresh.apply([
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 4 }),
    cmd('define-skill', { name: 'heat' }),
  ]), 'duplicate-skill');
  assert.deepStrictEqual(fresh.exportState().entities, {});
  assert.deepStrictEqual(fresh.exportState().skills, {});
  assert.strictEqual(fresh.tick, 0);

  const kernel = world(3, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
  ]);
  const committed = kernel.exportState();
  assertUnchanged(kernel, () => kernel.apply([
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 5 }),
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 }),
  ]), 'teacher-not-ahead');
  assert.deepStrictEqual(kernel.exportState(), committed);
  assert.strictEqual(kernel.tick, 0);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 0);
  kernel.apply([cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 5 })]);
  assert.strictEqual(kernel.tick, 5);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 1);
  assert.strictEqual(level(kernel.exportState(), 'e1', 'heat'), 1);
});

test('proficiency blocks removal and a record outlives the holder', () => {
  const kernel = world(6, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-skill', { name: 'heat' }),
    cmd('define-skill', { name: 'join' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('grant-proficiency', { id: 'e1', skill: 'join', level: 1 }),
    cmd('create-record', { id: 'e1', skill: 'heat' }),
    cmd('grant-access', { record: 'r1', id: 'e2' }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-has-accounts');
  kernel.apply([cmd('forget-proficiency', { id: 'e1', skill: 'join' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-has-accounts');
  kernel.apply([
    cmd('forget-proficiency', { id: 'e1', skill: 'heat' }),
    cmd('remove-entity', { id: 'e1' }),
  ]);
  const state = kernel.exportState();
  assert.deepStrictEqual(Object.keys(state.entities), ['e2']);
  assert.strictEqual(state.nextEntitySeq, 3);
  assert.strictEqual(state.records.r1.creator, 'e1');
  assert.strictEqual(state.records.r1.level, 1);
  kernel.apply([cmd('study-record', { id: 'e2', record: 'r1', ticks: 1 })]);
  assert.strictEqual(level(kernel.exportState(), 'e2', 'heat'), 1);
  kernel.apply([cmd('perform', { id: 'e2', skill: 'heat', level: 1 })]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().entities, 'e1'), false);

  const capped = world(6, [
    cmd('create-entity', {}),
    cmd('advance', { ticks: Number.MAX_SAFE_INTEGER }),
    cmd('define-skill', { name: 'heat' }),
    cmd('grant-proficiency', { id: 'e1', skill: 'heat', level: 1 }),
    cmd('create-entity', {}),
  ]);
  assertUnchanged(capped, () => capped.apply([
    cmd('teach', { teacher: 'e1', learner: 'e2', skill: 'heat', ticks: 1 }),
  ]), 'invalid-tick');
  assert.strictEqual(capped.tick, Number.MAX_SAFE_INTEGER);
  assert.strictEqual(level(capped.exportState(), 'e2', 'heat'), 0);
});
