'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { sha256Hex } = require('../simulation/kernel');

function draws(session, count) {
  for (let i = 0; i < count; i += 1) session.command({ type: 'event-draw' });
  return JSON.parse(session.saveCheckpoint()).state.eventJournal.pending.map(({ eventId }) => eventId);
}

test('new bunkers draw a varied deterministic incident sequence while opening and legacy draws stay compatible', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const checkpoint = session.saveCheckpoint();
  const observed = draws(session, 8);
  assert.equal(observed[0], 'event.pipe-burst');
  assert.ok(new Set(observed).size >= 4);
  session.loadCheckpoint(checkpoint);
  assert.deepEqual(draws(session, 8), observed);

  const old = JSON.parse(checkpoint);
  delete old.state.eventDrawVersion;
  old.digest = sha256Hex(JSON.stringify(old.state));
  session.loadCheckpoint(JSON.stringify(old));
  assert.deepEqual(draws(session, 8), Array(8).fill('event.pipe-burst'));
  assert.equal(JSON.parse(session.saveCheckpoint()).state.eventDrawVersion, 1);
});

test('closing the same day draws the same incident under a single advance or smaller steps', () => {
  const options = { seed: 975, writeLiveEvent: false };
  const combined = createSidecarSession(options);
  const stepped = createSidecarSession(options);
  for (const session of [combined, stepped]) session.command({ type: 'resume' });
  const full = combined.command({ type: 'advance', ticks: 24 });
  stepped.command({ type: 'advance', ticks: 8 });
  const split = stepped.command({ type: 'advance', ticks: 16 });
  assert.equal(full.pendingEvent.eventId, 'event.refugee-at-door');
  assert.deepEqual(full.pendingEvent, split.pendingEvent);
  assert.equal(full.stateHash, split.stateHash);
});
