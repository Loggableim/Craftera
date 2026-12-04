'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { loadKernel } = require('../simulation/kernel');
const { lookup } = require('../games/the-last-100/host/sidecar/defenseReceipt');

const inputs = Array.from({ length: 5 }, (_, i) => ({ type: 'hold_fire', step: i, wave: i }));
const empty = { start: null, finish: null, unanswered: null };

test('defense receipts are exact and read-only through restores and process restart', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-defense-receipt-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const checkpointPath = path.join(dir, 'run.json');
  const session = createSidecarSession({ seed: 11, checkpointPath, writeLiveEvent: false });
  const initial = session.snapshot();
  const bunkerId = initial.defense.bunkerId;
  const requestId = 'receipt-start-1';
  const opts = { expectedBunkerId: bunkerId, requestId };
  session.command({ type: 'save-checkpoint', name: 'before' });
  function read(query) {
    const before = session.snapshot();
    const file = fs.readFileSync(checkpointPath);
    const saved = session.saveCheckpoint();
    const value = session.defenseReceipt(query);
    const after = session.snapshot();
    assert.equal(after.stateHash, before.stateHash);
    assert.equal(after.tick, before.tick);
    assert.equal(after.commandCount, before.commandCount);
    assert.deepEqual(after.materials, before.materials);
    assert.equal(session.saveCheckpoint(), saved);
    assert.deepEqual(fs.readFileSync(checkpointPath), file);
    assert.equal(value.ok, true);
    assert.equal(value.bunkerId, bunkerId);
    assert.equal(value.sessionEpoch, before.sessionEpoch);
    return value;
  }
  let value = read(opts);
  assert.deepEqual({ start: value.start, finish: value.finish, unanswered: value.unanswered }, empty);
  const started = session.command({ type: 'start-defense', requestId, expectedBunkerId: bunkerId });
  const waveId = started.defense.pending.waveId;
  session.command({ type: 'save-checkpoint', name: 'started' });
  value = read({ ...opts, waveId });
  assert.ok(value.start);
  assert.equal(value.start.waveId, waveId);
  assert.equal(value.finish, null);
  assert.equal(value.unanswered, null);
  assert.equal(read({ ...opts, waveId: 'w999' }).start, null);
  assert.equal(read({ ...opts, requestId: 'other-request', waveId }).start, null);
  const done = session.command({ type: 'finish-defense', expectedBunkerId: bunkerId, waveId, inputs });
  const result = done.defense.lastResult;
  assert.match(result.inputHash, /^[0-9a-f]{64}$/);
  session.command({ type: 'save-checkpoint', name: 'finished' });
  const query = { ...opts, waveId, inputHash: result.inputHash };
  value = read(query);
  assert.equal(value.start.waveId, waveId);
  assert.deepEqual(value.finish, { waveId, inputHash: result.inputHash, result });
  assert.equal(value.unanswered, null);
  assert.equal(read({ ...query, inputHash: '0'.repeat(64) }).finish, null);
  const foreignCombination = read({ ...query, requestId: 'other-request' });
  assert.deepEqual({ start: foreignCombination.start, finish: foreignCombination.finish, unanswered: foreignCombination.unanswered }, empty);
  assert.equal(read({ ...query, waveId: 'w999' }).finish, null);
  assert.throws(() => session.defenseReceipt({ ...query, expectedBunkerId: 'other' }), { code: 'defense-bunker-mismatch' });
  for (const bad of [{}, { ...opts, requestId: '' }, { ...opts, inputHash: '0'.repeat(64) }, { ...query, inputHash: 'A'.repeat(64) }, { ...query, inputHash: 'bad' }, { ...opts, waveId: '../bad' }]) {
    assert.throws(() => session.defenseReceipt({ expectedBunkerId: bunkerId, ...bad }), { code: 'invalid-defense-receipt' });
  }
  for (const [name, hasStart, hasFinish] of [['before', false, false], ['started', true, false], ['finished', true, true]]) {
    const restored = session.command({ type: 'restore-checkpoint', name });
    value = read(query);
    assert.equal(value.sessionEpoch, restored.sessionEpoch);
    assert.equal(value.start !== null, hasStart);
    assert.equal(value.finish !== null, hasFinish);
  }
  const final = session.snapshot();
  const bytes = fs.readFileSync(checkpointPath);
  const childScript = `
    const {createSidecarSession}=require('./games/the-last-100/host/sidecar/session');
    const session=createSidecarSession({checkpointPath:process.argv[1],writeLiveEvent:false});
    const before=session.snapshot();
    const receipt=session.defenseReceipt(JSON.parse(process.argv[2]));
    const after=session.snapshot();
    process.stdout.write(JSON.stringify({before,after,receipt}));
  `;
  const child = spawnSync(process.execPath, ['-e', childScript, checkpointPath, JSON.stringify(query)], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8', timeout: 20000 });
  assert.equal(child.status, 0, child.stderr);
  const restarted = JSON.parse(child.stdout);
  assert.notEqual(restarted.before.sessionEpoch, final.sessionEpoch);
  assert.equal(restarted.before.defense.bunkerId, bunkerId);
  assert.deepEqual(restarted.receipt.finish, { waveId, inputHash: result.inputHash, result });
  assert.equal(restarted.receipt.sessionEpoch, restarted.before.sessionEpoch);
  for (const snapshot of [restarted.before, restarted.after]) {
    assert.equal(snapshot.stateHash, final.stateHash);
    assert.equal(snapshot.tick, final.tick);
    assert.equal(snapshot.commandCount, final.commandCount);
    assert.deepEqual(snapshot.materials, final.materials);
  }
  assert.deepEqual(fs.readFileSync(checkpointPath), bytes);
  const checkpoint = JSON.parse(session.saveCheckpoint());
  const state = loadKernel(checkpoint.state.kernel).exportState();
  assert.deepEqual(lookup(state, { stockId: checkpoint.state.scenario.stockId, requestId, waveId, inputHash: result.inputHash }).finish, value.finish);
});

test('unanswered strike is distinct from a confirmed finish', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-defense-unanswered-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const session = createSidecarSession({ seed: 11, checkpointPath: path.join(dir, 'run.json'), writeLiveEvent: false });
  const bunkerId = session.snapshot().defense.bunkerId;
  const requestId = 'unanswered-start';
  const started = session.command({ type: 'start-defense', requestId, expectedBunkerId: bunkerId });
  const waveId = started.defense.pending.waveId;
  session.command({ type: 'resume' });
  const advanced = session.command({ type: 'advance', ticks: 24, drawEvent: false });
  assert.equal(advanced.defense.lastResult.reason, 'unanswered');
  const before = session.saveCheckpoint();
  const receipt = session.defenseReceipt({ expectedBunkerId: bunkerId, requestId, waveId, inputHash: '0'.repeat(64) });
  assert.ok(receipt.unanswered);
  assert.equal(receipt.unanswered.waveId, waveId);
  assert.equal(receipt.finish, null);
  assert.equal(session.saveCheckpoint(), before);
});


test('ephemeral sessions cannot present defense receipts as persistent evidence', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const bunkerId = session.snapshot().defense.bunkerId;
  assert.throws(() => session.defenseReceipt({ expectedBunkerId: bunkerId, requestId: 'any' }), { code: 'defense-receipt-unavailable' });
});
