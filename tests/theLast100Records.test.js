'use strict';

/**
 * PG-15 / SIM-14: local survival records.
 * Local only; no global leaderboard submission.
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  createLocalSurvivalRecords,
  RecordError,
} = require('../platform/records/localSurvivalRecords');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);

test('local records persist, sort, and report a best run', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-records-'));
  try {
    const records = createLocalSurvivalRecords({ dir, rulesVersion: '0.2.0' });
    const low = records.record({
      seed: 7,
      survivalTicks: 48,
      population: 8,
      stateHash: HASH_A,
      difficultyId: 'standard',
      createdAt: '2026-12-05T00:00:00.000Z',
    });
    const high = records.record({
      seed: 7,
      survivalTicks: 240,
      population: 12,
      stateHash: HASH_B,
      difficultyId: 'standard',
      createdAt: '2026-12-05T01:00:00.000Z',
    });
    assert.strictEqual(low.recordId, 'run-1');
    assert.strictEqual(high.recordId, 'run-2');
    assert.strictEqual(high.best.recordId, 'run-2');
    assert.strictEqual(records.list()[0].recordId, 'run-2');
    assert.strictEqual(records.best().survivalTicks, 240);
    assert.strictEqual(records.best().survivalDays, 10);

    const reloaded = createLocalSurvivalRecords({ dir, rulesVersion: '0.2.0' });
    assert.strictEqual(reloaded.list().length, 2);
    assert.strictEqual(reloaded.best().recordId, 'run-2');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('local records reject invalid hashes, ticks, and seeds', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-records-'));
  try {
    const records = createLocalSurvivalRecords({ dir, rulesVersion: '0.2.0' });
    assert.throws(
      () => records.record({
        seed: 7, survivalTicks: 1, population: 1, stateHash: 'nope', difficultyId: 'standard',
      }),
      (err) => err instanceof RecordError && err.code === 'invalid-record',
    );
    assert.throws(
      () => records.record({
        seed: 7, survivalTicks: -1, population: 1, stateHash: HASH_A, difficultyId: 'standard',
      }),
      (err) => err instanceof RecordError && err.code === 'invalid-record',
    );
    assert.throws(
      () => records.record({
        seed: '', survivalTicks: 1, population: 1, stateHash: HASH_A, difficultyId: 'standard',
      }),
      (err) => err instanceof RecordError && err.code === 'invalid-seed',
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('replay verification survives a sidecar save/load roundtrip', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-replay-save-'));
  const slot = `pg15-${process.pid}`;
  const saveFile = path.join(
    path.resolve(__dirname, '..', 'games', 'the-last-100', 'godot', 'data', 'live'),
    `sidecar_save_${slot}.json`,
  );
  try {
    if (fs.existsSync(saveFile)) fs.unlinkSync(saveFile);
    const session = createSidecarSession({ seed: 7, writeLiveEvent: false, recordsDir: dir });
    session.command({ type: 'job-assign', payload: { jobId: 'job.operate-generator' } });
    session.command({ type: 'teach-run' });
    session.command({ type: 'trade-offer' });
    session.command({ type: 'trade-accept' });
    session.command({ type: 'defense-raid', payload: { pressure: 20 } });
    const saved = session.command({ type: 'save', payload: { slot } }).command.detail;
    assert.strictEqual(saved.saved, true);

    session.command({ type: 'job-lock', payload: { locked: true } });
    session.command({ type: 'resume' });
    session.command({ type: 'advance', payload: { ticks: 1 } });
    const loaded = session.command({ type: 'load', payload: { slot } }).command.detail;
    assert.strictEqual(loaded.loaded, true);

    const run = session.command({ type: 'record-run' }).command.detail;
    const verified = session.command({
      type: 'verify-record',
      payload: { recordId: run.recordId },
    }).command.detail;
    assert.strictEqual(verified.verified, true);
    assert.strictEqual(verified.expectedStateHash, run.stateHash);
    assert.strictEqual(verified.actualStateHash, run.stateHash);
  } finally {
    try {
      if (fs.existsSync(saveFile)) fs.unlinkSync(saveFile);
    } catch (_err) {
      // ignore cleanup errors
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('sidecar record-run stores a local record without changing the kernel hash', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftera-sidecar-records-'));
  try {
    const session = createSidecarSession({
      seed: 7,
      writeLiveEvent: false,
      recordsDir: dir,
    });
    const before = session.snapshot();
    assert.strictEqual(before.records.count, 0);
    assert.strictEqual(before.records.best, null);
    assert.strictEqual(before.records.globalLeaderboard, false);

    const run = session.command({ type: 'record-run' }).command.detail;
    assert.strictEqual(run.recorded, true);
    assert.strictEqual(run.recordId, 'run-1');
    assert.strictEqual(run.survivalTicks, before.tick);
    assert.strictEqual(run.stateHash, before.stateHash);
    assert.strictEqual(run.globalLeaderboard, false);
    assert.ok(run.replayFile.endsWith('run-1.json'));
    assert.strictEqual(fs.existsSync(path.join(dir, run.replayFile)), true);

    const verified = session.command({
      type: 'verify-record',
      payload: { recordId: 'run-1' },
    }).command.detail;
    assert.strictEqual(verified.verified, true);
    assert.strictEqual(verified.expectedStateHash, run.stateHash);
    assert.strictEqual(verified.actualStateHash, run.stateHash);
    assert.strictEqual(verified.globalLeaderboard, false);

    const after = session.snapshot();
    assert.strictEqual(after.stateHash, before.stateHash);
    assert.strictEqual(after.records.count, 1);
    assert.strictEqual(after.records.best.recordId, 'run-1');
    assert.strictEqual(after.records.top.length, 1);
    assert.strictEqual(after.records.top[0].recordId, 'run-1');
    assert.strictEqual(after.records.globalLeaderboard, false);

    const list = session.command({ type: 'records' }).command.detail;
    assert.strictEqual(list.records.length, 1);
    assert.strictEqual(list.globalLeaderboard, false);
    assert.strictEqual(fs.existsSync(path.join(dir, 'survival-records.json')), true);

    // Tamper the replay and prove local verification catches it.
    const replayPath = path.join(dir, run.replayFile);
    const replayDoc = JSON.parse(fs.readFileSync(replayPath, 'utf8'));
    replayDoc.seed = 'tampered';
    fs.writeFileSync(replayPath, JSON.stringify(replayDoc, null, 2), 'utf8');
    const tampered = session.command({
      type: 'verify-record',
      payload: { recordId: 'run-1' },
    }).command.detail;
    assert.strictEqual(tampered.verified, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
