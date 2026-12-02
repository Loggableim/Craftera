'use strict';

const test = require('node:test');
const assert = require('node:assert');

const contract = require('../simulation/contract.js');
const {
  COMMAND_TYPES,
  KernelError,
  SCHEMA_VERSION,
  STATE_FIELDS,
  canonicalJson,
  createKernel,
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
  assert.strictEqual(kernel.tick, before.tick);
}

function cmd(type, payload) {
  return { type, payload };
}

function world(seed, commands) {
  const kernel = createKernel({ seed });
  if (commands && commands.length > 0) kernel.apply(commands);
  return kernel;
}

function sameData(actual, expected) {
  assert.strictEqual(canonicalJson(actual), canonicalJson(expected));
}

function assertAccounts(state) {
  for (const name of Object.keys(state.resources)) {
    assert.deepStrictEqual(Object.keys(state.resources[name]), ['unit']);
    assert.match(name, /^[A-Za-z][A-Za-z0-9_-]{0,63}$/);
    assert.match(state.resources[name].unit, /^[A-Za-z][A-Za-z0-9_-]{0,63}$/);
  }
  for (const id of Object.keys(state.inventories)) {
    assert.ok(Object.hasOwn(state.entities, id), id);
    const slot = state.inventories[id];
    for (const name of Object.keys(slot)) {
      const amount = slot[name];
      assert.ok(Object.hasOwn(state.resources, name), name);
      assert.ok(Number.isSafeInteger(amount) && amount > 0, `${id} ${name} ${amount}`);
    }
  }
  for (const id of Object.keys(state.needs)) {
    assert.ok(Object.hasOwn(state.entities, id), id);
    const names = Object.keys(state.needs[id]);
    assert.ok(names.length > 0);
    for (const name of names) {
      const record = state.needs[id][name];
      assert.ok(Number.isSafeInteger(record.min));
      assert.ok(Number.isSafeInteger(record.max));
      assert.ok(Number.isSafeInteger(record.value));
      assert.ok(record.min <= record.value && record.value <= record.max);
    }
  }
  for (const id of Object.keys(state.health)) {
    assert.ok(Object.hasOwn(state.entities, id), id);
    const record = state.health[id];
    assert.ok(Number.isSafeInteger(record.min));
    assert.ok(Number.isSafeInteger(record.max));
    assert.ok(Number.isSafeInteger(record.value));
    assert.ok(record.min <= record.value && record.value <= record.max);
  }
}

function fold(journal) {
  const resources = {};
  const inventories = {};
  const needs = {};
  const health = {};
  for (const event of journal) {
    if (event.type === 'resource-defined') {
      resources[event.resource] = { unit: event.unit };
    } else if (event.type === 'inventory-opened') {
      inventories[event.entityId] = {};
    } else if (event.type === 'inventory-closed') {
      delete inventories[event.entityId];
    } else if (event.type === 'resource-produced') {
      const slot = inventories[event.entityId];
      const next = (slot[event.resource] || 0) + event.amount;
      assert.strictEqual(next, event.balance);
      assert.strictEqual(resources[event.resource].unit, event.unit);
      slot[event.resource] = next;
    } else if (event.type === 'resource-consumed') {
      const slot = inventories[event.entityId];
      const next = slot[event.resource] - event.amount;
      assert.strictEqual(next, event.balance);
      assert.ok(next >= 0);
      assert.strictEqual(resources[event.resource].unit, event.unit);
      if (next === 0) delete slot[event.resource];
      else slot[event.resource] = next;
    } else if (event.type === 'resource-transferred') {
      const source = inventories[event.from];
      const dest = inventories[event.to];
      const fromBalance = source[event.resource] - event.amount;
      const toBalance = (dest[event.resource] || 0) + event.amount;
      assert.strictEqual(fromBalance, event.fromBalance);
      assert.strictEqual(toBalance, event.toBalance);
      assert.ok(fromBalance >= 0);
      assert.strictEqual(resources[event.resource].unit, event.unit);
      if (fromBalance === 0) delete source[event.resource];
      else source[event.resource] = fromBalance;
      dest[event.resource] = toBalance;
    } else if (event.type === 'need-opened') {
      if (!Object.hasOwn(needs, event.entityId)) needs[event.entityId] = {};
      needs[event.entityId][event.name] = { min: event.min, max: event.max, value: event.value };
    } else if (event.type === 'need-changed') {
      const record = needs[event.entityId][event.name];
      assert.strictEqual(record.value, event.previous);
      assert.ok(event.value >= event.min && event.value <= event.max);
      record.value = event.value;
    } else if (event.type === 'need-closed') {
      delete needs[event.entityId][event.name];
      if (Object.keys(needs[event.entityId]).length === 0) delete needs[event.entityId];
    } else if (event.type === 'health-opened') {
      health[event.entityId] = { min: event.min, max: event.max, value: event.value };
    } else if (event.type === 'health-changed') {
      assert.strictEqual(health[event.entityId].value, event.previous);
      assert.ok(event.value >= event.min && event.value <= event.max);
      health[event.entityId] = { min: event.min, max: event.max, value: event.value };
    } else if (event.type === 'health-closed') {
      delete health[event.entityId];
    }
  }
  return { resources, inventories, needs, health };
}

function ledgerScript() {
  return [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('define-resource', { name: 'water', unit: 'volume' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 5 }),
    cmd('produce', { id: 'e1', resource: 'water', amount: 2 }),
    cmd('transfer', { from: 'e1', to: 'e2', resource: 'grain', amount: 3 }),
    cmd('consume', { id: 'e2', resource: 'grain', amount: 1 }),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 4 }),
    cmd('change-need', { id: 'e1', name: 'rest', delta: 2 }),
    cmd('open-health', { id: 'e1', min: 0, max: 20, value: 20 }),
    cmd('change-health', { id: 'e1', delta: -3 }),
  ];
}

function prepared() {
  return world(70, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('define-resource', { name: 'water', unit: 'volume' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 5 }),
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 5 }),
    cmd('open-health', { id: 'e1', min: 0, max: 10, value: 10 }),
  ]);
}

test('accounting tables start empty', () => {
  assert.strictEqual(SCHEMA_VERSION, 7);
  assert.strictEqual(contract.SCHEMA_VERSION, 1);
  const kernel = createKernel({ seed: 1 });
  const state = kernel.exportState();
  assert.strictEqual(state.schemaVersion, 7);
  assert.deepStrictEqual(Object.keys(state).sort(), [...STATE_FIELDS].sort());
  assert.deepStrictEqual(state.resources, {});
  assert.deepStrictEqual(state.inventories, {});
  assert.deepStrictEqual(state.needs, {});
  assert.deepStrictEqual(state.health, {});
  kernel.apply([
    cmd('create-entity', {}),
    cmd('advance', { ticks: 2 }),
    cmd('draw-random', { count: 1 }),
  ]);
  const after = kernel.exportState();
  assert.deepStrictEqual(Object.keys(after).sort(), [...STATE_FIELDS].sort());
  assert.deepStrictEqual(after.resources, {});
  assert.deepStrictEqual(after.inventories, {});
  assert.deepStrictEqual(after.needs, {});
  assert.deepStrictEqual(after.health, {});
  assert.deepStrictEqual(after.skills, {});
  assert.deepStrictEqual(after.proficiency, {});
  assert.deepStrictEqual(after.records, {});
  assert.strictEqual(after.nextRecordSeq, 1);
  assert.strictEqual(after.tick, 2);
  assert.strictEqual(after.journal[2].type, 'random-drawn');
  for (const type of [
    'define-resource',
    'open-inventory',
    'close-inventory',
    'produce',
    'consume',
    'transfer',
    'open-need',
    'change-need',
    'close-need',
    'open-health',
    'change-health',
    'close-health',
  ]) {
    assert.ok(COMMAND_TYPES.includes(type), type);
  }
});

test('journal replay rebuilds stock, needs, and health', () => {
  const script = ledgerScript();
  const batch = world(30, script);
  const stepped = createKernel({ seed: 30 });
  for (const command of script) stepped.apply([command]);
  assert.strictEqual(batch.stateHash(), stepped.stateHash());
  assert.deepStrictEqual(batch.exportState(), stepped.exportState());
  assert.strictEqual(canonicalJson(batch.exportState()), canonicalJson(stepped.exportState()));

  const state = batch.exportState();
  assert.deepStrictEqual(Object.keys(state).sort(), [...STATE_FIELDS].sort());
  assert.strictEqual(state.tick, 0);
  assert.deepStrictEqual(state.journal.map((event) => event.type), [
    'entity-created',
    'entity-created',
    'resource-defined',
    'resource-defined',
    'inventory-opened',
    'inventory-opened',
    'resource-produced',
    'resource-produced',
    'resource-transferred',
    'resource-consumed',
    'need-opened',
    'need-changed',
    'health-opened',
    'health-changed',
  ]);
  assert.strictEqual(state.journal[6].unit, 'mass');
  assert.strictEqual(state.journal[6].amount, 5);
  assert.strictEqual(state.journal[6].balance, 5);
  assert.strictEqual(state.journal[7].resource, 'water');
  assert.strictEqual(state.journal[7].unit, 'volume');
  assert.strictEqual(state.journal[8].fromBalance, 2);
  assert.strictEqual(state.journal[8].toBalance, 3);
  assert.strictEqual(state.journal[9].entityId, 'e2');
  assert.strictEqual(state.journal[9].balance, 2);
  assert.strictEqual(state.journal[11].previous, 4);
  assert.strictEqual(state.journal[11].value, 6);
  assert.strictEqual(state.journal[13].previous, 20);
  assert.strictEqual(state.journal[13].value, 17);
  assert.strictEqual(state.journal[13].delta, -3);
  for (let i = 0; i < state.journal.length; i += 1) {
    assert.strictEqual(state.journal[i].seq, i + 1);
    assert.strictEqual(state.journal[i].tick, 0);
  }

  sameData(state.resources, {
    grain: { unit: 'mass' },
    water: { unit: 'volume' },
  });
  sameData(state.inventories, {
    e1: { grain: 2, water: 2 },
    e2: { grain: 2 },
  });
  sameData(state.needs, {
    e1: { rest: { min: 0, max: 10, value: 6 } },
  });
  sameData(state.health, {
    e1: { min: 0, max: 20, value: 17 },
  });
  const folded = fold(state.journal);
  sameData(folded.resources, state.resources);
  sameData(folded.inventories, state.inventories);
  sameData(folded.needs, state.needs);
  sameData(folded.health, state.health);
  assertAccounts(state);

  const snap = batch.snapshot();
  assert.strictEqual(snap.stateHash, batch.stateHash());
  snap.state.inventories.e1.grain = 0;
  snap.state.needs.e1.rest.value = 0;
  snap.state.health.e1.value = 0;
  snap.events.push({ type: 'forged' });
  assert.strictEqual(batch.exportState().inventories.e1.grain, 2);
  assert.strictEqual(batch.exportState().needs.e1.rest.value, 6);
  assert.strictEqual(batch.exportState().health.e1.value, 17);
  assert.strictEqual(batch.stateHash(), snap.stateHash);

  const held = {
    resources: batch.exportState().resources,
    inventories: batch.exportState().inventories,
    needs: batch.exportState().needs,
    health: batch.exportState().health,
    rng: batch.exportState().rng,
  };
  batch.apply([cmd('advance', { ticks: 5 })]);
  assert.strictEqual(batch.tick, 5);
  sameData(batch.exportState().resources, held.resources);
  sameData(batch.exportState().inventories, held.inventories);
  sameData(batch.exportState().needs, held.needs);
  sameData(batch.exportState().health, held.health);
  assert.deepStrictEqual(batch.exportState().rng, held.rng);
  assert.strictEqual(batch.exportState().journal.at(-1).type, 'tick-advanced');
  assert.strictEqual(batch.exportState().journal.at(-1).tick, 0);
  assert.strictEqual(batch.exportState().journal.at(-1).nextTick, 5);

  const replay = world(30, script.concat([cmd('advance', { ticks: 5 })]));
  assert.strictEqual(replay.stateHash(), batch.stateHash());
  assert.deepStrictEqual(replay.exportState(), batch.exportState());

  const drawn = batch.exportState().inventories;
  batch.apply([cmd('draw-random', { count: 2 })]);
  sameData(batch.exportState().inventories, drawn);
  sameData(batch.exportState().needs, held.needs);
  sameData(batch.exportState().health, held.health);
  assert.notDeepStrictEqual(batch.exportState().rng, held.rng);

  function stocked(seed) {
    return world(seed, [
      cmd('create-entity', {}),
      cmd('define-resource', { name: 'grain', unit: 'mass' }),
      cmd('open-inventory', { id: 'e1' }),
      cmd('produce', { id: 'e1', resource: 'grain', amount: 2 }),
    ]);
  }
  sameData(stocked(1).exportState().inventories, stocked(2).exportState().inventories);
  assert.notDeepStrictEqual(stocked(1).exportState().rng, stocked(2).exportState().rng);

  function ordered(commands) {
    return world(8, [
      cmd('create-entity', {}),
      cmd('define-resource', { name: 'grain', unit: 'mass' }),
      cmd('open-inventory', { id: 'e1' }),
      ...commands,
    ]);
  }
  const forward = ordered([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 2 }),
  ]);
  const reverse = ordered([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 2 }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }),
  ]);
  assert.strictEqual(forward.exportState().inventories.e1.grain, 3);
  assert.strictEqual(reverse.exportState().inventories.e1.grain, 3);
  assert.notStrictEqual(forward.stateHash(), reverse.stateHash());

  const keyed = world(8, [
    cmd('create-entity', {}),
    { type: 'define-resource', payload: { unit: 'mass', name: 'grain' } },
    cmd('open-inventory', { id: 'e1' }),
    { type: 'produce', payload: { amount: 3, resource: 'grain', id: 'e1' } },
  ]);
  assert.strictEqual(keyed.stateHash(), ordered([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 3 }),
  ]).stateHash());
});

test('inventories stay nonnegative and every change is a stock command', () => {
  const kernel = world(41, [
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('define-resource', { name: 'water', unit: 'volume' }),
    cmd('open-inventory', { id: 'e1' }),
  ]);
  let expected = 0;
  for (let i = 0; i < 20; i += 1) {
    kernel.apply([cmd('produce', { id: 'e1', resource: 'grain', amount: 3 })]);
    expected += 3;
    kernel.apply([cmd('consume', { id: 'e1', resource: 'grain', amount: 2 })]);
    expected -= 2;
    assert.strictEqual(kernel.exportState().inventories.e1.grain, expected);
  }
  assert.strictEqual(expected, 20);
  assertAccounts(kernel.exportState());

  assertUnchanged(kernel, () => kernel.apply([
    cmd('consume', { id: 'e1', resource: 'grain', amount: 21 }),
  ]), 'insufficient-stock');
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 20);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('consume', { id: 'e1', resource: 'water', amount: 1 }),
  ]), 'insufficient-stock');
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories.e1, 'water'), false);

  const consumed = kernel.apply([cmd('consume', { id: 'e1', resource: 'grain', amount: 20 })]);
  assert.strictEqual(consumed[0].balance, 0);
  assert.strictEqual(consumed[0].unit, 'mass');
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories.e1, 'grain'), false);
  kernel.apply([cmd('close-inventory', { id: 'e1' })]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories, 'e1'), false);

  kernel.apply([
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 5 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('close-inventory', { id: 'e1' }),
  ]), 'inventory-not-empty');
  kernel.apply([cmd('set-component', {
    id: 'e1',
    name: 'stock',
    value: { grain: 999 },
  })]);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 5);
  assert.deepStrictEqual(kernel.exportState().entities.e1.components.stock, { grain: 999 });
  assertUnchanged(kernel, () => kernel.apply([
    { type: 'set-resource', payload: { id: 'e1', resource: 'grain', amount: 1 } },
  ]), 'unknown-command');

  const payload = { id: 'e1', resource: 'grain', amount: 4 };
  kernel.apply([cmd('produce', payload)]);
  payload.amount = 1;
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 9);
  const returned = kernel.apply([cmd('consume', { id: 'e1', resource: 'grain', amount: 1 })]);
  returned[0].balance = 0;
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 8);
  assert.strictEqual(kernel.exportState().journal.at(-1).type, 'resource-consumed');
  assert.strictEqual(kernel.exportState().journal.at(-1).balance, 8);

  const rejected = [
    [cmd('produce', { id: 'e1', resource: 'grain', amount: 0 }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: -3 }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: 1.5 }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: '4' }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: NaN }), 'invalid-value'],
    [cmd('consume', { id: 'e1', resource: 'grain', amount: -0 }), 'invalid-value'],
    [cmd('define-resource', { name: 'ore', unit: 'bad unit' }), 'invalid-payload'],
  ];
  for (const [command, code] of rejected) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  assert.strictEqual(Object.hasOwn(kernel.exportState().resources, 'ore'), false);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 8);

  kernel.apply([cmd('produce', {
    id: 'e1',
    resource: 'grain',
    amount: Number.MAX_SAFE_INTEGER - 8,
  })]);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, Number.MAX_SAFE_INTEGER);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }),
  ]), 'amount-overflow');
  assert.strictEqual(kernel.exportState().inventories.e1.grain, Number.MAX_SAFE_INTEGER);
  assertAccounts(kernel.exportState());
});

test('needs and health stay inside the bounds stored at open', () => {
  const kernel = world(12, [cmd('create-entity', {})]);
  kernel.apply([cmd('open-health', { id: 'e1', min: 0, max: 10, value: 10 })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-health', { id: 'e1', delta: 1 }),
  ]), 'out-of-bounds');
  assert.strictEqual(kernel.exportState().health.e1.value, 10);
  kernel.apply([cmd('change-health', { id: 'e1', delta: -10 })]);
  assert.strictEqual(kernel.exportState().health.e1.value, 0);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-health', { id: 'e1', delta: -1 }),
  ]), 'out-of-bounds');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-health', { id: 'e1', delta: 0 }),
  ]), 'invalid-payload');
  assertUnchanged(kernel, () => kernel.apply([{
    type: 'change-health',
    payload: { id: 'e1', delta: 1, max: 20 },
  }]), 'invalid-payload');
  assert.deepStrictEqual(kernel.exportState().health.e1, { min: 0, max: 10, value: 0 });

  kernel.apply([cmd('close-health', { id: 'e1' })]);
  assert.strictEqual(Object.hasOwn(kernel.exportState().health, 'e1'), false);
  kernel.apply([cmd('open-health', { id: 'e1', min: -2, max: 2, value: -2 })]);
  kernel.apply([cmd('change-health', { id: 'e1', delta: 4 })]);
  assert.deepStrictEqual(kernel.exportState().health.e1, { min: -2, max: 2, value: 2 });
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-health', { id: 'e1', delta: 1 }),
  ]), 'out-of-bounds');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('open-health', { id: 'e1', min: 0, max: 5, value: 1 }),
  ]), 'duplicate-health');

  kernel.apply([
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 10, value: 0 }),
    cmd('open-need', { id: 'e1', name: 'focus', min: -5, max: 5, value: 0 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-need', { id: 'e1', name: 'rest', delta: -1 }),
  ]), 'out-of-bounds');
  kernel.apply([cmd('change-need', { id: 'e1', name: 'rest', delta: 10 })]);
  assert.strictEqual(kernel.exportState().needs.e1.rest.value, 10);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-need', { id: 'e1', name: 'rest', delta: 1 }),
  ]), 'out-of-bounds');
  kernel.apply([cmd('change-need', { id: 'e1', name: 'focus', delta: -5 })]);
  assert.strictEqual(kernel.exportState().needs.e1.focus.value, -5);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-need', { id: 'e1', name: 'focus', delta: 0 }),
  ]), 'invalid-payload');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 1, value: 0 }),
  ]), 'duplicate-need');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('open-need', { id: 'e1', name: 'tone', min: 3, max: 1, value: 1 }),
  ]), 'invalid-payload');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('open-need', { id: 'e1', name: 'tone', min: 0, max: 3, value: 4 }),
  ]), 'invalid-payload');
  assert.strictEqual(Object.hasOwn(kernel.exportState().needs.e1, 'tone'), false);

  kernel.apply([cmd('close-need', { id: 'e1', name: 'rest' })]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
  ]), 'entity-has-accounts');
  assert.deepStrictEqual(kernel.exportState().needs.e1.focus, { min: -5, max: 5, value: -5 });
  kernel.apply([
    cmd('close-need', { id: 'e1', name: 'focus' }),
    cmd('close-health', { id: 'e1' }),
  ]);
  assert.deepStrictEqual(kernel.exportState().needs, {});
  assert.deepStrictEqual(kernel.exportState().health, {});

  const capped = world(12, [
    cmd('create-entity', {}),
    cmd('open-need', {
      id: 'e1',
      name: 'rest',
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
      value: Number.MAX_SAFE_INTEGER,
    }),
    cmd('open-health', {
      id: 'e1',
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
      value: Number.MAX_SAFE_INTEGER,
    }),
  ]);
  assertUnchanged(capped, () => capped.apply([
    cmd('change-need', { id: 'e1', name: 'rest', delta: 1 }),
  ]), 'amount-overflow');
  assertUnchanged(capped, () => capped.apply([
    cmd('change-health', { id: 'e1', delta: 1 }),
  ]), 'amount-overflow');
  assert.strictEqual(capped.exportState().needs.e1.rest.value, Number.MAX_SAFE_INTEGER);
  assert.strictEqual(capped.exportState().health.e1.value, Number.MAX_SAFE_INTEGER);
  assertAccounts(capped.exportState());
});

test('accounting commands require defined resources and live entities', () => {
  const kernel = prepared();
  const cases = [
    [cmd('produce', { id: 'e9', resource: 'grain', amount: 1 }), 'unknown-entity'],
    [cmd('produce', { id: 'e3', resource: 'grain', amount: 1 }), 'unknown-inventory'],
    [cmd('produce', { id: 'e1', resource: 'nope', amount: 1 }), 'unknown-resource'],
    [cmd('consume', { id: 'e1', resource: 'nope', amount: 1 }), 'unknown-resource'],
    [cmd('consume', { id: 'e1', resource: 'water', amount: 1 }), 'insufficient-stock'],
    [cmd('consume', { id: 'e1', resource: 'grain', amount: 6 }), 'insufficient-stock'],
    [cmd('consume', { id: 'e2', resource: 'grain', amount: 1 }), 'insufficient-stock'],
    [cmd('transfer', { from: 'e1', to: 'e1', resource: 'grain', amount: 1 }), 'same-inventory'],
    [cmd('transfer', { from: 'e1', to: 'e9', resource: 'grain', amount: 1 }), 'unknown-entity'],
    [cmd('transfer', { from: 'e1', to: 'e3', resource: 'grain', amount: 1 }), 'unknown-inventory'],
    [cmd('transfer', { from: 'e1', to: 'e2', resource: 'nope', amount: 1 }), 'unknown-resource'],
    [cmd('open-inventory', { id: 'e1' }), 'duplicate-inventory'],
    [cmd('open-inventory', { id: 'e9' }), 'unknown-entity'],
    [cmd('define-resource', { name: 'grain', unit: 'mass' }), 'duplicate-resource'],
    [cmd('open-need', { id: 'e9', name: 'rest', min: 0, max: 1, value: 0 }), 'unknown-entity'],
    [cmd('open-need', { id: 'e1', name: 'rest', min: 0, max: 1, value: 0 }), 'duplicate-need'],
    [cmd('change-need', { id: 'e1', name: 'missing', delta: 1 }), 'unknown-need'],
    [cmd('change-need', { id: 'e2', name: 'rest', delta: 1 }), 'unknown-need'],
    [cmd('close-need', { id: 'e1', name: 'missing' }), 'unknown-need'],
    [cmd('open-health', { id: 'e1', min: 0, max: 1, value: 0 }), 'duplicate-health'],
    [cmd('open-health', { id: 'e9', min: 0, max: 1, value: 0 }), 'unknown-entity'],
    [cmd('change-health', { id: 'e2', delta: -1 }), 'unknown-health'],
    [cmd('close-health', { id: 'e2' }), 'unknown-health'],
    [cmd('close-inventory', { id: 'e1' }), 'inventory-not-empty'],
    [cmd('close-inventory', { id: 'e3' }), 'unknown-inventory'],
    [cmd('remove-entity', { id: 'e1' }), 'entity-has-accounts'],
    [cmd('remove-entity', { id: 'e2' }), 'entity-has-accounts'],
    [cmd('remove-entity', { id: 'missing' }), 'unknown-entity'],
    [cmd('change-health', { id: 'e1', delta: 1 }), 'out-of-bounds'],
    [cmd('change-need', { id: 'e1', name: 'rest', delta: 6 }), 'out-of-bounds'],
    [cmd('change-need', { id: 'e1', name: 'rest', delta: -6 }), 'out-of-bounds'],
    [cmd('open-health', { id: 'e2', min: 0, max: 5, value: 6 }), 'invalid-payload'],
    [cmd('open-need', { id: 'e2', name: 'tone', min: 4, max: 1, value: 1 }), 'invalid-payload'],
    [cmd('produce', { id: '', resource: 'grain', amount: 1 }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'bad name', amount: 1 }), 'invalid-payload'],
    [cmd('produce', { id: 'e1', resource: 'grain', amount: 1, unit: 'mass' }), 'invalid-payload'],
    [{ type: 'produce', payload: { id: 'e1', resource: 'grain', amount: 1 }, meta: 1 }, 'invalid-command'],
    [{ type: 'set-resource', payload: {} }, 'unknown-command'],
  ];
  for (const [command, code] of cases) {
    assertUnchanged(kernel, () => kernel.apply([command]), code);
  }
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 5);
  assert.strictEqual(kernel.exportState().health.e1.value, 10);
  assert.strictEqual(kernel.exportState().needs.e1.rest.value, 5);
  assert.deepStrictEqual(kernel.exportState().inventories.e2, {});
  assertAccounts(kernel.exportState());
});

test('a failed batch rolls back and an earlier apply stays committed', () => {
  const fresh = createKernel({ seed: 18 });
  assertUnchanged(fresh, () => fresh.apply([
    cmd('create-entity', {}),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
  ]), 'unknown-resource');
  assert.deepStrictEqual(fresh.exportState().entities, {});
  assert.deepStrictEqual(fresh.exportState().resources, {});
  assert.deepStrictEqual(fresh.exportState().inventories, {});
  assert.deepStrictEqual(fresh.exportState().journal, []);

  fresh.apply([
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 1 }),
  ]);
  assert.strictEqual(fresh.exportState().inventories.e1.grain, 1);

  assertUnchanged(fresh, () => fresh.apply([
    cmd('open-health', { id: 'e1', min: 0, max: 10, value: 3 }),
    cmd('open-health', { id: 'e1', min: 0, max: 10, value: 3 }),
  ]), 'duplicate-health');
  assert.deepStrictEqual(fresh.exportState().health, {});

  const kernel = prepared();
  const committed = kernel.exportState();
  assertUnchanged(kernel, () => kernel.apply([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 4 }),
    cmd('consume', { id: 'e1', resource: 'grain', amount: 100 }),
  ]), 'insufficient-stock');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('change-health', { id: 'e1', delta: -1 }),
    cmd('consume', { id: 'e1', resource: 'water', amount: 1 }),
  ]), 'insufficient-stock');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('produce', { id: 'e1', resource: 'grain', amount: 4 }),
    cmd('change-health', { id: 'e1', delta: 1 }),
  ]), 'out-of-bounds');
  assert.deepStrictEqual(kernel.exportState(), committed);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 5);
  assert.strictEqual(kernel.exportState().health.e1.value, 10);
});

test('open accounts block removal until a closing command', () => {
  const kernel = world(6, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-need', { id: 'e2', name: 'rest', min: 0, max: 1, value: 0 }),
    cmd('open-health', { id: 'e3', min: 0, max: 1, value: 1 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('remove-entity', { id: 'e1' }),
    cmd('remove-entity', { id: 'e2' }),
    cmd('remove-entity', { id: 'e3' }),
  ]), 'entity-has-accounts');
  assert.deepStrictEqual(Object.keys(kernel.exportState().entities).sort(), ['e1', 'e2', 'e3']);

  const events = kernel.apply([
    cmd('close-inventory', { id: 'e1' }),
    cmd('close-need', { id: 'e2', name: 'rest' }),
    cmd('close-health', { id: 'e3' }),
    cmd('remove-entity', { id: 'e1' }),
    cmd('remove-entity', { id: 'e2' }),
    cmd('remove-entity', { id: 'e3' }),
    cmd('create-entity', {}),
  ]);
  assert.strictEqual(events[0].type, 'inventory-closed');
  assert.strictEqual(events[1].type, 'need-closed');
  assert.strictEqual(events[1].value, 0);
  assert.strictEqual(events[2].type, 'health-closed');
  assert.strictEqual(events[2].value, 1);
  assert.strictEqual(events[3].type, 'entity-removed');
  assert.strictEqual(events[6].type, 'entity-created');
  assert.strictEqual(events[6].entityId, 'e4');
  const state = kernel.exportState();
  assert.deepStrictEqual(Object.keys(state.entities), ['e4']);
  assert.strictEqual(state.nextEntitySeq, 5);
  assert.deepStrictEqual(state.inventories, {});
  assert.deepStrictEqual(state.needs, {});
  assert.deepStrictEqual(state.health, {});
  assert.strictEqual(Object.hasOwn(state.entities, 'e1'), false);
});

test('transfers move stock once and reject overflow or a short source', () => {
  const kernel = world(9, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: 4 }),
  ]);
  assertUnchanged(kernel, () => kernel.apply([
    cmd('transfer', { from: 'e1', to: 'e1', resource: 'grain', amount: 1 }),
  ]), 'same-inventory');
  assertUnchanged(kernel, () => kernel.apply([
    cmd('transfer', { from: 'e1', to: 'e2', resource: 'grain', amount: 5 }),
  ]), 'insufficient-stock');
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 4);
  assert.deepStrictEqual(kernel.exportState().inventories.e2, {});

  const events = kernel.apply([
    cmd('transfer', { from: 'e1', to: 'e2', resource: 'grain', amount: 4 }),
  ]);
  assert.strictEqual(events[0].type, 'resource-transferred');
  assert.strictEqual(events[0].unit, 'mass');
  assert.strictEqual(events[0].fromBalance, 0);
  assert.strictEqual(events[0].toBalance, 4);
  events[0].toBalance = 1;
  assert.strictEqual(Object.hasOwn(kernel.exportState().inventories.e1, 'grain'), false);
  assert.strictEqual(kernel.exportState().inventories.e2.grain, 4);

  const wide = world(9, [
    cmd('create-entity', {}),
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
    cmd('open-inventory', { id: 'e2' }),
    cmd('produce', { id: 'e1', resource: 'grain', amount: Number.MAX_SAFE_INTEGER }),
    cmd('produce', { id: 'e2', resource: 'grain', amount: 1 }),
  ]);
  assertUnchanged(wide, () => wide.apply([
    cmd('transfer', {
      from: 'e1',
      to: 'e2',
      resource: 'grain',
      amount: Number.MAX_SAFE_INTEGER,
    }),
  ]), 'amount-overflow');
  assert.strictEqual(wide.exportState().inventories.e1.grain, Number.MAX_SAFE_INTEGER);
  assert.strictEqual(wide.exportState().inventories.e2.grain, 1);
  const moved = wide.apply([
    cmd('transfer', { from: 'e1', to: 'e2', resource: 'grain', amount: 2 }),
  ]);
  assert.strictEqual(moved[0].fromBalance, Number.MAX_SAFE_INTEGER - 2);
  assert.strictEqual(moved[0].toBalance, 3);
  assertAccounts(wide.exportState());
});

test('envelopes apply accounting only at the current tick', () => {
  const kernel = world(4, [
    cmd('create-entity', {}),
    cmd('define-resource', { name: 'grain', unit: 'mass' }),
    cmd('open-inventory', { id: 'e1' }),
  ]);
  kernel.applyEnvelope(contract.createCommandEnvelope(0, [
    cmd('produce', { id: 'e1', resource: 'grain', amount: 2 }),
  ]));
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 2);
  kernel.apply([cmd('advance', { ticks: 1 })]);
  assertUnchanged(kernel, () => kernel.applyEnvelope(contract.createCommandEnvelope(0, [
    cmd('consume', { id: 'e1', resource: 'grain', amount: 1 }),
  ])), 'tick-mismatch');
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 2);
  const events = kernel.applyEnvelope(contract.createCommandEnvelope(1, [
    cmd('consume', { id: 'e1', resource: 'grain', amount: 1 }),
  ]));
  assert.strictEqual(events[0].tick, 1);
  assert.strictEqual(events[0].balance, 1);
  assert.strictEqual(kernel.exportState().inventories.e1.grain, 1);
});
