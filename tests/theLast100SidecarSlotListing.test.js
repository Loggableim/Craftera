'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar');

test('checkpoint list is read-only, sorted, filtered and survives a restart', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-slots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const checkpointPath = path.join(dir, 'run.json');
  const opts = { seed: 975, checkpointPath, writeLiveEvent: false };
  const session = createSidecarSession(opts);
  const initial = session.snapshot();
  assert.deepEqual(initial.checkpointSlots, []);
  session.command({ type: 'save-checkpoint', name: 'Zulu' });
  session.command({ type: 'save-checkpoint', name: 'Alpha_1' });
  const slotsDir = `${checkpointPath}.slots`;
  fs.writeFileSync(path.join(slotsDir, 'slot--invalid.json'), '{}');
  fs.writeFileSync(path.join(slotsDir, 'slot-alpha.json.tmp'), '{}');
  fs.mkdirSync(path.join(slotsDir, 'slot-directory.json'));
  const before = fs.readFileSync(checkpointPath, 'utf8');
  const listed = session.snapshot();
  assert.deepEqual(listed.checkpointSlots, ['alpha_1', 'zulu']);
  assert.equal(listed.stateHash, initial.stateHash);
  assert.equal(fs.readFileSync(checkpointPath, 'utf8'), before);
  const reopened = createSidecarSession(opts);
  assert.deepEqual(reopened.snapshot().checkpointSlots, listed.checkpointSlots);
  assert.equal(reopened.command({ type: 'restore-checkpoint', name: ' ZULU ' }).stateHash, initial.stateHash);
});

test('slot list reports unavailable on filesystem error and disabled hosts', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-slots-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const checkpointPath = path.join(dir, 'run.json');
  const session = createSidecarSession({ checkpointPath, writeLiveEvent: false });
  fs.writeFileSync(`${checkpointPath}.slots`, 'not a directory');
  assert.equal(session.snapshot().checkpointSlots, null);
  assert.equal(createSidecarSession({ writeLiveEvent: false }).snapshot().checkpointSlots, null);
});
