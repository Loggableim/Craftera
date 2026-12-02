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

function balance(kernel, id, resource) {
  const slot = kernel.exportState().inventories[id];
  if (!slot || !Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function ofType(kernel, type) {
  return kernel.exportState().journal.filter((event) => event.type === type);
}

const MARKET = [
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('create-entity', {}),
  cmd('define-resource', { name: 'coin', unit: 'count' }),
  cmd('define-resource', { name: 'grain', unit: 'count' }),
  cmd('open-inventory', { id: 'e1' }),
  cmd('open-inventory', { id: 'e2' }),
  cmd('produce', { id: 'e1', resource: 'coin', amount: 5 }),
  cmd('produce', { id: 'e2', resource: 'grain', amount: 4 }),
  cmd('define-trust', { name: 'standing', min: 0, max: 10 }),
  cmd('open-trust', { from: 'e1', to: 'e2', name: 'standing', value: 5 }),
];

test('exchange tables start empty and the tick does not recruit or settle', () => {
  assert.strictEqual(SCHEMA_VERSION, 8);
  const kernel = createKernel({ seed: 1 });
  assert.deepStrictEqual(kernel.exportState().exchange.deals, {});
  assert.deepStrictEqual(kernel.exportState().exchange.factions, {});
  assert.strictEqual(kernel.exportState().exchange.nextDealSeq, 1);
  kernel.apply([cmd('create-entity', {}), cmd('advance', { ticks: 3 })]);
  assert.deepStrictEqual(kernel.exportState().exchange.arrivals, {});
  assert.deepStrictEqual(kernel.exportState().exchange.trust, {});
  assert.strictEqual(kernel.tick, 3);
});

test('a faction treasury pays to enlist and a short fee rolls back', () => {
  const kernel = world(2, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'coin', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('open-inventory', { id: 'e3' }),
    cmd('produce', { id: 'e1', resource: 'coin', amount: 5 }),
    cmd('found-faction', { id: 'e1', treasury: 'e1', capacity: 2 }),
  ]);
  kernel.apply([cmd('enlist', { faction: 'e1', id: 'e2', resource: 'coin', amount: 2 })]);
  assert.strictEqual(balance(kernel, 'e1', 'coin'), 3);
  assert.strictEqual(balance(kernel, 'e2', 'coin'), 2);
  assert.deepStrictEqual(kernel.exportState().exchange.factions.e1.members, ['e2']);
  kernel.apply([cmd('enlist', { faction: 'e1', id: 'e3' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('enlist', { faction: 'e1', id: 'e4' }),
  ]), 'faction-full');
  kernel.apply([cmd('collect', { faction: 'e1', id: 'e2', resource: 'coin', amount: 1 })]);
  assert.strictEqual(balance(kernel, 'e1', 'coin'), 4);
  assert.strictEqual(balance(kernel, 'e2', 'coin'), 1);
  kernel.apply([cmd('disburse', { faction: 'e1', id: 'e3', resource: 'coin', amount: 1 })]);
  assert.strictEqual(balance(kernel, 'e3', 'coin'), 1);
  kernel.apply([cmd('dismiss', { faction: 'e1', id: 'e3' })]);
  assert.deepStrictEqual(kernel.exportState().exchange.factions.e1.members, ['e2']);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-in-exchange');
  kernel.apply([cmd('advance', { ticks: 2 })]);
  assert.deepStrictEqual(kernel.exportState().exchange.factions.e1.members, ['e2']);

  const poor = world(2, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'coin', unit: 'count' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'coin', amount: 1 }),
    cmd('found-faction', { id: 'e1', treasury: 'e1', capacity: 2 }),
  ]);
  assertUnchanged(poor, () => poor.apply([
    cmd('enlist', { faction: 'e1', id: 'e2', resource: 'coin', amount: 5 }),
  ]), 'insufficient-stock');
  assert.deepStrictEqual(poor.exportState().exchange.factions.e1.members, []);
});

test('honest delivery raises trust and a withheld bundle lowers it', () => {
  const kernel = world(5, MARKET);
  kernel.apply([cmd('propose-deal', {
    payer: 'e1',
    seller: 'e2',
    payStock: 'e1',
    deliverStock: 'e2',
    pay: [{ resource: 'coin', amount: 2 }],
    deliver: [{ resource: 'grain', amount: 3 }],
    intention: 'straight',
    delivers: true,
    trustName: 'standing',
    trustFrom: 'e1',
    trustTo: 'e2',
    deliverStep: 1,
    withholdStep: -2,
  })]);
  const proposed = ofType(kernel, 'deal-proposed')[0];
  assert.strictEqual(Object.hasOwn(proposed, 'intention'), false);
  assert.strictEqual(Object.hasOwn(proposed, 'delivers'), false);
  assert.strictEqual(kernel.exportState().exchange.deals.d1.intention, 'straight');
  assert.strictEqual(kernel.exportState().exchange.deals.d1.delivers, true);
  kernel.apply([cmd('settle-deal', { id: 'd1' })]);
  assert.strictEqual(balance(kernel, 'e1', 'coin'), 3);
  assert.strictEqual(balance(kernel, 'e2', 'coin'), 2);
  assert.strictEqual(balance(kernel, 'e1', 'grain'), 3);
  assert.strictEqual(balance(kernel, 'e2', 'grain'), 1);
  assert.strictEqual(kernel.exportState().exchange.trust.e1.standing.e2, 6);
  const settled = ofType(kernel, 'deal-settled')[0];
  assert.strictEqual(settled.delivered, true);
  assert.strictEqual(Object.hasOwn(settled, 'intention'), false);

  kernel.apply([cmd('propose-deal', {
    payer: 'e1',
    seller: 'e2',
    payStock: 'e1',
    deliverStock: 'e2',
    pay: [{ resource: 'coin', amount: 2 }],
    deliver: [{ resource: 'grain', amount: 1 }],
    intention: 'covert',
    delivers: false,
    trustName: 'standing',
    trustFrom: 'e1',
    trustTo: 'e2',
    deliverStep: 1,
    withholdStep: -2,
  })]);
  const beforeGrain = balance(kernel, 'e1', 'grain');
  kernel.apply([cmd('settle-deal', { id: 'd2' })]);
  assert.strictEqual(balance(kernel, 'e1', 'coin'), 1);
  assert.strictEqual(balance(kernel, 'e2', 'coin'), 4);
  assert.strictEqual(balance(kernel, 'e1', 'grain'), beforeGrain);
  assert.strictEqual(balance(kernel, 'e2', 'grain'), 1);
  assert.strictEqual(kernel.exportState().exchange.trust.e1.standing.e2, 4);
  assert.strictEqual(Object.hasOwn(ofType(kernel, 'deal-settled')[1], 'intention'), false);
  kernel.apply([cmd('reveal-deal', { id: 'd2' })]);
  assert.strictEqual(ofType(kernel, 'deal-revealed')[0].intention, 'covert');
  assert.strictEqual(ofType(kernel, 'deal-revealed')[0].delivers, false);
  kernel.apply([cmd('advance', { ticks: 1 })]);
  assert.strictEqual(kernel.exportState().exchange.trust.e1.standing.e2, 4);

  const hiddenA = world(5, MARKET.concat([cmd('propose-deal', {
    payer: 'e1',
    seller: 'e2',
    payStock: 'e1',
    deliverStock: 'e2',
    pay: [{ resource: 'coin', amount: 1 }],
    deliver: [{ resource: 'grain', amount: 1 }],
    intention: 'straight',
    delivers: false,
  })]));
  const hiddenB = world(5, MARKET.concat([cmd('propose-deal', {
    payer: 'e1',
    seller: 'e2',
    payStock: 'e1',
    deliverStock: 'e2',
    pay: [{ resource: 'coin', amount: 1 }],
    deliver: [{ resource: 'grain', amount: 1 }],
    intention: 'covert',
    delivers: false,
  })]));
  assert.deepStrictEqual(ofType(hiddenA, 'deal-proposed'), ofType(hiddenB, 'deal-proposed'));
  assert.notStrictEqual(hiddenA.stateHash(), hiddenB.stateHash());

  const low = world(5, MARKET.concat([
    cmd('change-trust', { from: 'e1', to: 'e2', name: 'standing', delta: -5 }),
    cmd('propose-deal', {
      payer: 'e1',
      seller: 'e2',
      payStock: 'e1',
      deliverStock: 'e2',
      pay: [{ resource: 'coin', amount: 1 }],
      deliver: [{ resource: 'grain', amount: 1 }],
      intention: 'covert',
      delivers: false,
      trustName: 'standing',
      trustFrom: 'e1',
      trustTo: 'e2',
      deliverStep: 1,
      withholdStep: -1,
    }),
  ]));
  assert.strictEqual(low.exportState().exchange.trust.e1.standing.e2, 0);
  assertUnchanged(low, () => low.apply([
    cmd('settle-deal', { id: 'd1' }),
  ]), 'out-of-bounds');
  assert.strictEqual(low.exportState().exchange.deals.d1.status, 'open');
  assert.strictEqual(balance(low, 'e1', 'coin'), 5);
});

test('an arrival keeps its intention hidden until reveal', () => {
  const kernel = world(9, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('record-arrival', { id: 'e2', gate: 'e1', face: 'visitor', intention: 'motive' }),
  ]);
  const recorded = ofType(kernel, 'arrival-recorded')[0];
  assert.strictEqual(recorded.face, 'visitor');
  assert.strictEqual(Object.hasOwn(recorded, 'intention'), false);
  assert.strictEqual(kernel.exportState().exchange.arrivals.e2.intention, 'motive');
  kernel.apply([cmd('admit', { id: 'e2' })]);
  assert.strictEqual(Object.hasOwn(ofType(kernel, 'arrival-admitted')[0], 'intention'), false);
  assert.strictEqual(kernel.exportState().exchange.arrivals.e2.status, 'admitted');
  kernel.apply([cmd('reveal-arrival', { id: 'e2' })]);
  assert.strictEqual(ofType(kernel, 'arrival-revealed')[0].intention, 'motive');
  kernel.apply([
    cmd('record-arrival', { id: 'e3', gate: 'e1', face: 'visitor', intention: 'other' }),
    cmd('deny', { id: 'e3' }),
  ]);
  assert.strictEqual(kernel.exportState().exchange.arrivals.e3.status, 'denied');
  assert.strictEqual(Object.hasOwn(ofType(kernel, 'arrival-denied')[0], 'intention'), false);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('admit', { id: 'e3' }),
  ]), 'arrival-closed');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-in-exchange');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e2' }),
  ]), 'entity-in-exchange');

  const open = world(4, MARKET.concat([cmd('propose-deal', {
    payer: 'e1',
    seller: 'e2',
    payStock: 'e1',
    deliverStock: 'e2',
    pay: [{ resource: 'coin', amount: 2 }],
    deliver: [{ resource: 'grain', amount: 1 }],
    intention: 'covert',
    delivers: false,
  })]));
  const loaded = loadKernel(open.save());
  assert.strictEqual(loaded.exportState().exchange.deals.d1.intention, 'covert');
  assert.strictEqual(Object.hasOwn(ofType(loaded, 'deal-proposed')[0], 'intention'), false);
  loaded.apply([cmd('settle-deal', { id: 'd1' })]);
  const direct = replay(4, [MARKET.concat([
    cmd('propose-deal', {
      payer: 'e1',
      seller: 'e2',
      payStock: 'e1',
      deliverStock: 'e2',
      pay: [{ resource: 'coin', amount: 2 }],
      deliver: [{ resource: 'grain', amount: 1 }],
      intention: 'covert',
      delivers: false,
    }),
    cmd('settle-deal', { id: 'd1' }),
  ])]);
  assert.strictEqual(loaded.stateHash(), direct.stateHash());
  assert.strictEqual(balance(loaded, 'e2', 'coin'), 2);
  assert.strictEqual(balance(loaded, 'e1', 'grain'), 0);
});
