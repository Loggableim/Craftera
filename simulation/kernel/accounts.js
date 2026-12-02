'use strict';

const { fail } = require('./errors');
const { entityHasRelation } = require('./relations');

/**
 * An entity may be removed only after its inventory, needs, health,
 * proficiency, and relations have been closed by their own commands.
 * Removal must not drop stock, stats, held levels, or bonds silently.
 * Knowledge records are not part of the entity.
 */

function entityHasAccounts(state, id) {
  return Object.hasOwn(state.inventories, id)
    || Object.hasOwn(state.needs, id)
    || Object.hasOwn(state.health, id)
    || Object.hasOwn(state.proficiency, id)
    || entityHasRelation(state, id);
}

function assertEntityClear(state, id) {
  if (entityHasAccounts(state, id)) {
    fail('entity-has-accounts', `entity ${id} still has inventory, needs, health, proficiency, or a relation`);
  }
}

module.exports = {
  entityHasAccounts,
  assertEntityClear,
};
