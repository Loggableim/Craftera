'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  KernelError,
  SCHEMA_VERSION,
  createKernel,
  replay,
} = require('../simulation/kernel');

function expectCode(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof KernelError, `expected KernelError, got ${err && err.name}`);
    assert.strictEqual(err.code, code);
    return true;
  });
}

function assertUnchanged(kernel, fn, code) {
  const before = kernel.exportState();
  const hash = kernel.stateHash();
  expectCode(fn, code);
  assert.deepStrictEqual(kernel.exportState(), before);
  assert.strictEqual(kernel.stateHash(), hash);
}

function cmd(type, payload) {
  return { type, payload };
}

function world(seed, commands) {
  const kernel = createKernel({ seed });
  if (commands && commands.length > 0) kernel.apply(commands);
  return kernel;
}

function grain(kernel) {
  const slot = kernel.exportState().inventories.e1;
  if (!slot || !Object.hasOwn(slot, 'grain')) return 0;
  return slot.grain;
}

function dark(kernel, id, network) {
  const row = kernel.exportState().plant.status[id];
  return !row || row[network] !== true;
}

const BASE = [
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('define-resource', { name: 'grain', unit: 'count' }),
  cmd('define-resource', { name: 'part', unit: 'count' }),
  cmd('open-inventory', { id: 'e1' }),
  cmd('produce', { id: 'e1', resource: 'part', amount: 3 }),
  cmd('open-structure', {
    id: 'e4',
    work: 2,
    wear: 1,
    condition: 2,
    stock: 'e1',
    materials: [{ resource: 'part', amount: 1 }],
  }),
];

test('plant tables start empty and the tick does not build or route', () => {
  assert.strictEqual(SCHEMA_VERSION, 6);
  const kernel = createKernel({ seed: 1 });
  assert.deepStrictEqual(kernel.exportState().plant.structures, {});
  assert.deepStrictEqual(kernel.exportState().plant.links, {});
  kernel.apply([cmd('create-entity', {}), cmd('advance', { ticks: 4 })]);
  assert.deepStrictEqual(kernel.exportState().plant.status, {});
  assert.strictEqual(kernel.tick, 4);
});

test('construction spends materials and staffing gates a run', () => {
  const kernel = world(3, BASE);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('run-structure', { id: 'e4' }),
  ]), 'structure-not-ready');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('start-structure', { id: 'e4' }),
    cmd('start-structure', { id: 'e4' }),
  ]), 'structure-not-ready');
  assert.strictEqual(kernel.exportState().inventories.e1.part, 3);
  kernel.apply([cmd('start-structure', { id: 'e4' })]);
  assert.strictEqual(kernel.exportState().inventories.e1.part, 2);
  kernel.apply([cmd('work-structure', { id: 'e4', amount: 1 })]);
  assert.strictEqual(kernel.exportState().plant.structures.e4.status, 'building');
  kernel.apply([cmd('work-structure', { id: 'e4', amount: 5 })]);
  assert.strictEqual(kernel.exportState().plant.structures.e4.status, 'ready');
  assert.strictEqual(kernel.exportState().plant.structures.e4.workDone, 2);
  kernel.apply([
    cmd('finish-structure', { id: 'e4' }),
    cmd('open-post', { id: 'e4', slots: 1 }),
    cmd('set-output', { id: 'e4', resource: 'grain', amount: 3, stock: 'e1' }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('run-structure', { id: 'e4' }),
  ]), 'unstaffed');
  kernel.apply([cmd('seat', { post: 'e4', id: 'e5' })]);
  kernel.apply([cmd('run-structure', { id: 'e4' })]);
  assert.strictEqual(grain(kernel), 3);
  assert.strictEqual(kernel.exportState().plant.structures.e4.condition, 1);
  kernel.apply([cmd('lock-post', { post: 'e4', id: 'e5' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('unseat', { post: 'e4', id: 'e5' }),
  ]), 'post-locked');
  kernel.apply([
    cmd('unlock-post', { post: 'e4', id: 'e5' }),
    cmd('unseat', { post: 'e4', id: 'e5' }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('run-structure', { id: 'e4' }),
  ]), 'unstaffed');
  assert.strictEqual(grain(kernel), 3);
});

test('a broken link cascades and a second path keeps the consumer live', () => {
  const kernel = world(8, BASE.concat([
    cmd('start-structure', { id: 'e4' }),
    cmd('work-structure', { id: 'e4', amount: 2 }),
    cmd('finish-structure', { id: 'e4' }),
    cmd('open-post', { id: 'e4', slots: 1 }),
    cmd('seat', { post: 'e4', id: 'e5' }),
    cmd('set-output', { id: 'e4', resource: 'grain', amount: 3, stock: 'e1' }),
    cmd('define-network', { name: 'power' }),
    cmd('define-network', { name: 'flow' }),
    cmd('supply', { id: 'e2', network: 'power' }),
    cmd('need-utility', { id: 'e3', network: 'power' }),
    cmd('supply', { id: 'e3', network: 'flow' }),
    cmd('need-utility', { id: 'e4', network: 'flow' }),
    cmd('connect', { network: 'power', from: 'e2', to: 'e3' }),
    cmd('connect', { network: 'flow', from: 'e3', to: 'e4' }),
  ]));
  assert.strictEqual(dark(kernel, 'e4', 'flow'), false);
  kernel.apply([cmd('run-structure', { id: 'e4' })]);
  assert.strictEqual(grain(kernel), 3);
  const before = grain(kernel);
  kernel.apply([cmd('break-link', { network: 'power', from: 'e2', to: 'e3' })]);
  assert.strictEqual(dark(kernel, 'e3', 'power'), true);
  assert.strictEqual(dark(kernel, 'e4', 'flow'), true);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('run-structure', { id: 'e4' }),
  ]), 'utility-dark');
  assert.strictEqual(grain(kernel), before);
  kernel.apply([
    cmd('connect', { network: 'power', from: 'e2', to: 'e6' }),
    cmd('connect', { network: 'power', from: 'e6', to: 'e3' }),
  ]);
  assert.strictEqual(dark(kernel, 'e3', 'power'), false);
  assert.strictEqual(dark(kernel, 'e4', 'flow'), false);
  kernel.apply([cmd('run-structure', { id: 'e4' })]);
  assert.strictEqual(grain(kernel), 6);
  assert.strictEqual(kernel.exportState().plant.structures.e4.condition, 0);
  assert.strictEqual(kernel.exportState().plant.structures.e4.status, 'down');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('run-structure', { id: 'e4' }),
  ]), 'structure-down');
  kernel.apply([cmd('maintain-structure', {
    id: 'e4',
    stock: 'e1',
    resource: 'part',
    amount: 1,
  })]);
  assert.strictEqual(kernel.exportState().plant.structures.e4.status, 'up');
  assert.strictEqual(kernel.exportState().plant.structures.e4.condition, 1);
  kernel.apply([cmd('advance', { ticks: 2 })]);
  assert.strictEqual(dark(kernel, 'e4', 'flow'), false);
  assert.strictEqual(kernel.exportState().plant.structures.e4.condition, 1);

  const again = replay(8, [BASE.concat([
    cmd('start-structure', { id: 'e4' }),
    cmd('work-structure', { id: 'e4', amount: 2 }),
    cmd('finish-structure', { id: 'e4' }),
    cmd('open-post', { id: 'e4', slots: 1 }),
    cmd('seat', { post: 'e4', id: 'e5' }),
    cmd('set-output', { id: 'e4', resource: 'grain', amount: 3, stock: 'e1' }),
    cmd('define-network', { name: 'power' }),
    cmd('define-network', { name: 'flow' }),
    cmd('supply', { id: 'e2', network: 'power' }),
    cmd('need-utility', { id: 'e3', network: 'power' }),
    cmd('supply', { id: 'e3', network: 'flow' }),
    cmd('need-utility', { id: 'e4', network: 'flow' }),
    cmd('connect', { network: 'power', from: 'e2', to: 'e3' }),
    cmd('connect', { network: 'flow', from: 'e3', to: 'e4' }),
    cmd('run-structure', { id: 'e4' }),
    cmd('break-link', { network: 'power', from: 'e2', to: 'e3' }),
    cmd('connect', { network: 'power', from: 'e2', to: 'e6' }),
    cmd('connect', { network: 'power', from: 'e6', to: 'e3' }),
    cmd('run-structure', { id: 'e4' }),
    cmd('maintain-structure', { id: 'e4', stock: 'e1', resource: 'part', amount: 1 }),
    cmd('advance', { ticks: 2 }),
  ])]);
  assert.strictEqual(again.stateHash(), kernel.stateHash());
});

test('plant commands reject bad references and block removal', () => {
  const kernel = world(4, BASE.concat([
    cmd('define-network', { name: 'power' }),
    cmd('connect', { network: 'power', from: 'e2', to: 'e3' }),
  ]));
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e4' }),
  ]), 'entity-in-plant');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e2' }),
  ]), 'entity-in-plant');
  const cases = [
    [cmd('connect', { network: 'power', from: 'e2', to: 'e2' }), 'same-entity'],
    [cmd('connect', { network: 'power', from: 'e2', to: 'e3' }), 'duplicate-link'],
    [cmd('break-link', { network: 'power', from: 'e3', to: 'e2' }), 'unknown-link'],
    [cmd('supply', { id: 'e9', network: 'power' }), 'unknown-entity'],
    [cmd('need-utility', { id: 'e4', network: 'flow' }), 'unknown-network'],
    [cmd('open-structure', {
      id: 'e4',
      work: 1,
      wear: 1,
      condition: 1,
      stock: 'e1',
      materials: [{ resource: 'part', amount: 1 }],
    }), 'duplicate-structure'],
  ];
  for (const [command, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
});
