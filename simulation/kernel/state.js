'use strict';

/**
 * Canonical world shape for schema 4.
 * Replay state is the tick, seed, RNG, entity counter, entities, journal,
 * resource catalog, inventories, needs, health, skills, proficiency,
 * records, relations, and decision options. Nothing is stored aside.
 */

const SCHEMA_VERSION = 4;

const STATE_FIELDS = Object.freeze([
  'entities',
  'health',
  'inventories',
  'journal',
  'needs',
  'nextEntitySeq',
  'nextRecordSeq',
  'options',
  'proficiency',
  'records',
  'relationKinds',
  'relations',
  'resources',
  'rng',
  'schemaVersion',
  'seed',
  'skills',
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
    skills: Object.hasOwn(patch, 'skills') ? patch.skills : state.skills,
    proficiency: Object.hasOwn(patch, 'proficiency') ? patch.proficiency : state.proficiency,
    records: Object.hasOwn(patch, 'records') ? patch.records : state.records,
    nextRecordSeq: Object.hasOwn(patch, 'nextRecordSeq') ? patch.nextRecordSeq : state.nextRecordSeq,
    relationKinds: Object.hasOwn(patch, 'relationKinds') ? patch.relationKinds : state.relationKinds,
    relations: Object.hasOwn(patch, 'relations') ? patch.relations : state.relations,
    options: Object.hasOwn(patch, 'options') ? patch.options : state.options,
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
    skills: {},
    proficiency: {},
    records: {},
    nextRecordSeq: 1,
    relationKinds: {},
    relations: {},
    options: {},
    journal: [],
  };
}

module.exports = {
  SCHEMA_VERSION,
  STATE_FIELDS,
  copyState,
  initialState,
};
