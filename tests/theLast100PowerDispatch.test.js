'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createKernel, loadKernel } = require('../simulation/kernel');
const generator = require('../games/the-last-100/host/sidecar/generator');
const { planPowerDispatch } = require('../games/the-last-100/host/sidecar/powerDispatch');

const ids = { deviceId: 'e2', stockId: 'e1' };

function fixture({ installed = true, fuel = 2, power = 0, assigned = true } = {}) {
  const kernel = createKernel({ seed: 11 });
  const commands = [
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: {} },
    { type: 'create-entity', payload: { components: { job: assigned ? 'job.operate-generator' : null } } },
    { type: 'begin-life', payload: { id: 'e3', age: 25, lifespan: 90 } },
    { type: 'open-inventory', payload: { id: ids.stockId } },
  ];
  for (const [resource, amount] of Object.entries({ power, fuel, 'spare-parts': 10 })) {
    commands.push({ type: 'define-resource', payload: { name: resource, unit: 'count' } });
    if (amount > 0) commands.push({ type: 'produce', payload: { id: ids.stockId, resource, amount } });
  }
  kernel.apply(commands);
  if (installed) kernel.apply(generator.setupBatch(kernel.exportState(), ids));
  return kernel;
}

function plan(kernel, powerDemand = 36) {
  return planPowerDispatch(kernel.exportState(), { ...ids, powerDemand });
}

test('a short reserve triggers one real fueled Plant run and restores the manual output', () => {
  const kernel = fixture({ power: 35 });
  const before = kernel.stateHash();
  const result = plan(kernel);
  assert.equal(kernel.stateHash(), before);
  assert.deepEqual(result.projection, {
    ready: true, reason: null, workerId: 'e3', powerDemand: 36, powerReserve: 35,
    potentialPower: 42, fuelCost: 1, wear: 1,
  });
  assert.ok(Object.isFrozen(result.commands));
  const events = kernel.apply(result.commands);
  const state = kernel.exportState();
  assert.equal(state.inventories.e1.power, 77);
  assert.equal(state.inventories.e1.fuel, 1);
  assert.equal(generator.project(state, ids).condition, 3);
  assert.equal(generator.project(state, ids).output, 1);
  assert.ok(events.some((item) => item.type === 'structure-ran' && item.amount === 42 && item.wear === 1));
  assert.equal(state.lives.e3.age, 25);
  kernel.apply(generator.runBatch(state, ids));
  assert.equal(kernel.exportState().inventories.e1.power, 78);
  assert.equal(kernel.exportState().inventories.e1.fuel, 1);
});

test('missing fuel, absent or dead operator, and existing full reserve do not mutate', () => {
  const dead = fixture();
  dead.apply([{ type: 'end-life', payload: { id: 'e3', cause: 'test' } }]);
  for (const [kernel, demand, reason] of [
    [fixture({ installed: false }), 36, 'generator-missing'],
    [fixture({ fuel: 0 }), 36, 'insufficient-fuel'],
    [fixture({ assigned: false }), 36, 'operator-unavailable'],
    [dead, 36, 'operator-unavailable'],
    [fixture({ power: 36 }), 36, 'reserve-sufficient'],
    [fixture(), 0, 'no-demand'],
  ]) {
    const hash = kernel.stateHash();
    const result = plan(kernel, demand);
    assert.deepEqual(result.commands, []);
    assert.equal(result.projection.ready, false);
    assert.equal(result.projection.reason, reason);
    assert.equal(kernel.stateHash(), hash);
  }
  assert.throws(() => plan(fixture(), -1), { code: 'invalid-power-demand' });
});

test('the Plant post and utility rules block dispatch before consuming fuel', () => {
  const post = fixture();
  post.apply([{ type: 'open-post', payload: { id: ids.deviceId, slots: 2 } }]);
  assert.equal(plan(post).projection.reason, 'operator-not-seated');
  post.apply([{ type: 'seat', payload: { id: 'e3', post: ids.deviceId } }]);
  assert.equal(plan(post).projection.ready, true);
  post.apply([
    { type: 'create-entity', payload: {} },
    { type: 'begin-life', payload: { id: 'e4', age: 25, lifespan: 90 } },
    { type: 'seat', payload: { id: 'e4', post: ids.deviceId } },
    { type: 'end-life', payload: { id: 'e4', cause: 'test' } },
  ]);
  assert.equal(plan(post).projection.reason, 'post-holder-dead');
  const dark = fixture();
  dark.apply([
    { type: 'define-network', payload: { name: 'cooling' } },
    { type: 'need-utility', payload: { id: ids.deviceId, network: 'cooling' } },
  ]);
  assert.equal(plan(dark).projection.reason, 'utility-dark');
  assert.equal(dark.exportState().inventories.e1.fuel, 2);
});

test('legacy saves and a failing final fueled run replay identically and repair remains compatible', () => {
  const kernel = fixture();
  for (let count = 0; count < 3; count += 1) {
    kernel.apply(generator.runBatch(kernel.exportState(), ids));
  }
  const checkpoint = kernel.save();
  const first = plan(kernel);
  kernel.apply(first.commands);
  const state = kernel.exportState();
  assert.equal(generator.project(state, ids).condition, 0);
  assert.equal(generator.project(state, ids).output, 1);
  assert.equal(plan(kernel, 80).projection.reason, 'generator-down');
  const restored = loadKernel(checkpoint);
  assert.deepEqual(plan(restored), first);
  restored.apply(plan(restored).commands);
  assert.equal(restored.stateHash(), kernel.stateHash());
  restored.apply(generator.repairBatch(restored.exportState(), ids));
  assert.equal(generator.project(restored.exportState(), ids).condition, 4);
  assert.equal(restored.exportState().inventories.e1['spare-parts'], 6);
});

test('a stale dispatch batch cannot spend fuel or change output when the Plant run fails', () => {
  const kernel = fixture();
  kernel.apply([
    { type: 'open-post', payload: { id: ids.deviceId, slots: 1 } },
    { type: 'seat', payload: { id: 'e3', post: ids.deviceId } },
  ]);
  const result = plan(kernel);
  assert.equal(result.projection.ready, true);
  kernel.apply([{ type: 'end-life', payload: { id: 'e3', cause: 'test' } }]);
  const before = kernel.stateHash();
  assert.throws(() => kernel.apply(result.commands), { code: 'dead' });
  assert.equal(kernel.stateHash(), before);
  assert.equal(kernel.exportState().inventories.e1.fuel, 2);
  assert.equal(generator.project(kernel.exportState(), ids).output, 1);
});
