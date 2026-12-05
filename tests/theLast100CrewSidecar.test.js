'use strict';

/**
 * PG-19: live crew jobs and teaching through the sidecar.
 */

const test = require('node:test');
const assert = require('node:assert');

const {
  createSidecarSession,
  SidecarSessionError,
} = require('../games/the-last-100/host/sidecar');

test('crew status exposes founders, jobs, and the teaching pair', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const labor = session.snapshot().labor;
  assert.strictEqual(labor.appliedToKernel, true);
  assert.ok(Array.isArray(labor.founders));
  assert.ok(labor.founders.length >= 4);
  assert.ok(Array.isArray(labor.jobs) && labor.jobs.length >= 12);
  assert.ok(labor.teaching.teacherId);
  assert.ok(labor.teaching.learnerId);
  assert.notStrictEqual(labor.teaching.teacherId, labor.teaching.learnerId);
  assert.ok(labor.teaching.teacherLevel > labor.teaching.learnerLevel);
});

test('job assign, lock, and unassign change kernel components', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const before = session.snapshot();
  const free = before.labor.founders.find((row) => row.jobId === null);
  assert.ok(free, 'expected at least one founder without a job');
  const hashBefore = before.stateHash;

  const assigned = session.command({
    type: 'job-assign',
    payload: { residentId: free.id, jobId: 'job.operate-generator' },
  }).command.detail;
  assert.strictEqual(assigned.assigned, true);
  assert.strictEqual(assigned.residentId, free.id);
  assert.strictEqual(assigned.jobId, 'job.operate-generator');
  assert.strictEqual(assigned.appliedToKernel, true);
  const afterAssign = session.snapshot();
  assert.notStrictEqual(afterAssign.stateHash, hashBefore);
  assert.strictEqual(
    afterAssign.labor.founders.find((row) => row.id === free.id).jobId,
    'job.operate-generator',
  );

  const locked = session.command({
    type: 'job-lock',
    payload: { residentId: free.id, locked: true },
  }).command.detail;
  assert.strictEqual(locked.locked, true);
  assert.strictEqual(
    session.snapshot().labor.founders.find((row) => row.id === free.id).locked,
    true,
  );

  const unlocked = session.command({
    type: 'job-lock',
    payload: { residentId: free.id, locked: false },
  }).command.detail;
  assert.strictEqual(unlocked.locked, false);

  const removed = session.command({
    type: 'job-unassign',
    payload: { residentId: free.id },
  }).command.detail;
  assert.strictEqual(removed.unassigned, true);
  assert.strictEqual(
    session.snapshot().labor.founders.find((row) => row.id === free.id).jobId,
    null,
  );

  assert.throws(
    () => session.command({ type: 'job-assign', payload: { jobId: 'job.nope' } }),
    (err) => err instanceof SidecarSessionError && err.code === 'unknown-job',
  );
  assert.throws(
    () => session.command({ type: 'job-assign', payload: { residentId: 'e999', jobId: 'job.operate-generator' } }),
    (err) => err instanceof SidecarSessionError && err.code === 'unknown-resident',
  );
});

test('teach-run raises the learner level and moves the kernel tick', () => {
  const session = createSidecarSession({ seed: 7, writeLiveEvent: false });
  const before = session.snapshot();
  const taught = session.command({ type: 'teach-run' }).command.detail;
  assert.strictEqual(taught.taught, true);
  assert.strictEqual(taught.levelGain, 1);
  assert.strictEqual(taught.toLevel, taught.fromLevel + 1);
  assert.strictEqual(taught.appliedToKernel, true);
  const after = session.snapshot();
  assert.strictEqual(after.tick, before.tick + 1);
  assert.notStrictEqual(after.stateHash, before.stateHash);
  assert.strictEqual(after.labor.teaching.learnerLevel, taught.toLevel);

  const again = session.command({ type: 'teach-run' }).command.detail;
  assert.strictEqual(again.levelGain, 1);
  assert.strictEqual(again.toLevel, taught.toLevel + 1);
});
