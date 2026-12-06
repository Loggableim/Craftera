'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createKernel, loadKernel } = require('../simulation/kernel');
const { formatEntityId } = require('../simulation/kernel/ids');
const { advanceWithDayCycle } = require('../games/the-last-100/host/dayCycle');
const {
  EVENT_ID,
  prepareArrival,
  projectArrival,
  planArrivalDecision,
} = require('../games/the-last-100/host/refugeeArrival');

const pending = { eventId: EVENT_ID, occurrenceId: 'event-scheduled-0' };
const options = { stockId: 'e1', pending, occurrenceId: pending.occurrenceId };

function bunker(seed, count) {
  const kernel = createKernel({ seed });
  const commands = [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: options.stockId } },
  ];
  for (const resource of ['food', 'water']) {
    commands.push(
      { type: 'define-resource', payload: { name: resource, unit: 'count' } },
      { type: 'produce', payload: { id: options.stockId, resource, amount: 200 } },
    );
  }
  for (let index = 0; index < count; index += 1) {
    commands.push(
      { type: 'create-entity', payload: {} },
      { type: 'begin-life', payload: { id: formatEntityId(index + 2), age: 25, lifespan: 90 } },
    );
  }
  kernel.apply(commands);
  return kernel;
}

function prepare(kernel) {
  const result = prepareArrival(kernel.exportState(), options);
  assert.ok(Object.isFrozen(result.commands));
  assert.ok(Object.isFrozen(result.publicOffer.members));
  kernel.apply(result.commands);
  assert.deepEqual(projectArrival(kernel.exportState(), options), result.publicOffer);
  return result.publicOffer;
}

function decide(kernel, choiceId) {
  const result = planArrivalDecision(kernel.exportState(), { ...options, choiceId });
  assert.ok(Object.isFrozen(result.commands[0].payload));
  kernel.apply(result.commands);
  return result.outcome;
}

test('a legacy bunker without a desk safely projects no offer and seeded public interviews stay private', () => {
  const first = bunker(11, 8);
  const old = loadKernel(first.save());
  assert.equal(projectArrival(old.exportState(), options), null);
  const one = prepare(first);
  assert.deepEqual(prepare(old), one);
  const two = prepare(bunker(42, 8));
  assert.notDeepEqual(two.members, one.members);
  assert.deepEqual(one.members.map(({ interviewSentences }) => interviewSentences.map(({ id }) => id)), [
    ['line.hungry', 'line.medic'], ['line.safe-room', 'line.no-orders'], ['line.walked', 'line.haul-water'],
  ]);
  assert.deepEqual(two.members.map(({ interviewSentences }) => interviewSentences.map(({ id }) => id)), [
    ['line.hungry', 'line.left-clan'], ['line.hungry', 'line.no-orders'], ['line.walked', 'line.hungry'],
  ]);
  assert.deepEqual(prepare(bunker('ashfall', 8)), prepare(bunker('ashfall', 8)));
  for (const member of one.members) {
    assert.deepEqual(Object.keys(member).sort(), ['id', 'interviewSentences', 'medical']);
    for (const line of member.interviewSentences) assert.deepEqual(Object.keys(line).sort(), ['id', 'text']);
    assert.deepEqual(member.medical, { scope: 'health-only', health: { band: 'stable' } });
  }
});

test('97 living can admit all three and the next day charges their actual upkeep', () => {
  const kernel = bunker(11, 97);
  const offer = prepare(kernel);
  assert.equal(offer.capacity, 100);
  assert.equal(offer.canAdmit, true);
  assert.deepEqual(offer.upkeepDelta, { food: 3, water: 3 });
  const outcome = decide(kernel, 'admit');
  assert.deepEqual(outcome, {
    occurrenceId: options.occurrenceId, decision: 'admitted', residentIds: ['e99', 'e100', 'e101'],
    livingBefore: 97, livingAfter: 100, upkeepDelta: { food: 3, water: 3 },
  });
  const state = kernel.exportState();
  assert.equal(state.lives.e99.alive, true);
  assert.deepEqual(state.entities.e99.components, {
    archetype: 'generalist', job: null, locked: false, refugeeArrivalId: offer.members[0].id,
  });
  assert.deepEqual(state.inventories.e1, { food: 200, water: 200 });
  const day = advanceWithDayCycle(kernel, { stockId: 'e1', ticks: 24 });
  assert.equal(day.foodConsumed, 100);
  assert.equal(day.waterConsumed, 100);
  assert.equal(projectArrival(kernel.exportState(), options), null);
});

test('98 living cannot admit an entire group, but can refuse it without costs', () => {
  const kernel = bunker(42, 98);
  assert.equal(prepare(kernel).canAdmit, false);
  const before = kernel.stateHash();
  assert.throws(() => planArrivalDecision(kernel.exportState(), { ...options, choiceId: 'admit' }), { code: 'over-capacity' });
  assert.throws(() => planArrivalDecision(kernel.exportState(), { ...options, choiceId: 'quarantine' }), { code: 'unknown-arrival-choice' });
  assert.equal(kernel.stateHash(), before);
  const outcome = decide(kernel, 'turn-away');
  assert.deepEqual(outcome, {
    occurrenceId: options.occurrenceId, decision: 'denied', residentIds: [],
    livingBefore: 98, livingAfter: 98, upkeepDelta: { food: 0, water: 0 },
  });
  assert.deepEqual(kernel.exportState().inventories.e1, { food: 200, water: 200 });
});

test('dead residents free living capacity without reusing their deterministic entity IDs', () => {
  const kernel = bunker(11, 98);
  kernel.apply([{ type: 'end-life', payload: { id: 'e99', cause: 'test' } }]);
  assert.equal(prepare(kernel).canAdmit, true);
  assert.deepEqual(decide(kernel, 'admit').residentIds, ['e100', 'e101', 'e102']);
  assert.equal(kernel.exportState().lives.e99.alive, false);
});

test('closed, duplicate and decided occurrences refuse without changing canonical state', () => {
  const kernel = bunker(11, 8);
  assert.throws(() => prepareArrival(kernel.exportState(), { ...options, flags: { 'flag.closed-hatch': true } }), {
    code: 'hatch-closed',
  });
  assert.throws(() => planArrivalDecision(kernel.exportState(), { ...options, choiceId: 'admit' }), {
    code: 'unknown-arrival',
  });
  prepare(kernel);
  assert.throws(() => prepareArrival(kernel.exportState(), options), { code: 'duplicate-arrival' });
  decide(kernel, 'admit');
  const hash = kernel.stateHash();
  assert.throws(() => planArrivalDecision(kernel.exportState(), { ...options, choiceId: 'admit' }), {
    code: 'already-decided',
  });
  assert.throws(() => prepareArrival(kernel.exportState(), options), { code: 'duplicate-arrival' });
  assert.equal(kernel.stateHash(), hash);
});

test('restoring before or after offer reproduces admission and kernel hash', () => {
  const kernel = bunker(42, 8);
  const before = kernel.save();
  prepare(kernel);
  const offered = kernel.save();
  const outcome = decide(kernel, 'admit');
  const wholeReplay = loadKernel(before);
  const decisionReplay = loadKernel(offered);
  prepare(wholeReplay);
  for (const replay of [wholeReplay, decisionReplay]) {
    assert.deepEqual(decide(replay, 'admit'), outcome);
    assert.equal(replay.stateHash(), kernel.stateHash());
  }
});

test('capacity is checked again after the public offer was prepared', () => {
  const kernel = bunker(11, 97);
  assert.equal(prepare(kernel).canAdmit, true);
  const nextId = formatEntityId(kernel.exportState().nextEntitySeq);
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: nextId, age: 25, lifespan: 90 } },
  ]);
  assert.equal(projectArrival(kernel.exportState(), options).canAdmit, false);
  assert.throws(() => planArrivalDecision(kernel.exportState(), { ...options, choiceId: 'admit' }), {
    code: 'over-capacity',
  });
});
