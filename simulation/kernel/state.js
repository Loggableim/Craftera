'use strict';

/**
 * Canonical world shape for schema 1.
 * Every field that affects a replay is here: tick, seed, RNG state,
 * the entity counter, entities, and the journal. There is no hidden clock.
 */

const SCHEMA_VERSION = 1;

const STATE_FIELDS = Object.freeze([
  'entities',
  'journal',
  'nextEntitySeq',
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
    journal: [],
  };
}

module.exports = {
  SCHEMA_VERSION,
  STATE_FIELDS,
  copyState,
  initialState,
};
