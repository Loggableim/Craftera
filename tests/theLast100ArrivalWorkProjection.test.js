'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSidecarSession } = require('../games/the-last-100/host/sidecar/session');
const { loadKernel, sha256Hex } = require('../simulation/kernel');

function normalArrival() {
  const session = createSidecarSession({ seed: 975, writeLiveEvent: false });
  session.command({ type: 'resume' });
  const before = session.snapshot();
  const next = session.command({ type: 'advance', ticks: 24 - before.tick % 24 });
  assert.equal(next.pendingEvent.eventId, 'event.refugee-at-door');
  assert.equal(next.pendingEvent.arrival.members.length, 3);
  assert.equal(next.work.residents.length, 8);
  return session;
}

function readOnlySnapshot(session) {
  const first = session.snapshot(); // synchronize host projection after an internal fixture load
  const saved = session.saveCheckpoint();
  const second = session.snapshot();
  assert.equal(sha256Hex(session.saveCheckpoint()), sha256Hex(saved), 'projection must not write kernel or checkpoint');
  assert.equal(second.stateHash, first.stateHash);
  assert.deepEqual(second.work, first.work);
  return first;
}

test('real admitted arrival exposes exact member provenance through restore before and after', () => {
  const session = normalArrival();
  const before = readOnlySnapshot(session);
  const savedBefore = session.saveCheckpoint();
  const event = before.pendingEvent;
  const memberIds = event.arrival.members.map(member => member.id).sort();
  assert.equal(before.work.residents.filter(row => Object.hasOwn(row, 'refugeeArrivalId')).length, 0);
  const admitted = session.command({ type: 'event-choose', occurrenceId: event.occurrenceId, choiceId: 'admit' });
  assert.equal(admitted.work.residents.length, 11);
  const added = admitted.work.residents.filter(row => !before.work.residents.some(previous => previous.id === row.id));
  assert.equal(added.length, 3);
  assert.deepEqual(added.map(row => row.refugeeArrivalId).sort(), memberIds);
  const savedAfter = session.saveCheckpoint();
  const after = readOnlySnapshot(session);
  assert.equal(after.stateHash, admitted.stateHash);
  session.loadCheckpoint(savedBefore);
  const restoredBefore = readOnlySnapshot(session);
  assert.equal(restoredBefore.stateHash, before.stateHash);
  assert.equal(restoredBefore.work.residents.length, 8);
  assert.equal(restoredBefore.work.residents.filter(row => Object.hasOwn(row, 'refugeeArrivalId')).length, 0);
  session.loadCheckpoint(savedAfter);
  const restoredAfter = readOnlySnapshot(session);
  assert.equal(restoredAfter.stateHash, after.stateHash);
  assert.deepEqual(restoredAfter.work.residents, after.work.residents);
});

test('legacy missing and duplicate provenance are omitted without changing kernel', () => {
  const session = normalArrival();
  const event = session.snapshot().pendingEvent;
  session.command({ type: 'event-choose', occurrenceId: event.occurrenceId, choiceId: 'admit' });
  const saved = JSON.parse(session.saveCheckpoint());
  const kernel = loadKernel(saved.state.kernel);
  const state = kernel.exportState();
  const arriving = Object.entries(state.entities).filter(([, entity]) => typeof entity.components.refugeeArrivalId === 'string').map(([id]) => id);
  assert.equal(arriving.length, 3);
  // Explicit legacy/corruption fixture in an isolated in-memory checkpoint.
  const repeated = state.entities[arriving[0]].components.refugeeArrivalId;
  kernel.apply([
    { type: 'set-component', payload: { id: arriving[1], name: 'refugeeArrivalId', value: repeated } },
    { type: 'remove-component', payload: { id: arriving[2], name: 'refugeeArrivalId' } },
  ]);
  saved.state.kernel = kernel.save();
  saved.digest = sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
  const projected = readOnlySnapshot(session);
  for (const id of arriving) {
    const row = projected.work.residents.find(item => item.id === id);
    assert.ok(row);
    assert.equal(Object.hasOwn(row, 'refugeeArrivalId'), false);
  }
  assert.equal(projected.work.residents.length, 11);
});


test('only unique valid confirmed provenance is projected, including against deceased lives', () => {
  const session = normalArrival();
  const event = session.snapshot().pendingEvent;
  session.command({ type: 'event-choose', occurrenceId: event.occurrenceId, choiceId: 'admit' });
  const original = JSON.parse(session.saveCheckpoint());
  const baseKernel = loadKernel(original.state.kernel);
  const baseState = baseKernel.exportState();
  const arriving = Object.entries(baseState.entities).filter(([, entity]) => typeof entity.components.refugeeArrivalId === 'string').map(([id]) => id);
  const target = arriving[0];
  const genuine = baseState.entities[target].components.refugeeArrivalId;
  function projectWith(commands) {
    const saved = structuredClone(original);
    const kernel = loadKernel(saved.state.kernel);
    kernel.apply(commands);
    saved.state.kernel = kernel.save();
    saved.digest = sha256Hex(JSON.stringify(saved.state));
    session.loadCheckpoint(JSON.stringify(saved));
    return readOnlySnapshot(session).work.residents.find(row => row.id === target);
  }
  for (const value of ['', ' leading', 'trailing ', 'bad\u0000id', 'x'.repeat(257), 'foreign-refugee-id']) {
    const row = projectWith([{ type: 'set-component', payload: { id: target, name: 'refugeeArrivalId', value } }]);
    assert.equal(Object.hasOwn(row, 'refugeeArrivalId'), false, `unexpected provenance for ${JSON.stringify(value)}`);
  }
  const rowWithoutDesk = projectWith([{ type: 'remove-component', payload: { id: original.state.scenario.stockId, name: 'refugeeDesk' } }]);
  assert.equal(Object.hasOwn(rowWithoutDesk, 'refugeeArrivalId'), false, 'legacy saves without desk cannot prove provenance');
  const stockId = original.state.scenario.stockId;
  const desk = baseState.entities[stockId].components.refugeeDesk;
  for (const kind of ['group-unconfirmed', 'member-unconfirmed', 'duplicate-desk']) {
    const modifiedDesk = structuredClone(desk);
    if (kind === 'group-unconfirmed') modifiedDesk[0].decision = null;
    if (kind === 'member-unconfirmed') modifiedDesk[0].desk.arrivals.find(member => member.id === genuine).decision = null;
    if (kind === 'duplicate-desk') modifiedDesk.push(structuredClone(modifiedDesk[0]));
    const row = projectWith([{ type: 'set-component', payload: { id: stockId, name: 'refugeeDesk', value: modifiedDesk } }]);
    assert.equal(Object.hasOwn(row, 'refugeeArrivalId'), false, `${kind} must not establish a unique confirmed origin`);
  }
  // Duplicate the genuine ID on an additional life which has died; the live
  // resident must not be assigned an ambiguous provenance.
  const saved = structuredClone(original);
  const kernel = loadKernel(saved.state.kernel);
  const [{ entityId: deadId }] = kernel.apply([{ type: 'create-entity', payload: { components: { refugeeArrivalId: genuine } } }]);
  kernel.apply([{ type: 'begin-life', payload: { id: deadId, age: 0, lifespan: 1 } }, { type: 'age', payload: { id: deadId, amount: 1 } }]);
  assert.equal(kernel.exportState().lives[deadId].alive, false);
  saved.state.kernel = kernel.save();
  saved.digest = sha256Hex(JSON.stringify(saved.state));
  session.loadCheckpoint(JSON.stringify(saved));
  const row = readOnlySnapshot(session).work.residents.find(item => item.id === target);
  assert.equal(Object.hasOwn(row, 'refugeeArrivalId'), false, 'a dead duplicate is still ambiguous');
});
