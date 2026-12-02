'use strict';

const test = require('node:test');
const assert = require('node:assert');

const {
  KernelError,
  SCHEMA_VERSION,
  createKernel,
  loadKernel,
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

function integrity(kernel, id) {
  return kernel.exportState().defense.integrity[id].value;
}

function balance(kernel, id, resource) {
  const slot = kernel.exportState().inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function dark(kernel, id, network) {
  const row = kernel.exportState().plant.status[id];
  return !row || row[network] !== true;
}

const YARD = [
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('define-alert', { name: 'watch', min: 0, max: 10, value: 2 }),
  cmd('arm-director', { level: 1, step: 2, ceiling: 5 }),
  cmd('open-integrity', { id: 'e2', max: 10 }),
];

test('defense tables start quiet and the tick does not strike', () => {
  assert.strictEqual(SCHEMA_VERSION, 8);
  const kernel = createKernel({ seed: 1 });
  assert.strictEqual(kernel.exportState().defense.director.armed, false);
  assert.deepStrictEqual(kernel.exportState().defense.waves, {});
  assert.strictEqual(kernel.exportState().defense.nextWaveSeq, 1);
  kernel.apply([
    cmd('create-entity', {}),
    cmd('open-integrity', { id: 'e1', max: 4 }),
    cmd('define-alert', { name: 'watch', min: 0, max: 3, value: 0 }),
    cmd('arm-wave', { name: 'probe', pressure: 2, alert: 'watch', targets: ['e1'] }),
    cmd('advance', { ticks: 4 }),
  ]);
  assert.strictEqual(kernel.exportState().defense.waves.w1.status, 'armed');
  assert.strictEqual(integrity(kernel, 'e1'), 4);
  assert.strictEqual(kernel.tick, 4);
});

test('a higher director level hits harder and the ceiling stops the climb', () => {
  const kernel = world(3, YARD);
  kernel.apply([cmd('arm-wave', {
    name: 'probe',
    pressure: 3,
    alert: 'watch',
    targets: ['e2'],
  })]);
  kernel.apply([cmd('strike-wave', { id: 'w1' })]);
  assert.strictEqual(integrity(kernel, 'e2'), 8);
  const struck = kernel.exportState().journal.filter((event) => event.type === 'wave-struck')[0];
  assert.strictEqual(struck.level, 1);
  assert.strictEqual(struck.alertValue, 2);
  assert.strictEqual(struck.mitigated, 2);
  assert.strictEqual(struck.targets[0].applied, 2);
  kernel.apply([cmd('escalate', {})]);
  assert.strictEqual(kernel.exportState().defense.director.level, 3);
  kernel.apply([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
    cmd('strike-wave', { id: 'w2' }),
  ]);
  assert.strictEqual(integrity(kernel, 'e2'), 4);
  kernel.apply([cmd('escalate', {})]);
  assert.strictEqual(kernel.exportState().defense.director.level, 5);
  assert.strictEqual(kernel.exportState().defense.director.ceiling, 5);
  assertUnchanged(kernel, () => kernel.apply([cmd('escalate', {})]), 'director-capped');
  kernel.apply([cmd('advance', { ticks: 2 })]);
  assert.strictEqual(integrity(kernel, 'e2'), 4);
  assert.strictEqual(kernel.exportState().defense.director.level, 5);

  const other = world(9, YARD.concat([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
    cmd('strike-wave', { id: 'w1' }),
  ]));
  assert.strictEqual(integrity(other, 'e2'), integrity(world(3, YARD.concat([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
    cmd('strike-wave', { id: 'w1' }),
  ])), 'e2'));
  assert.notStrictEqual(other.stateHash(), world(3, YARD.concat([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
    cmd('strike-wave', { id: 'w1' }),
  ])).stateHash());

  const loaded = loadKernel(world(3, YARD.concat([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
  ])).save());
  loaded.apply([cmd('strike-wave', { id: 'w1' })]);
  const direct = replay(3, [YARD.concat([
    cmd('arm-wave', { name: 'probe', pressure: 3, alert: 'watch', targets: ['e2'] }),
    cmd('strike-wave', { id: 'w1' }),
  ])]);
  assert.strictEqual(loaded.stateHash(), direct.stateHash());
});

test('sabotage breaks a link and repair spends stock', () => {
  const kernel = world(4, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'part', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'part', amount: 2 }),
    cmd('define-network', { name: 'power' }),
    cmd('supply', { id: 'e1', network: 'power' }),
    cmd('need-utility', { id: 'e2', network: 'power' }),
    cmd('connect', { network: 'power', from: 'e1', to: 'e2' }),
    cmd('open-integrity', { id: 'e2', max: 6 }),
  ]);
  assert.strictEqual(dark(kernel, 'e2', 'power'), false);
  kernel.apply([cmd('sabotage', {
    actor: 'e3',
    target: 'e2',
    amount: 2,
    network: 'power',
    from: 'e1',
    to: 'e2',
  })]);
  assert.strictEqual(integrity(kernel, 'e2'), 4);
  assert.strictEqual(dark(kernel, 'e2', 'power'), true);
  assert.strictEqual(kernel.exportState().defense.acts.a1.actor, 'e3');
  kernel.apply([cmd('repair', { id: 'e2', stock: 'e1', resource: 'part', amount: 1 })]);
  assert.strictEqual(integrity(kernel, 'e2'), 5);
  assert.strictEqual(balance(kernel, 'e1', 'part'), 1);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('repair', { id: 'e2', stock: 'e1', resource: 'part', amount: 5 }),
  ]), 'insufficient-stock');
  assert.strictEqual(integrity(kernel, 'e2'), 5);
  kernel.apply([cmd('inflict', { id: 'e2', amount: 100 })]);
  assert.strictEqual(integrity(kernel, 'e2'), 0);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('inflict', { id: 'e2', amount: 1 }),
  ]), 'integrity-down');
  kernel.apply([cmd('repair', { id: 'e2', stock: 'e1', resource: 'part', amount: 1 })]);
  assert.strictEqual(integrity(kernel, 'e2'), 1);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('sabotage', {
      actor: 'e3',
      target: 'e2',
      amount: 1,
      network: 'power',
      from: 'e1',
      to: 'e2',
    }),
  ]), 'already-broken');
  assert.strictEqual(integrity(kernel, 'e2'), 1);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e3' }),
  ]), 'entity-in-defense');
  kernel.apply([cmd('advance', { ticks: 1 })]);
  assert.strictEqual(integrity(kernel, 'e2'), 1);
  assert.strictEqual(dark(kernel, 'e2', 'power'), true);
});

test('defense commands reject a closed wave and a full target', () => {
  const kernel = world(6, [
    cmd('create-entity', {}),
    cmd('define-alert', { name: 'watch', min: 0, max: 4, value: 4 }),
    cmd('open-integrity', { id: 'e1', max: 3 }),
    cmd('arm-wave', { name: 'probe', pressure: 1, alert: 'watch', targets: ['e1'] }),
  ]);
  kernel.apply([cmd('strike-wave', { id: 'w1' })]);
  assert.strictEqual(integrity(kernel, 'e1'), 3);
  assert.strictEqual(kernel.exportState().defense.waves.w1.status, 'struck');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('strike-wave', { id: 'w1' }),
  ]), 'wave-closed');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('repair', { id: 'e1', stock: 'e1', resource: 'part', amount: 1 }),
  ]), 'integrity-full');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('define-alert', { name: 'watch', min: 0, max: 1, value: 0 }),
  ]), 'duplicate-alert');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('raise-alert', { name: 'watch', delta: 1 }),
  ]), 'out-of-bounds');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('escalate', {}),
  ]), 'director-unarmed');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-in-defense');
});
