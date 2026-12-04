'use strict';

const { KernelError, fail } = require('./errors');
const { formatEntityId } = require('./ids');
const { canonicalJson, isPlainObject } = require('./canonical');
const { sha256Hex } = require('./sha256');
const { SCHEMA_VERSION, STATE_FIELDS } = require('./state');
const { RNG_ALGORITHM, normalizeSeed } = require('./rng');
const { CONTRACT_VERSION, MESSAGE_TYPES } = require('./protocol');

/**
 * Versioned save documents and command logs.
 * The kernel does not write files. A host stores the canonical JSON.
 * Only save format 1 and the current world schema are accepted.
 * Older and newer numbers are rejected. There is no migration.
 */

const SAVE_FORMAT = 1;
const SAVE_FIELDS = Object.freeze(['format', 'schemaVersion', 'state', 'stateHash']);
const SNAPSHOT_FIELDS = Object.freeze(['contract', 'type', 'tick', 'stateHash', 'state', 'events']);
const REPLAY_FIELDS = Object.freeze(['batches', 'format', 'schemaVersion', 'seed']);
const OBJECT_FIELDS = Object.freeze([
  'defense',
  'entities',
  'exchange',
  'health',
  'inventories',
  'lives',
  'needs',
  'options',
  'plant',
  'proficiency',
  'records',
  'relationKinds',
  'relations',
  'resources',
  'rng',
  'roles',
  'skills',
]);

function assertExactFields(value, fields, label, code) {
  const keys = Object.keys(value);
  if (keys.length !== fields.length) {
    fail(code, `${label} has ${keys.length} fields`);
  }
  for (let i = 0; i < fields.length; i += 1) {
    if (!Object.hasOwn(value, fields[i])) {
      fail(code, `${label} is missing ${fields[i]}`);
    }
  }
}

function assertFormat(format) {
  if (!Number.isInteger(format)) {
    fail('invalid-save', 'format must be an integer');
  }
  if (format !== SAVE_FORMAT) {
    fail('unsupported-format', `save format ${format} is not supported; this kernel supports format ${SAVE_FORMAT}`);
  }
}

function assertSchema(schemaVersion) {
  if (!Number.isInteger(schemaVersion)) {
    fail('invalid-save', 'schemaVersion must be an integer');
  }
  if (schemaVersion !== SCHEMA_VERSION) {
    fail('unsupported-schema', `schema version ${schemaVersion} is not supported; this kernel supports schema ${SCHEMA_VERSION}`);
  }
}

function parseDocument(input, label, code) {
  let document = input;
  if (typeof input === 'string') {
    try {
      document = JSON.parse(input);
    } catch (err) {
      fail(code, `${label} is not JSON`);
    }
  }
  if (!isPlainObject(document)) {
    fail(code, `${label} must be an object or a JSON string`);
  }
  return document;
}

function assertUint32(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
    fail('invalid-save', `${label} must be a uint32`);
  }
}

function assertWorldState(state) {
  if (!isPlainObject(state)) {
    fail('invalid-save', 'state must be an object');
  }
  const keys = Object.keys(state).sort();
  if (keys.length !== STATE_FIELDS.length) {
    fail('invalid-save', 'state fields do not match this schema');
  }
  for (let i = 0; i < STATE_FIELDS.length; i += 1) {
    if (keys[i] !== STATE_FIELDS[i]) {
      fail('invalid-save', 'state fields do not match this schema');
    }
  }
  assertSchema(state.schemaVersion);
  if (!Number.isSafeInteger(state.tick) || state.tick < 0) {
    fail('invalid-save', 'tick must be a non-negative safe integer');
  }
  if (!Number.isSafeInteger(state.nextEntitySeq) || state.nextEntitySeq < 1) {
    fail('invalid-save', 'nextEntitySeq must be a positive safe integer');
  }
  if (!Number.isSafeInteger(state.nextRecordSeq) || state.nextRecordSeq < 1) {
    fail('invalid-save', 'nextRecordSeq must be a positive safe integer');
  }
  const seed = state.seed;
  try {
    if (!Object.is(seed, normalizeSeed(seed))) {
      fail('invalid-save', 'seed must be stored in canonical form');
    }
  } catch (error) {
    if (error instanceof KernelError && error.code === 'invalid-seed') {
      fail('invalid-save', error.message);
    }
    throw error;
  }
  if (!Array.isArray(state.journal)) {
    fail('invalid-save', 'journal must be an array');
  }
  for (let i = 0; i < OBJECT_FIELDS.length; i += 1) {
    const name = OBJECT_FIELDS[i];
    if (!isPlainObject(state[name])) {
      fail('invalid-save', `${name} must be an object`);
    }
  }
  if (!isPlainObject(state.rng) || Object.keys(state.rng).length !== 2
    || state.rng.algorithm !== RNG_ALGORITHM || !Array.isArray(state.rng.s) || state.rng.s.length !== 4) {
    fail('invalid-save', 'rng must be the current generator state');
  }
  for (let i = 0; i < 4; i += 1) {
    assertUint32(state.rng.s[i], `rng.s[${i}]`);
  }
  if (state.rng.s.every((word) => word === 0)) {
    fail('invalid-save', 'rng state must contain at least one nonzero word');
  }
  let encoded;
  try {
    encoded = canonicalJson(state);
  } catch (err) {
    if (err && err.name === 'KernelError') throw err;
    throw err;
  }
  return { state: JSON.parse(encoded), encoded };
}

function assertAllocationHistory(state) {
  let nextEntitySeq = 1;
  let nextRecordSeq = 1;
  // Removal drops the live entry, so the journal is the source of allocated IDs.
  for (const event of state.journal) {
    if (event?.type === 'entity-created') {
      if (event.entityId !== formatEntityId(nextEntitySeq)) {
        fail('invalid-save', 'entity-created IDs must follow allocation order');
      }
      nextEntitySeq += 1;
    } else if (event?.type === 'record-created') {
      if (event.recordId !== `r${nextRecordSeq}`) {
        fail('invalid-save', 'record-created IDs must follow allocation order');
      }
      nextRecordSeq += 1;
    }
  }
  if (state.nextEntitySeq !== nextEntitySeq || state.nextRecordSeq !== nextRecordSeq) {
    fail('invalid-save', 'ID allocation counters must match the journal');
  }
}

function createSaveDocument(state) {
  const checked = assertWorldState(state);
  assertAllocationHistory(checked.state);
  return {
    format: SAVE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    stateHash: sha256Hex(checked.encoded),
    state: checked.state,
  };
}

function saveToJson(state) {
  return canonicalJson(createSaveDocument(state));
}

function readHashedState(state, stateHash, label, code) {
  if (typeof stateHash !== 'string' || !/^[0-9a-f]{64}$/.test(stateHash)) {
    fail(code, 'stateHash must be a sha256 hex digest');
  }
  const checked = assertWorldState(state);
  const actual = sha256Hex(checked.encoded);
  if (actual !== stateHash) {
    fail('hash-mismatch', `stateHash does not match the ${label}`);
  }
  assertAllocationHistory(checked.state);
  return checked.state;
}

function readSaveDocument(input) {
  const document = parseDocument(input, 'save', 'invalid-save');
  assertExactFields(document, SAVE_FIELDS, 'save', 'invalid-save');
  assertFormat(document.format);
  assertSchema(document.schemaVersion);
  return readHashedState(document.state, document.stateHash, 'saved state', 'invalid-save');
}

function readSnapshotDocument(input) {
  const document = parseDocument(input, 'snapshot', 'invalid-snapshot');
  assertExactFields(document, SNAPSHOT_FIELDS, 'snapshot', 'invalid-snapshot');
  if (document.contract !== CONTRACT_VERSION || document.type !== MESSAGE_TYPES.SNAPSHOT) {
    fail('invalid-snapshot', 'snapshot must use the current snapshot envelope contract');
  }
  const state = readHashedState(document.state, document.stateHash, 'snapshot state', 'invalid-snapshot');
  if (document.tick !== state.tick) {
    fail('invalid-snapshot', 'snapshot tick does not match the state tick');
  }
  if (!Array.isArray(document.events) || canonicalJson(document.events) !== canonicalJson(state.journal)) {
    fail('invalid-snapshot', 'snapshot events do not match the state journal');
  }
  return state;
}

function assertBatches(batches) {
  if (!Array.isArray(batches)) {
    fail('invalid-replay', 'batches must be an array');
  }
  for (let i = 0; i < batches.length; i += 1) {
    if (!Object.hasOwn(batches, i) || !Array.isArray(batches[i])) {
      fail('invalid-replay', `batches[${i}] must be an array`);
    }
  }
}

function createReplayLog(seed, batches) {
  const normalizedSeed = normalizeSeed(seed);
  assertBatches(batches);
  const encodedBatches = canonicalJson(batches);
  return {
    format: SAVE_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    seed: normalizedSeed,
    batches: JSON.parse(encodedBatches),
  };
}

function readReplayLog(input) {
  const document = parseDocument(input, 'replay', 'invalid-replay');
  assertExactFields(document, REPLAY_FIELDS, 'replay', 'invalid-replay');
  assertFormat(document.format);
  assertSchema(document.schemaVersion);
  assertBatches(document.batches);
  const encoded = canonicalJson({
    format: document.format,
    schemaVersion: document.schemaVersion,
    seed: document.seed,
    batches: document.batches,
  });
  return JSON.parse(encoded);
}

module.exports = {
  SAVE_FORMAT,
  createSaveDocument,
  saveToJson,
  readSaveDocument,
  readSnapshotDocument,
  createReplayLog,
  readReplayLog,
};
