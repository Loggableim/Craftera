'use strict';

const { fail } = require('./errors');
const { assertIdentifier } = require('./names');
const { appendEvent } = require('./journal');
const { copyState } = require('./state');
const { assertCanAct } = require('./lifecycle');

/**
 * Resource catalog and per-entity inventories.
 * Quantities are positive safe integers. Zero is stored as an absent key.
 * Units are labels copied from the catalog into each stock event.
 * Produce and consume require a living actor. Transfer still requires a living
 * destination, but a dead source may give up stock so an estate can empty and
 * close. Opening a new inventory on a dead entity is rejected.
 * This module does not convert units or change stock when the tick advances.
 */

function copyMap(source) {
  const next = {};
  const keys = Object.keys(source);
  for (let i = 0; i < keys.length; i += 1) {
    next[keys[i]] = source[keys[i]];
  }
  return next;
}

function requireEntity(state, id) {
  if (!Object.hasOwn(state.entities, id)) {
    fail('unknown-entity', `unknown entity ${id}`);
  }
}

function requireInventory(state, id) {
  requireEntity(state, id);
  if (!Object.hasOwn(state.inventories, id)) {
    fail('unknown-inventory', `entity ${id} has no inventory`);
  }
  return state.inventories[id];
}

function requireResource(state, name) {
  if (!Object.hasOwn(state.resources, name)) {
    fail('unknown-resource', `unknown resource ${name}`);
  }
  return state.resources[name];
}

function assertPositiveAmount(amount) {
  if (!Number.isSafeInteger(amount) || amount < 1) {
    fail('invalid-amount', 'amount must be a positive safe integer');
  }
}

function readBalance(slot, resource) {
  if (!Object.hasOwn(slot, resource)) return 0;
  return slot[resource];
}

function defineResource(state, name, unit) {
  assertIdentifier(name, 'invalid-payload', 'resource name must be an identifier');
  assertIdentifier(unit, 'invalid-payload', 'resource unit must be an identifier');
  if (Object.hasOwn(state.resources, name)) {
    fail('duplicate-resource', `resource ${name} is already defined`);
  }
  const resources = copyMap(state.resources);
  resources[name] = { unit };
  return appendEvent(copyState(state, { resources }), {
    type: 'resource-defined',
    resource: name,
    unit,
  });
}

function openInventory(state, id) {
  assertCanAct(state, id);
  requireEntity(state, id);
  if (Object.hasOwn(state.inventories, id)) {
    fail('duplicate-inventory', `entity ${id} already has an inventory`);
  }
  const inventories = copyMap(state.inventories);
  inventories[id] = {};
  return appendEvent(copyState(state, { inventories }), {
    type: 'inventory-opened',
    entityId: id,
  });
}

function closeInventory(state, id) {
  const slot = requireInventory(state, id);
  if (Object.keys(slot).length > 0) {
    fail('inventory-not-empty', `entity ${id} inventory still holds resources`);
  }
  const inventories = copyMap(state.inventories);
  delete inventories[id];
  return appendEvent(copyState(state, { inventories }), {
    type: 'inventory-closed',
    entityId: id,
  });
}

function writeSlot(state, id, slot) {
  const inventories = copyMap(state.inventories);
  inventories[id] = slot;
  return inventories;
}

function produce(state, id, resource, amount) {
  assertCanAct(state, id);
  assertPositiveAmount(amount);
  const slot = requireInventory(state, id);
  const defined = requireResource(state, resource);
  const balance = readBalance(slot, resource) + amount;
  if (!Number.isSafeInteger(balance)) {
    fail('amount-overflow', `producing ${resource} would overflow`);
  }
  const nextSlot = copyMap(slot);
  nextSlot[resource] = balance;
  return appendEvent(copyState(state, { inventories: writeSlot(state, id, nextSlot) }), {
    type: 'resource-produced',
    entityId: id,
    resource,
    unit: defined.unit,
    amount,
    balance,
  });
}

function consume(state, id, resource, amount) {
  assertCanAct(state, id);
  assertPositiveAmount(amount);
  const slot = requireInventory(state, id);
  const defined = requireResource(state, resource);
  const current = readBalance(slot, resource);
  if (current < amount) {
    fail('insufficient-stock', `entity ${id} has ${current} ${resource}`);
  }
  const balance = current - amount;
  const nextSlot = copyMap(slot);
  if (balance === 0) delete nextSlot[resource];
  else nextSlot[resource] = balance;
  return appendEvent(copyState(state, { inventories: writeSlot(state, id, nextSlot) }), {
    type: 'resource-consumed',
    entityId: id,
    resource,
    unit: defined.unit,
    amount,
    balance,
  });
}

function transfer(state, from, to, resource, amount) {
  // Destination must be able to act. Source may be dead so heirs can empty it.
  assertCanAct(state, to);
  assertPositiveAmount(amount);
  if (from === to) {
    fail('same-inventory', 'transfer source and destination must differ');
  }
  const source = requireInventory(state, from);
  const dest = requireInventory(state, to);
  const defined = requireResource(state, resource);
  const currentFrom = readBalance(source, resource);
  if (currentFrom < amount) {
    fail('insufficient-stock', `entity ${from} has ${currentFrom} ${resource}`);
  }
  const currentTo = readBalance(dest, resource);
  const toBalance = currentTo + amount;
  if (!Number.isSafeInteger(toBalance)) {
    fail('amount-overflow', `transfer of ${resource} would overflow`);
  }
  const fromBalance = currentFrom - amount;
  const inventories = copyMap(state.inventories);
  const nextFrom = copyMap(source);
  const nextTo = copyMap(dest);
  if (fromBalance === 0) delete nextFrom[resource];
  else nextFrom[resource] = fromBalance;
  nextTo[resource] = toBalance;
  inventories[from] = nextFrom;
  inventories[to] = nextTo;
  return appendEvent(copyState(state, { inventories }), {
    type: 'resource-transferred',
    resource,
    unit: defined.unit,
    amount,
    from,
    to,
    fromBalance,
    toBalance,
  });
}

module.exports = {
  defineResource,
  openInventory,
  closeInventory,
  produce,
  consume,
  transfer,
};
