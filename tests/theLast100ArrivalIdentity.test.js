'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

function drawArrival(session) {
  // Explicit fixture: schedule the existing event; this is not a natural advance.
  return session.command({ type: 'event-draw', eventId: 'event.refugee-at-door' }).pendingEvent;
}

test('stale arrival decision after reset is rejected before effects or consumption', () => {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  const oldId = session.snapshot().defense.bunkerId;
  const first = drawArrival(session);
  session.command({ type: 'reset' });
  const secondId = session.snapshot().defense.bunkerId;
  assert.notEqual(secondId, oldId);
  const current = drawArrival(session);
  assert.equal(first.occurrenceId, current.occurrenceId);
  const before = session.snapshot();
  const old = { type: 'event-choose', occurrenceId: first.occurrenceId, choiceId: 'admit', expectedBunkerId: oldId };
  assert.throws(() => session.command(old), { code: 'event-bunker-mismatch' });
  assert.throws(() => session.command({ ...old, choiceId: 'quarantine' }), { code: 'event-bunker-mismatch' });
  const afterReject = session.snapshot();
  assert.equal(afterReject.stateHash, before.stateHash);
  assert.equal(afterReject.commandCount, before.commandCount);
  assert.deepEqual(afterReject.materials, before.materials);
  assert.deepEqual(afterReject.pendingEvent, before.pendingEvent);
  assert.equal(afterReject.work.residents.length, before.work.residents.length);
  const admitted = session.command({ ...old, expectedBunkerId: secondId });
  assert.equal(admitted.work.residents.length, before.work.residents.length + 3);
  assert.equal(admitted.supplies.upkeep, before.supplies.upkeep + 3);
  assert.equal(admitted.command.detail.appliedToKernel, true);
});

test('published event choice without identity remains compatible', () => {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  const current = drawArrival(session);
  const before = session.snapshot();
  const admitted = session.command({ type: 'event-choose', occurrenceId: current.occurrenceId, choiceId: 'admit' });
  assert.equal(admitted.work.residents.length, before.work.residents.length + 3);
});
