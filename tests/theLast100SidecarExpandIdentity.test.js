'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

function fund(session) {
  // Explicit test setup: eight simulated Ruin Crawl rewards, not played runs.
  for (let i = 0; i < 8; i++) session.command({ type: 'minigame-reward', minigameId: 'minigame.ruin-crawl', score: 100 });
}

test('stale construction after reset is rejected before materials or rooms change', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'last100-expand-identity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const session = createSidecarSession({ seed: 11, checkpointPath: path.join(dir, 'save.json'), writeLiveEvent: false });
  fund(session);
  const old = session.snapshot();
  const stale = { type: 'expand-spend', roomId: 'room.classroom', expectedBunkerId: old.bunkerId };
  const reset = session.command({ type: 'reset' });
  assert.notEqual(reset.bunkerId, old.bunkerId);
  fund(session);
  const before = session.snapshot();
  assert.equal(before.tick, old.tick);
  assert.equal(before.materials.wood, old.materials.wood);
  assert.equal(before.materials['construction-material'], old.materials['construction-material']);
  assert.throws(() => session.command(stale), { code: 'expand-bunker-mismatch' });
  const afterReject = session.snapshot();
  assert.equal(afterReject.stateHash, before.stateHash);
  assert.deepEqual(afterReject.materials, before.materials);
  assert.deepEqual(afterReject.builtRoomIds, before.builtRoomIds);
  assert.equal(afterReject.commandCount, before.commandCount);
  const built = session.command({ ...stale, expectedBunkerId: before.bunkerId });
  assert.equal(built.command.detail.appliedToKernel, true);
  assert.ok(built.builtRoomIds.includes('room.classroom'));
  assert.equal(built.materials.wood, before.materials.wood - 8);
  assert.equal(built.materials['construction-material'], before.materials['construction-material'] - 6);
});

test('published legacy construction without an identity remains supported', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  fund(session);
  const result = session.command({ type: 'expand-spend', roomId: 'room.classroom' });
  assert.equal(result.command.detail.appliedToKernel, true);
  assert.ok(result.builtRoomIds.includes('room.classroom'));
});
