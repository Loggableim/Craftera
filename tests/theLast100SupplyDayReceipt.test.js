// Host-only receipt persists the last actual day without changing the kernel hash.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { sha256Hex } = require('../simulation/kernel');

test('last daily receipt survives reopen and named restore; legacy stays unknown', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-supply-receipt-'));
  const checkpointPath = path.join(dir, 'run.json');
  let s = createSidecarSession({ seed: 975, checkpointPath, writeLiveEvent: false });
  t.after(async () => { await s.closeBenchmark(); });
  assert.equal(s.snapshot().supplies.lastDay, null);
  const legacy = s.saveCheckpoint();
  s.command({ type: 'save-checkpoint', name: 'before' });
  s.command({ type: 'configure-supply-shifts', enabled: true });
  s.command({ type: 'resume' });
  for (let i = 0; i < 7; i++) s.command({ type: 'advance', ticks: 1, drawEvent: false });
  const beforeFailure = s.snapshot();
  const checkpointBeforeFailure = fs.readFileSync(checkpointPath);
  const rename = fs.renameSync;
  try {
    fs.renameSync = () => { throw Object.assign(new Error('fixture write failure'), { code: 'EIO' }); };
    assert.throws(() => s.command({ type: 'advance', ticks: 1, drawEvent: false }), { code: 'checkpoint-write-failed' });
  } finally { fs.renameSync = rename; }
  assert.equal(s.snapshot().stateHash, beforeFailure.stateHash);
  assert.equal(s.snapshot().supplies.lastDay, null);
  assert.ok(fs.readFileSync(checkpointPath).equals(checkpointBeforeFailure));
  s.command({ type: 'advance', ticks: 1, drawEvent: false });
  const after = s.snapshot();
  assert.deepEqual(after.supplies.lastDay, { day: 2, tick: 48, shifts: [
    { resource: 'water', produced: 12, powerSpent: 2 }, { resource: 'food', produced: 12, powerSpent: 2 },
  ], powerDispatch: null });
  s.command({ type: 'save-checkpoint', name: 'after' });
  s.command({ type: 'advance', ticks: 1, drawEvent: false });
  const hash49 = s.snapshot().stateHash;
  assert.equal(hash49, 'bae282cc7dfd0e5903071c12f970755af997aab13eb3cdfacada2ab1ba7db354');
  assert.deepEqual(s.snapshot().supplies.lastDay, after.supplies.lastDay);
  await s.closeBenchmark();
  s = createSidecarSession({ seed: 975, checkpointPath, writeLiveEvent: false });
  assert.equal(s.snapshot().stateHash, hash49);
  assert.deepEqual(s.snapshot().supplies.lastDay, after.supplies.lastDay);
  const prior = s.command({ type: 'restore-checkpoint', name: 'before' });
  assert.equal(prior.supplies.lastDay, null);
  const restored = s.command({ type: 'restore-checkpoint', name: 'after' });
  assert.deepEqual(restored.supplies.lastDay, after.supplies.lastDay);
  assert.equal(restored.stateHash, after.stateHash);
  s.loadCheckpoint(legacy);
  assert.equal(s.snapshot().supplies.lastDay, null);
  const invalid = JSON.parse(legacy);
  invalid.state.lastSupplyDay = { day: 2, tick: 48, shifts: [{ resource: 'food', produced: -1, powerSpent: 2 }], powerDispatch: null };
  invalid.digest = sha256Hex(JSON.stringify(invalid.state));
  assert.throws(() => s.loadCheckpoint(JSON.stringify(invalid)), { code: 'invalid-checkpoint' });
});


test('last empty day replaces the earlier receipt at each day boundary', async (t) => {
  const s = createSidecarSession({ seed: 975, writeLiveEvent: false });
  t.after(async () => { await s.closeBenchmark(); });
  s.command({ type: 'resume' });
  const first = s.command({ type: 'advance', ticks: 24, drawEvent: false });
  assert.deepEqual(first.supplies.lastDay, { day: 2, tick: 48, shifts: [], powerDispatch: null });
  const second = s.command({ type: 'advance', ticks: 24, drawEvent: false });
  assert.deepEqual(second.supplies.lastDay, { day: 3, tick: 72, shifts: [], powerDispatch: null });
});


test('generator and classroom commit their actual day receipt', async (t) => {
  const generator = createSidecarSession({ seed: 975, writeLiveEvent: false });
  const lesson = createSidecarSession({ seed: 11, writeLiveEvent: false });
  t.after(async () => { await generator.closeBenchmark(); await lesson.closeBenchmark(); });
  generator.command({ type: 'configure-supply-shifts', enabled: true });
  generator.command({ type: 'resume' });
  generator.command({ type: 'advance', ticks: 7, drawEvent: false });
  const run = generator.command({ type: 'run-generator', expectedTick: 47 });
  assert.equal(run.tick, 48);
  assert.deepEqual(run.supplies.lastDay.shifts, run.command.detail.supplyShifts);
  assert.equal(run.supplies.lastDay.tick, 48);
  for (let i = 0; i < 8; i++) lesson.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
  lesson.command({ type: 'expand-spend', roomId: 'room.classroom' });
  lesson.command({ type: 'configure-supply-shifts', enabled: true });
  const taught = lesson.command({ type: 'teach-skill', teacherId: 'e2', learnerId: 'e4', skillId: 'skill.electrical', expectedTick: lesson.snapshot().tick });
  assert.equal(taught.command.detail.daysApplied, 1);
  assert.deepEqual(taught.supplies.lastDay.shifts, taught.command.detail.supplyShifts);
  assert.equal(taught.supplies.lastDay.tick, 48);
});


test('confirmed generator dispatch is stored from the actual day', async (t) => {
  const s = createSidecarSession({ seed: 11, writeLiveEvent: false });
  t.after(async () => { await s.closeBenchmark(); });
  s.command({ type: 'configure-supply-shifts', enabled: true });
  s.command({ type: 'minigame-reward', result: { minigameId: 'minigame.power-balance', score: 8 } });
  s.command({ type: 'resume' });
  for (let i = 0; i < 18; i++) s.command({ type: 'advance', ticks: 24, drawEvent: false });
  const after = s.command({ type: 'advance', ticks: 24, drawEvent: false });
  assert.deepEqual(after.supplies.lastDay.powerDispatch, { potentialPower: 42, fuelCost: 1, wear: 1 });
  assert.deepEqual(after.supplies.lastDay.shifts, after.command.detail.supplyShifts);
  const saved = s.saveCheckpoint();
  s.loadCheckpoint(saved);
  assert.deepEqual(s.snapshot().supplies.lastDay, after.supplies.lastDay);
});
