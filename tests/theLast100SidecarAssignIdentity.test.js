'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

const request = { type: 'assign-job', residentId: 'e5', jobId: 'job.circulate-air' };
const job = (snapshot) => snapshot.work.residents.find((row) => row.id === request.residentId).jobId;

test('stale assignment after reset is rejected before any job or hash changes', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-assign-identity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const session = createSidecarSession({ seed: 11, checkpointPath: path.join(dir, 'save.json'), writeLiveEvent: false });
  const old = session.snapshot();
  const stale = { ...request, expectedBunkerId: old.bunkerId };
  const before = session.command({ type: 'reset' });
  assert.notEqual(before.bunkerId, old.bunkerId);
  assert.equal(before.tick, old.tick);
  assert.equal(job(before), job(old));
  assert.equal(job(before), null);
  assert.throws(() => session.command(stale), { code: 'assign-bunker-mismatch' });
  const rejected = session.snapshot();
  assert.equal(rejected.stateHash, before.stateHash);
  assert.equal(job(rejected), job(before));
  assert.equal(rejected.commandCount, before.commandCount);
  assert.deepEqual(rejected.materials, before.materials);
  const correct = session.command({ ...request, expectedBunkerId: before.bunkerId });
  assert.equal(correct.command.detail.appliedToKernel, true);
  assert.equal(job(correct), request.jobId);
  const noop = session.command({ ...request, expectedBunkerId: before.bunkerId });
  assert.equal(noop.command.detail.appliedToKernel, false);
  assert.equal(job(noop), request.jobId);
});

test('published legacy assignment without bunker identity remains supported', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const assigned = session.command(request);
  assert.equal(assigned.command.detail.appliedToKernel, true);
  assert.equal(job(assigned), request.jobId);
});
