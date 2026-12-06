'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadKernel, replay, sha256Hex } = require('../simulation/kernel');
const { runSliceAScenario } = require('../games/the-last-100/host');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { CALENDAR_V1, CALENDAR_V2, catalogLife } = require('../games/the-last-100/host/calendar');
const { VERSION } = require('../games/the-last-100/benchmark');

function kernelState(session) {
  return loadKernel(JSON.parse(session.saveCheckpoint()).state.kernel).exportState();
}

test('a new bunker gives founders and arriving adults the same daily biological clock', () => {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  const initial = session.snapshot();
  assert.equal(initial.calendarId, CALENDAR_V2);
  const founderId = initial.work.residents[0].id;
  const adult = catalogLife(25, 90, CALENDAR_V2);
  const founder = kernelState(session).lives[founderId];
  assert.equal(founder.lifespan, adult.lifespan);
  session.command({ type: 'resume' });
  const draw = session.command({ type: 'advance', ticks: 8 });
  assert.equal(draw.pendingEvent.eventId, 'event.refugee-at-door');
  const arrival = session.command({
    type: 'event-choose', choiceId: 'admit', occurrenceId: draw.pendingEvent.occurrenceId,
  });
  const arrivalId = arrival.command.detail.arrival.residentIds[0];
  assert.equal(kernelState(session).lives[arrivalId].age, adult.age);
  const saved = session.saveCheckpoint();
  const advanced = session.command({ type: 'advance', ticks: 24 });
  const later = kernelState(session).lives;
  assert.equal(later[founderId].age, founder.age + 2);
  assert.equal(later[arrivalId].age, adult.age + 1);
  session.loadCheckpoint(saved);
  assert.equal(session.command({ type: 'advance', ticks: 24 }).stateHash, advanced.stateHash);
});

test('loading a legacy calendar keeps ages and ranking on V1 until starting a new bunker', () => {
  const session = createSidecarSession({ seed: 11, writeLiveEvent: false });
  const saved = JSON.parse(session.saveCheckpoint());
  const legacyScenario = runSliceAScenario({ seed: 11, interactiveTeaching: true });
  const legacyKernel = replay(legacyScenario.seed, legacyScenario.batches);
  saved.state.scenario = legacyScenario;
  saved.state.kernel = legacyKernel.save();
  saved.digest = sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
  assert.equal(session.snapshot().calendarId, CALENDAR_V1);
  assert.equal(session.snapshot().stateHash, legacyKernel.stateHash());
  assert.equal(kernelState(session).lives.e2.lifespan, 90);
  assert.equal(session.command({ type: 'benchmark-ranking' }).benchmarkRanking.version, VERSION);
  assert.equal(session.command({ type: 'reset' }).calendarId, CALENDAR_V2);
});
