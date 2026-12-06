'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKernel, loadKernel } = require('../simulation/kernel');
const { formatEntityId } = require('../simulation/kernel/ids');
const { livingIds } = require('../games/the-last-100/host/dayCycle');
const { planRecruitment } = require('../games/the-last-100/host/recruitment');
const {
  EVENT_ID,
  prepareArrival,
  planArrivalDecision,
} = require('../games/the-last-100/host/refugeeArrival');

const stockId = 'e1';
const pending = { eventId: EVENT_ID, occurrenceId: 'invited-0' };
const options = Object.freeze({
  stockId, groupSize: 2, day: 5, hasPendingArrival: false,
  availableRoomIds: ['room.dormitory', 'room.storage', 'room.hydroponics', 'room.water-treatment'],
  stations: {
    food: { workerId: 'e2', operating: true },
    water: { workerId: 'e3', operating: true },
  },
});

function bunker({ living = 98, food = 100, water = 100 } = {}) {
  const kernel = createKernel({ seed: 11 });
  const commands = [
    { type: 'create-entity', payload: {} },
    { type: 'open-inventory', payload: { id: stockId } },
  ];
  for (const [resource, amount] of Object.entries({ food, water })) {
    commands.push(
      { type: 'define-resource', payload: { name: resource, unit: 'count' } },
      { type: 'produce', payload: { id: stockId, resource, amount } },
    );
  }
  for (let index = 0; index < living; index += 1) {
    commands.push(
      { type: 'create-entity', payload: {} },
      { type: 'begin-life', payload: { id: formatEntityId(index + 2), age: 25, lifespan: 90 } },
    );
  }
  commands.push(
    { type: 'set-component', payload: { id: 'e2', name: 'job', value: 'job.grow-food' } },
    { type: 'set-component', payload: { id: 'e3', name: 'job', value: 'job.treat-water' } },
  );
  kernel.apply(commands);
  return kernel;
}

function inviteAndAdmit(kernel) {
  const before = kernel.exportState();
  const plan = planRecruitment(before, options);
  assert.deepEqual(plan.invitation, {
    groupSize: 2, day: 5, living: 98, capacity: 100, requiredSupplies: { food: 100, water: 100 },
  });
  assert.ok(Object.isFrozen(plan.commands[0].payload.value));
  const offer = prepareArrival(before, { stockId, pending, groupSize: plan.invitation.groupSize });
  assert.equal(offer.publicOffer.members.length, 2);
  assert.equal(offer.publicOffer.canAdmit, true);
  kernel.apply([...plan.commands, ...offer.commands]);
  assert.equal(livingIds(kernel.exportState()).length, 98);
  assert.equal(kernel.exportState().nextEntitySeq, before.nextEntitySeq);
  assert.deepEqual(kernel.exportState().inventories[stockId], before.inventories[stockId]);
  const decision = planArrivalDecision(kernel.exportState(), {
    stockId, occurrenceId: pending.occurrenceId, choiceId: 'admit',
  });
  kernel.apply(decision.commands);
  assert.equal(livingIds(kernel.exportState()).length, 100);
  assert.deepEqual(decision.outcome.upkeepDelta, { food: 2, water: 2 });
  return decision.outcome;
}

test('two invited people can fill the last two places without creating people during invitation', () => {
  const kernel = bunker();
  const saved = kernel.save();
  const first = inviteAndAdmit(kernel);
  const restored = loadKernel(saved);
  assert.deepEqual(inviteAndAdmit(restored), first);
  assert.equal(restored.stateHash(), kernel.stateHash());
});

test('one and three are valid invitation sizes while a regular arrival remains an indivisible group of three', () => {
  const kernel = bunker({ living: 97 });
  for (const groupSize of [1, 3]) {
    const plan = planRecruitment(kernel.exportState(), { ...options, groupSize });
    assert.equal(plan.invitation.groupSize, groupSize);
    const explicit = prepareArrival(kernel.exportState(), { stockId, pending, groupSize });
    assert.equal(explicit.publicOffer.members.length, groupSize);
  }
  const nearlyFull = bunker();
  const current = nearlyFull.exportState();
  assert.throws(() => planRecruitment(current, { ...options, groupSize: 3 }), { code: 'over-capacity' });
  assert.throws(() => prepareArrival(current, { stockId, pending, groupSize: 4 }), { code: 'invalid-group-size' });
  const natural = prepareArrival(current, { stockId, pending });
  assert.equal(natural.publicOffer.members.length, 3);
  assert.equal(natural.publicOffer.canAdmit, false);
  nearlyFull.apply(natural.commands);
  assert.throws(() => planArrivalDecision(nearlyFull.exportState(), {
    stockId, occurrenceId: pending.occurrenceId, choiceId: 'admit',
  }), { code: 'over-capacity' });
});

test('both food and water must cover the entire resulting population for a full day', () => {
  for (const resource of ['food', 'water']) {
    const kernel = bunker({ [resource]: 99 });
    const checkpoint = kernel.save();
    assert.throws(() => planRecruitment(kernel.exportState(), options), {
      code: 'insufficient-upkeep',
      details: { resource, available: 99, required: 100 },
    });
    assert.deepEqual(kernel.save(), checkpoint);
  }
});

test('the request requires dormitory, storage and two operating stations with living assigned workers', () => {
  const kernel = bunker();
  const state = kernel.exportState();
  for (const roomId of ['room.dormitory', 'room.storage', 'room.hydroponics', 'room.water-treatment']) {
    assert.throws(() => planRecruitment(state, {
      ...options, availableRoomIds: options.availableRoomIds.filter((available) => available !== roomId),
    }), { code: 'room-not-available' });
  }
  assert.throws(() => planRecruitment(state, {
    ...options, stations: { ...options.stations, food: { workerId: 'e2', operating: false } },
  }), { code: 'station-not-operating' });
  assert.throws(() => planRecruitment(state, {
    ...options, stations: { ...options.stations, water: { workerId: 'e2', operating: true } },
  }), { code: 'station-not-staffed' });
  kernel.apply([{ type: 'end-life', payload: { id: 'e3', cause: 'test' } }]);
  assert.throws(() => planRecruitment(kernel.exportState(), options), { code: 'station-not-staffed' });
});

test('cooldown survives restore, rejects earlier days and leaves later days available', () => {
  const kernel = bunker();
  const state = kernel.exportState();
  assert.throws(() => planRecruitment(state, { ...options, hasPendingArrival: true }), { code: 'arrival-pending' });
  for (const groupSize of [0, 4, 1.5, '2']) {
    assert.throws(() => planRecruitment(state, { ...options, groupSize }), { code: 'invalid-group-size' });
  }
  assert.throws(() => planRecruitment(state, { ...options, day: -1 }), { code: 'invalid-recruitment-day' });
  const plan = planRecruitment(state, options);
  kernel.apply(plan.commands);
  const restored = loadKernel(kernel.save());
  for (const day of [4, 5]) {
    assert.throws(() => planRecruitment(restored.exportState(), { ...options, day }), { code: 'recruitment-cooldown' });
  }
  assert.deepEqual(
    planRecruitment(restored.exportState(), { ...options, day: 6 }),
    planRecruitment(kernel.exportState(), { ...options, day: 6 }),
  );
});
