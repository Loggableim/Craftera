'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSidecarSession, createSidecarServer } = require('../games/the-last-100/host/sidecar');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-epoch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const checkpointPath = path.join(dir, 'save.json');
  return { dir, checkpointPath, options: { seed: 11, checkpointPath, writeLiveEvent: false } };
}
function validEpoch(snapshot) {
  assert.equal(typeof snapshot.sessionEpoch, 'string');
  assert.ok(snapshot.sessionEpoch.length > 0);
}
function unchanged(before, after) {
  assert.equal(after.sessionEpoch, before.sessionEpoch);
  assert.equal(after.bunkerId, before.bunkerId);
  assert.equal(after.stateHash, before.stateHash);
  assert.equal(after.tick, before.tick);
  assert.equal(after.commandCount, before.commandCount);
  assert.deepEqual(after.materials, before.materials);
  assert.deepEqual(after.generator, before.generator);
  assert.deepEqual(after.eventJournal, before.eventJournal);
}

test('same-bunker restore rejects the old epoch even with identical tick and kernel hash', (t) => {
  const { options } = fixture(t);
  const session = createSidecarSession(options);
  const before = session.snapshot();
  validEpoch(before);
  const save = session.command({ type: 'save-checkpoint', name: 'before', expectedSessionEpoch: before.sessionEpoch });
  assert.equal(save.sessionEpoch, before.sessionEpoch);
  assert.equal(session.snapshot().sessionEpoch, before.sessionEpoch);
  const doc = JSON.parse(session.saveCheckpoint());
  assert.equal(Object.hasOwn(doc.state, 'sessionEpoch'), false, 'epoch must not enter replay/save state');
  const stale = { type: 'run-generator', expectedBunkerId: before.bunkerId, expectedTick: before.tick, expectedSessionEpoch: before.sessionEpoch };
  session.command({ type: 'assign-job', residentId: 'e5', jobId: 'job.circulate-air', expectedSessionEpoch: before.sessionEpoch });
  const restored = session.command({ type: 'restore-checkpoint', name: 'before', expectedSessionEpoch: before.sessionEpoch });
  validEpoch(restored);
  assert.equal(restored.bunkerId, before.bunkerId);
  assert.equal(restored.tick, before.tick);
  assert.equal(restored.stateHash, before.stateHash);
  assert.notEqual(restored.sessionEpoch, before.sessionEpoch);
  assert.equal(session.snapshot().sessionEpoch, restored.sessionEpoch, 'restore reply must carry committed epoch');
  assert.throws(() => session.command(stale), { code: 'session-epoch-mismatch' });
  unchanged(restored, session.snapshot());
  const first = session.command({ ...stale, expectedSessionEpoch: restored.sessionEpoch });
  assert.equal(first.command.detail.appliedToKernel, true);
  assert.equal(first.tick, before.tick + 1);
  assert.notEqual(first.stateHash, restored.stateHash);
  assert.equal(first.sessionEpoch, restored.sessionEpoch);
  const restoreAgain = session.command({ type: 'restore-checkpoint', name: 'before', expectedSessionEpoch: first.sessionEpoch });
  assert.notEqual(restoreAgain.sessionEpoch, restored.sessionEpoch);
  assert.equal(restoreAgain.stateHash, before.stateHash);
  const replay = session.command({ ...stale, expectedSessionEpoch: restoreAgain.sessionEpoch });
  assert.equal(replay.stateHash, first.stateHash, 'epoch must not alter deterministic kernel replay');
});

test('only successful reset rotates epoch, and legacy unguarded commands remain supported', (t) => {
  const { options } = fixture(t);
  const session = createSidecarSession(options);
  const initial = session.snapshot();
  validEpoch(initial);
  const reset = session.command({ type: 'reset', expectedSessionEpoch: initial.sessionEpoch });
  assert.notEqual(reset.sessionEpoch, initial.sessionEpoch);
  assert.equal(reset.sessionEpoch, session.snapshot().sessionEpoch, 'reset reply must carry committed epoch');
  assert.throws(() => session.command({ type: 'run-generator', expectedTick: reset.tick, expectedSessionEpoch: initial.sessionEpoch }), { code: 'session-epoch-mismatch' });
  unchanged(reset, session.snapshot());
  const legacy = session.command({ type: 'run-generator', expectedTick: reset.tick });
  assert.equal(legacy.command.detail.appliedToKernel, true);
});

test('failed restore and failed autosave preserve the current epoch and session state', (t) => {
  const { checkpointPath, options } = fixture(t);
  const session = createSidecarSession(options);
  const first = session.snapshot();
  validEpoch(first);
  session.command({ type: 'save-checkpoint', name: 'before' });
  assert.throws(() => session.command({ type: 'restore-checkpoint', name: 'missing', expectedSessionEpoch: first.sessionEpoch }), { code: 'checkpoint-not-found' });
  unchanged(first, session.snapshot());
  session.command({ type: 'run-generator', expectedTick: first.tick });
  const current = session.snapshot();
  fs.unlinkSync(checkpointPath);
  fs.mkdirSync(checkpointPath);
  assert.throws(() => session.command({ type: 'restore-checkpoint', name: 'before', expectedSessionEpoch: current.sessionEpoch }), { code: 'checkpoint-write-failed' });
  unchanged(current, session.snapshot());
  assert.throws(() => session.command({ type: 'reset', expectedSessionEpoch: current.sessionEpoch }), { code: 'checkpoint-write-failed' });
  unchanged(current, session.snapshot());
  fs.rmdirSync(checkpointPath);
});

test('stale epochs are rejected before different command handlers can mutate', (t) => {
  const { options } = fixture(t);
  const session = createSidecarSession(options);
  const old = session.snapshot();
  const current = session.command({ type: 'reset' });
  assert.notEqual(current.sessionEpoch, old.sessionEpoch);
  const commands = [
    { type: 'resume' },
    { type: 'assign-job', residentId: 'e5', jobId: 'job.circulate-air' },
    { type: 'event-draw', eventId: 'event.refugee-at-door' },
    { type: 'save-checkpoint', name: 'must-not-exist' },
    { type: 'restore-checkpoint', name: 'missing' },
    { type: 'submit-benchmark', expectedBunkerId: current.bunkerId },
    { type: 'benchmark-ranking' },
  ];
  for (const command of commands) {
    assert.throws(() => session.command({ ...command, expectedSessionEpoch: old.sessionEpoch }), { code: 'session-epoch-mismatch' }, command.type);
    unchanged(current, session.snapshot());
  }
  for (const invalid of [null, '', 123]) {
    assert.throws(() => session.command({ type: 'resume', expectedSessionEpoch: invalid }), { code: 'session-epoch-mismatch' });
    unchanged(current, session.snapshot());
  }
  assert.deepEqual(session.snapshot().checkpointSlots, []);
  const ranking = session.command({ type: 'benchmark-ranking', expectedSessionEpoch: current.sessionEpoch });
  assert.equal(ranking.benchmarkRanking.scope, 'local');
  assert.equal(ranking.sessionEpoch, current.sessionEpoch);
  assert.throws(() => session.command({ type: 'submit-benchmark', expectedBunkerId: current.bunkerId, expectedSessionEpoch: current.sessionEpoch }), { code: 'population-ineligible' });
  unchanged(current, session.snapshot());
});

test('a restarted host instance uses a new epoch without changing the saved bunker or hash', async (t) => {
  const { options } = fixture(t);
  const first = createSidecarServer({ ...options, port: 0 });
  let firstOpen = false;
  t.after(async () => { if (firstOpen) await first.close(); });
  await first.listen();
  firstOpen = true;
  const before = first.session.snapshot();
  validEpoch(before);
  await first.close();
  firstOpen = false;
  const second = createSidecarServer({ ...options, port: 0 });
  await second.listen();
  t.after(async () => second.close());
  const after = second.session.snapshot();
  validEpoch(after);
  assert.equal(after.bunkerId, before.bunkerId);
  assert.equal(after.stateHash, before.stateHash);
  assert.equal(after.tick, before.tick);
  assert.notEqual(after.sessionEpoch, before.sessionEpoch);
  assert.throws(() => second.session.command({ type: 'run-generator', expectedTick: before.tick, expectedBunkerId: before.bunkerId, expectedSessionEpoch: before.sessionEpoch }), { code: 'session-epoch-mismatch' });
  unchanged(after, second.session.snapshot());
});


test('HTTP clients receive committed epoch and stale commands are rejected unchanged', async (t) => {
  const { options } = fixture(t);
  const host = createSidecarServer({ ...options, port: 0 });
  const { url } = await host.listen();
  t.after(() => host.close());
  const send = async (body) => {
    const response = await fetch(url + '/command', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  const before = await (await fetch(url + '/snapshot')).json();
  validEpoch(before);
  const reset = await send({ type: 'reset', expectedSessionEpoch: before.sessionEpoch });
  assert.equal(reset.status, 200);
  assert.notEqual(reset.data.sessionEpoch, before.sessionEpoch);
  const failed = await send({ type: 'run-generator', expectedBunkerId: reset.data.bunkerId, expectedTick: reset.data.tick, expectedSessionEpoch: before.sessionEpoch });
  assert.equal(failed.status, 400);
  assert.equal(failed.data.error.code, 'session-epoch-mismatch');
  const after = await (await fetch(url + '/snapshot')).json();
  unchanged(reset.data, after);
  const ranking = await send({ type: 'benchmark-ranking', expectedSessionEpoch: after.sessionEpoch });
  assert.equal(ranking.status, 200);
  assert.equal(ranking.data.benchmarkRanking.scope, 'local');
});


test('a separate restarted Node process rejects the prior process epoch without touching the save', (t) => {
  const { checkpointPath } = fixture(t);
  const script = `
    const { createSidecarSession } = require('./games/the-last-100/host/sidecar/session');
    const session = createSidecarSession({ seed: 11, checkpointPath: process.argv[1], writeLiveEvent: false });
    const before = session.snapshot();
    let error = null;
    if (process.argv[2]) {
      try {
        session.command({ type: 'run-generator', expectedBunkerId: before.bunkerId, expectedTick: before.tick, expectedSessionEpoch: process.argv[2] });
      } catch (failure) { error = failure.code || failure.message; }
    }
    const after = session.snapshot();
    process.stdout.write(JSON.stringify({ bunkerId: before.bunkerId, tick: before.tick, stateHash: before.stateHash, sessionEpoch: before.sessionEpoch, error, afterHash: after.stateHash, afterTick: after.tick, afterEpoch: after.sessionEpoch }));
  `;
  const invoke = (...args) => {
    const child = spawnSync(process.execPath, ['-e', script, checkpointPath, ...args], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' });
    assert.equal(child.status, 0, child.stderr);
    return JSON.parse(child.stdout);
  };
  const first = invoke();
  validEpoch(first);
  const savedBytes = fs.readFileSync(checkpointPath);
  const second = invoke(first.sessionEpoch);
  validEpoch(second);
  assert.notEqual(second.sessionEpoch, first.sessionEpoch);
  assert.equal(second.bunkerId, first.bunkerId);
  assert.equal(second.tick, first.tick);
  assert.equal(second.stateHash, first.stateHash);
  assert.equal(second.error, 'session-epoch-mismatch');
  assert.equal(second.afterHash, second.stateHash);
  assert.equal(second.afterTick, second.tick);
  assert.equal(second.afterEpoch, second.sessionEpoch);
  assert.deepEqual(fs.readFileSync(checkpointPath), savedBytes);
});
