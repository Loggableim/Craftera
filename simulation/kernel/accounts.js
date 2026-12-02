'use strict';

const { fail } = require('./errors');

/**
 * An entity may be removed only after its inventory, needs, health, and
 * proficiency have been closed by their own commands. Closing is what
 * records the final amounts. Removal must not drop stock, stats, or
 * held skill levels silently. Knowledge records are not part of the entity.
 */

function entityHasAccounts(state, id) {
  return Object.hasOwn(state.inventories, id)
    || Object.hasOwn(state.needs, id)
    || Object.hasOwn(state.health, id)
    || Object.hasOwn(state.proficiency, id);
}

function assertEntityClear(state, id) {
  if (entityHasAccounts(state, id)) {
    fail('entity-has-accounts', `entity ${id} still has inventory, needs, health, or proficiency`);
  }
}

module.exports = {
  entityHasAccounts,
  assertEntityClear,
};
