'use strict';

/**
 * Canonical world shape for schema 8.
 * Replay state is the tick, seed, RNG, entity counter, entities, journal,
 * resource catalog, inventories, needs, health, skills, proficiency,
 * records, relations, decision options, lives, and roles.
 * Nothing is stored aside.
 */

const SCHEMA_VERSION = 8;

const STATE_FIELDS = Object.freeze([
  'defense',
  'entities',
  'exchange',
  'health',
  'inventories',
  'journal',
  'lives',
  'needs',
  'nextEntitySeq',
  'nextRecordSeq',
  'options',
  'plant',
  'proficiency',
  'records',
  'relationKinds',
  'relations',
  'resources',
  'rng',
  'roles',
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
    defense: Object.hasOwn(patch, 'defense') ? patch.defense : state.defense,
    entities: Object.hasOwn(patch, 'entities') ? patch.entities : state.entities,
    exchange: Object.hasOwn(patch, 'exchange') ? patch.exchange : state.exchange,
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
    plant: Object.hasOwn(patch, 'plant') ? patch.plant : state.plant,
    lives: Object.hasOwn(patch, 'lives') ? patch.lives : state.lives,
    roles: Object.hasOwn(patch, 'roles') ? patch.roles : state.roles,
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
    defense: {
      alerts: {},
      director: { armed: false, level: 0, step: 1, ceiling: 0 },
      waves: {},
      nextWaveSeq: 1,
      integrity: {},
      acts: {},
      nextActSeq: 1,
    },
    entities: {},
    exchange: {
      factions: {},
      trustKinds: {},
      trust: {},
      deals: {},
      nextDealSeq: 1,
      arrivals: {},
    },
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
    plant: {
      structures: {},
      posts: {},
      networks: {},
      links: {},
      supplies: {},
      needs: {},
      status: {},
    },
    lives: {},
    roles: {},
    journal: [],
  };
}

module.exports = {
  SCHEMA_VERSION,
  STATE_FIELDS,
  copyState,
  initialState,
};
