'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');

test('a staffed bunker builds storage and invites a smaller group through the real incident path', () => {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  const initial = session.snapshot();
  const invitation = { type: 'invite-travelers', expectedBunkerId: initial.recruitment.bunkerId, groupSize: 2 };
  assert.throws(() => session.command(invitation), { code: 'room-not-available' });
  assert.equal(session.snapshot().stateHash, initial.stateHash);

  // Supply the real construction command with a sequence of Ruin Crawl score rewards.
  for (let i = 0; i < 8; i++) {
    session.command({ type: 'minigame-reward', result: { minigameId: 'minigame.ruin-crawl', score: 80 } });
  }
  session.command({ type: 'expand-spend', roomId: 'room.storage' });
  session.command({ type: 'configure-supply-shifts', enabled: true });
  assert.throws(() => session.command(invitation), { code: 'station-not-operating' });
  session.command({ type: 'resume' });
  const natural = session.command({ type: 'advance', ticks: 8 });
  assert.equal(natural.pendingEvent.arrival.members.length, 3);
  const admit = (arrival) => ({ type: 'event-choose', choiceId: 'admit', occurrenceId: arrival.pendingEvent.occurrenceId });
  assert.equal(session.command(admit(natural)).work.residents.length, 11);

  const saved = session.saveCheckpoint();
  assert.equal(session.snapshot().recruitment.options[1].available, true);
  const invited = session.command(invitation);
  assert.equal(invited.work.residents.length, 11);
  assert.equal(invited.pendingEvent.arrival.members.length, 2);
  assert.throws(() => session.command(invitation), { code: 'arrival-pending' });
  const admitted = session.command(admit(invited));
  assert.equal(admitted.work.residents.length, 13);
  assert.throws(() => session.command(invitation), { code: 'recruitment-cooldown' });
  session.loadCheckpoint(saved);
  assert.equal(session.command(admit(session.command(invitation))).stateHash, admitted.stateHash);
});

test('fuelled power dispatch feeds a staffed day after reserves run down', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  session.command({ type: 'configure-supply-shifts', enabled: true });
  session.command({ type: 'minigame-reward', result: { minigameId: 'minigame.power-balance', score: 8 } });
  session.command({ type: 'resume' });
  const day = { type: 'advance', ticks: 24, drawEvent: false };
  for (let i = 0; i < 18; i++) {
    assert.equal(session.command(day).command.detail.powerDispatch, null);
  }
  const before = session.snapshot();
  assert.equal(before.supplies.powerDispatch.ready, true);
  assert.equal(before.supplies.powerDispatch.powerReserve, 0);
  const checkpoint = session.saveCheckpoint();
  const after = session.command(day);
  assert.equal(after.command.detail.powerDispatch.potentialPower, 42);
  assert.equal(after.command.detail.supplyShifts.length, 2);
  assert.equal(after.materials.power, 38);
  assert.equal(after.materials.fuel, before.materials.fuel - 1);
  assert.equal(after.generator.condition, before.generator.condition - 1);
  session.loadCheckpoint(checkpoint);
  assert.equal(session.command(day).stateHash, after.stateHash);
});
