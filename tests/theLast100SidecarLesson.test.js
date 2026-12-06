'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadKernel, sha256Hex } = require('../simulation/kernel');
const { createSaveDocument } = require('../simulation/kernel/persistence');
const { replay, runSliceAScenario } = require('../games/the-last-100/host');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

const skillId = 'skill.electrical';

function createSession() {
  return createSidecarSession({ seed: 11, eventDrawChance: 1, writeLiveEvent: false });
}

function buildClassroom(session) {
  for (let count = 0; count < 8; count += 1) {
    session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  }
  session.command({ type: 'expand-spend', roomId: 'room.classroom' });
}

function lessonAt(snapshot) {
  return {
    type: 'teach-skill',
    teacherId: 'e2',
    learnerId: 'e4',
    skillId,
    expectedTick: snapshot.tick,
  };
}

test('teaching requires a built classroom and exposes real starting aptitude', () => {
  const session = createSession();
  const before = session.snapshot();
  assert.throws(() => session.command(lessonAt(before)), { code: 'room-not-built' });
  assert.deepEqual(session.snapshot(), before);
  assert.equal(before.lastLesson, null);
  assert.equal(before.training.classroomBuilt, false);
  assert.deepEqual(before.training.residents.find(({ id }) => id === 'e2'), {
    id: 'e2', band: 'expert', canTeach: true,
  });
  assert.equal(before.training.residents.find(({ id }) => id === 'e4').band, 'novice');
});

test('one visible lesson takes eight regular ticks, advances the event journal, and raises actual proficiency', () => {
  const session = createSession();
  buildClassroom(session);
  const before = session.snapshot();
  const request = lessonAt(before);
  const after = session.command(request);
  assert.equal(after.tick, before.tick + 8);
  assert.equal(after.commandCount, before.commandCount + 1);
  assert.equal(after.paused, before.paused);
  assert.equal(after.command.detail.daysApplied, 1);
  assert.equal(after.command.detail.foodConsumed, before.work.residents.length);
  assert.equal(after.command.detail.waterConsumed, before.work.residents.length);
  assert.equal(after.command.detail.aged, before.work.residents.length);
  assert.equal(after.eventJournal.day, before.eventJournal.day + 1);
  assert.ok(after.pendingEvent);
  assert.ok(after.chipDeltas);
  assert.match(after.feedback, /Electrical.*novice.*competent.*8/);
  assert.deepEqual(after.lastLesson, {
    teacherId: 'e2', learnerId: 'e4', skillId, fromBand: 'novice', toBand: 'competent', ticks: 8,
  });
  assert.equal(after.training.residents.find(({ id }) => id === 'e4').band, 'competent');
  const kernel = loadKernel(JSON.parse(session.saveCheckpoint()).state.kernel).exportState();
  assert.equal(kernel.proficiency.e4.electrical, 30);
  assert.equal(kernel.proficiency.e2.electrical, 85);
  assert.throws(() => session.command(request), { code: 'stale-tick' });
  assert.equal(session.snapshot().stateHash, after.stateHash);
  assert.equal(session.snapshot().commandCount, after.commandCount);
});

test('rejected identities, skill or tick leave the whole session unchanged', () => {
  const session = createSession();
  buildClassroom(session);
  const before = session.snapshot();
  const request = lessonAt(before);
  for (const [override, code] of [
    [{ expectedTick: undefined }, 'invalid-expected-tick'],
    [{ skillId: 'skill.plumbing' }, 'unknown-skill'],
    [{ teacherId: 'e5' }, 'teacher-below-band'],
    [{ learnerId: 'e2' }, 'same-resident'],
    [{ learnerId: 'e1' }, 'unknown-resident'],
    [{ learnerId: 'constructor' }, 'unknown-resident'],
    [{ learnerId: 'e3' }, 'learner-not-below-teacher'],
  ]) {
    assert.throws(() => session.command({ ...request, ...override }), { code });
    assert.deepEqual(session.snapshot(), before);
  }
});

test('version 1 restore and intentional lesson replay reproduce hash and event state', () => {
  const session = createSession();
  buildClassroom(session);
  const request = lessonAt(session.snapshot());
  const checkpoint = JSON.parse(session.saveCheckpoint());
  assert.equal(checkpoint.version, 1);
  delete checkpoint.state.lastLesson;
  checkpoint.digest = sha256Hex(JSON.stringify(checkpoint.state));
  const first = session.command(request);
  const finished = session.saveCheckpoint();
  session.loadCheckpoint(JSON.stringify(checkpoint));
  assert.equal(session.snapshot().lastLesson, null);
  const second = session.command(request);
  assert.equal(second.stateHash, first.stateHash);
  assert.deepEqual(second.eventJournal, first.eventJournal);
  assert.deepEqual(second.lastLesson, first.lastLesson);
  session.loadCheckpoint(finished);
  assert.deepEqual(session.snapshot().lastLesson, first.lastLesson);
});

test('a participant dying on the final tick rolls back the full staged lesson', () => {
  const session = createSession();
  buildClassroom(session);
  const checkpoint = JSON.parse(session.saveCheckpoint());
  const state = checkpoint.state.kernel.state;
  const teacher = state.lives.e2;
  teacher.lifespan = teacher.age + 1;
  checkpoint.state.kernel = createSaveDocument(state);
  checkpoint.digest = sha256Hex(JSON.stringify(checkpoint.state));
  session.loadCheckpoint(JSON.stringify(checkpoint));
  const before = session.snapshot();
  assert.throws(() => session.command(lessonAt(before)), { code: 'lesson-interrupted' });
  assert.deepEqual(session.snapshot(), before);
});

test('a legacy demo lesson stays legacy and the projection uses its real kernel level', () => {
  const session = createSession();
  const checkpoint = JSON.parse(session.saveCheckpoint());
  const baseline = runSliceAScenario({ seed: 11 });
  assert.equal(baseline.teaching.kernelLevel, 11);
  assert.equal(baseline.teaching.toBand, 'competent');
  checkpoint.state.scenario = baseline;
  checkpoint.state.kernel = replay(baseline.seed, baseline.batches).save();
  delete checkpoint.state.lastLesson;
  checkpoint.digest = sha256Hex(JSON.stringify(checkpoint.state));
  session.loadCheckpoint(JSON.stringify(checkpoint));
  const after = session.snapshot();
  assert.equal(after.stateHash, baseline.stateHash);
  assert.equal(after.lastLesson, null);
  const learner = after.training.residents.find(({ id }) => id === baseline.teaching.learnerId);
  assert.equal(learner.band, 'novice');
});


test('lesson rejects a previous bunker identity after reset before mutation', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-lesson-identity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const session = createSidecarSession({ seed: 11, checkpointPath: path.join(dir, 'save.json'), writeLiveEvent: false });
  buildClassroom(session);
  const original = session.snapshot();
  const stale = { ...lessonAt(original), expectedBunkerId: original.bunkerId };
  const reset = session.command({ type: 'reset' });
  assert.notEqual(reset.bunkerId, original.bunkerId);
  buildClassroom(session);
  const before = session.snapshot();
  assert.equal(before.tick, stale.expectedTick);
  assert.equal(before.training.residents.find(row => row.id === stale.teacherId).canTeach, true);
  assert.throws(() => session.command(stale), { code: 'lesson-bunker-mismatch' });
  assert.deepEqual(session.snapshot(), before);
  const after = session.command({ ...stale, expectedBunkerId: before.bunkerId });
  assert.equal(after.tick, before.tick + 8);
  assert.equal(after.lastLesson.learnerId, stale.learnerId);
});
