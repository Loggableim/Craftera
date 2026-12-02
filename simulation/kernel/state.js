'use strict';

/**
 * Canonical world shape for schema 2.
 * Replay state is the tick, seed, RNG, entity counter, entities, journal,
 * resource catalog, inventories, needs, and health. Nothing is stored aside.
 */

const SCHEMA_VERSION = 2;

const STATE_FIELDS = Object.freeze([
  'entities',
  'health',
  'inventories',
  'journal',
  'needs',
  'nextEntitySeq',
  'resources',
  'rng',
  'schemaVersion',
  'seed',
  'tick',
]);

function copyState(state, patch = {}) {
  return {
    schemaVersion: state.schemaVersion,
    seed: Object.hasOwn(patch, 'seed') ? patch.seed : state.seed,
    tick: Object.hasOwn(patch, 'tick') ? patch.tick : state.tick,
    rng: Object.hasOwn(patch, 'rng') ? patch.rng : state.rng,
    nextEntitySeq: Object.hasOwn(patch, 'nextEntitySeq') ? patch.nextEntitySeq : state.nextEntitySeq,
    entities: Object.hasOwn(patch, 'entities') ? patch.entities : state.entities,
    resources: Object.hasOwn(patch, 'resources') ? patch.resources : state.resources,
    inventories: Object.hasOwn(patch, 'inventories') ? patch.inventories : state.inventories,
    needs: Object.hasOwn(patch, 'needs') ? patch.needs : state.needs,
    health: Object.hasOwn(patch, 'health') ? patch.health : state.health,
    journal: Object.hasOwn(patch, 'journal') ? patch.journal : state.journal,
  };
}

function initialState(seed, rng) {
  return {
    schemaVersion: SCHEMA_VERSION,
    seed,
    tick: 0,
    rng,
    nextEntitySeq: 1,
    entities: {},
    resources: {},
    inventories: {},
    needs: {},
    health: {},
    journal: [],
  };
}

module.exports = {
  SCHEMA_VERSION,
  STATE_FIELDS,
  copyState,
  initialState,
};
