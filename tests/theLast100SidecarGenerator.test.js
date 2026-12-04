'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createKernel, loadKernel } = require('../simulation/kernel');
const generator = require('../games/the-last-100/host/sidecar/generator');

function fixture() {
  const kernel = createKernel({ seed: 11 });
  kernel.apply([
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'define-resource', payload: { name: 'power', unit: 'count' } },
    { type: 'define-resource', payload: { name: 'spare-parts', unit: 'count' } },
    { type: 'open-inventory', payload: { id: 'e1' } },
    { type: 'produce', payload: { id: 'e1', resource: 'spare-parts', amount: 10 } },
  ]);
  return kernel;
}
const ids = { deviceId: 'e2', stockId: 'e1' };

test('setup, output, failure, repair and deterministic replay', () => {
  const kernel = fixture();
  assert.equal(generator.project(kernel.exportState(), ids).installed, false);
  const startingStock = kernel.exportState().inventories.e1['spare-parts'];
  kernel.apply(generator.setupBatch(kernel.exportState(), ids));
  assert.equal(kernel.exportState().inventories.e1['spare-parts'], startingStock);
  assert.deepEqual(generator.setupBatch(kernel.exportState(), ids), []);
  const checkpoint = kernel.save();
  for (let i = 0; i < 4; i++) kernel.apply(generator.runBatch(kernel.exportState(), ids));
  let view = generator.project(kernel.exportState(), ids);
  assert.equal(view.condition, 0);
  assert.equal(view.status, 'down');
  assert.equal(kernel.exportState().inventories.e1.power, 4);
  const failedHash = kernel.stateHash();
  assert.throws(() => generator.runBatch(kernel.exportState(), ids), { code: 'generator-down' });
  assert.equal(kernel.stateHash(), failedHash);
  kernel.apply(generator.repairBatch(kernel.exportState(), ids));
  view = generator.project(kernel.exportState(), ids);
  assert.equal(view.condition, 4);
  assert.equal(view.status, 'up');
  assert.equal(kernel.exportState().inventories.e1['spare-parts'], 6);
  assert.throws(() => generator.repairBatch(kernel.exportState(), ids), { code: 'generator-intact' });
  kernel.apply(generator.runBatch(kernel.exportState(), ids));
  const resumed = loadKernel(checkpoint);
  for (let i = 0; i < 4; i++) resumed.apply(generator.runBatch(resumed.exportState(), ids));
  resumed.apply(generator.repairBatch(resumed.exportState(), ids));
  resumed.apply(generator.runBatch(resumed.exportState(), ids));
  assert.equal(resumed.stateHash(), kernel.stateHash());
});

test('partial repair charges exactly the missing condition and rejects conflicting structures', () => {
  const kernel = fixture();
  kernel.apply(generator.setupBatch(kernel.exportState(), ids));
  kernel.apply(generator.runBatch(kernel.exportState(), ids));
  assert.equal(generator.project(kernel.exportState(), ids).repairCost, 1);
  kernel.apply(generator.repairBatch(kernel.exportState(), ids));
  assert.equal(kernel.exportState().inventories.e1['spare-parts'], 9);
  const conflict = kernel.exportState();
  conflict.plant.structures.e2.wear = 2;
  assert.throws(() => generator.setupBatch(conflict, ids), { code: 'generator-conflict' });
});

test('rejects underfunded repair without changing state', () => {
  const kernel = fixture();
  kernel.apply(generator.setupBatch(kernel.exportState(), ids));
  kernel.apply(generator.runBatch(kernel.exportState(), ids));
  kernel.apply([{type:'consume',payload:{id:'e1',resource:'spare-parts',amount:10}}]);
  const before = kernel.stateHash();
  assert.throws(() => generator.repairBatch(kernel.exportState(), ids), {code:'insufficient-materials'});
  assert.equal(kernel.stateHash(), before);
});
