'use strict';

const test = require('node:test');
const assert = require('node:assert');

const { createKernel } = require('../simulation/kernel');
const { advanceWithDayCycle } = require('../games/the-last-100/host/dayCycle');

test('host day cycle consumes food and water and ages lives on day boundaries', () => {
  const kernel = createKernel({ seed: 5 });
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'food', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'water', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'food', amount: 10 } },
    { type: 'produce', payload: { id: 'e1', resource: 'water', amount: 10 } },
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e2', age: 20, lifespan: 90 } },
    { type: 'begin-life', payload: { id: 'e3', age: 20, lifespan: 90 } },
  ]);
  const stepped = advanceWithDayCycle(kernel, {
    ticks: 24,
    stockId: 'e1',
    ticksPerDay: 24,
  });
  assert.strictEqual(stepped.advanced, 24);
  assert.strictEqual(stepped.daysApplied, 1);
  assert.strictEqual(stepped.foodConsumed, 2);
  assert.strictEqual(stepped.waterConsumed, 2);
  assert.strictEqual(stepped.aged, 2);
  assert.strictEqual(stepped.shortages, 0);
  const end = kernel.exportState();
  assert.strictEqual(end.tick, 24);
  assert.strictEqual(end.inventories.e1.food, 8);
  assert.strictEqual(end.inventories.e1.water, 8);
  assert.strictEqual(end.lives.e2.age, 21);
  assert.strictEqual(end.lives.e3.age, 21);

  const again = createKernel({ seed: 5 });
  again.apply([
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'food', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'water', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'food', amount: 10 } },
    { type: 'produce', payload: { id: 'e1', resource: 'water', amount: 10 } },
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e2', age: 20, lifespan: 90 } },
    { type: 'begin-life', payload: { id: 'e3', age: 20, lifespan: 90 } },
  ]);
  advanceWithDayCycle(again, { ticks: 24, stockId: 'e1', ticksPerDay: 24 });
  assert.strictEqual(again.stateHash(), kernel.stateHash());
});
