'use strict';

const { fail } = require('./errors');

/**
 * An entity may be removed only after its inventory, needs, and health
 * have been closed by their own commands. Closing is what records the
 * final amounts. Removal must not drop stock or stats silently.
 */

function entityHasAccounts(state, id) {
  return Object.hasOwn(state.inventories, id)
    || Object.hasOwn(state.needs, id)
    || Object.hasOwn(state.health, id);
}

function assertEntityClear(state, id) {
  if (entityHasAccounts(state, id)) {
    fail('entity-has-accounts', `entity ${id} still has inventory, needs, or health`);
  }
}

module.exports = {
  entityHasAccounts,
  assertEntityClear,
};
