'use strict';

/**
 * Simulation kernel.
 *
 * Host-agnostic world: deterministic tick, seeded RNG, stable entity ids,
 * ordered command application, and an append-only event journal.
 * Resource inventories, needs, and health change only when a command says so.
 * A tick does not consume stock or move stats.
 * Proficiency changes only through grant, forget, teach, or study.
 * A tick does not restore a level that was forgotten.
 * Relations change only through open, change, and close.
 * A decision scores every option and records why. It does not apply the choice.
 * A tick does not choose.
 * Age changes only through the age command. Death keeps the entity.
 * A role passes only from a dead holder to a living descendant.
 * Structures, posts, and utility links change only through their commands.
 * A broken link does not invent another path.
 * Factions, trust, deals, and arrivals change only through their commands.
 * A hidden intention stays out of the journal until a reveal command.
 * Alerts, waves, and integrity change only through their commands.
 * A strike uses the stored alert and director level. The tick does not strike.
 * A save is a versioned document. The kernel does not write files.
 * Scenario rules and presentation stay outside.
 *
 * Committed state is replaced only after a whole `apply` or `applyEnvelope`
 * call returns. A thrown KernelError leaves the previous state in place.
 */

const { KernelError, fail } = require('./errors');
const { canonicalJson, cloneCanonical, deepFreeze, isPlainObject } = require('./canonical');
const { sha256Hex } = require('./sha256');
const { ID_STRATEGY } = require('./ids');
const { RNG_ALGORITHM, createInitialRngState, nextUint32 } = require('./rng');
const { SCHEMA_VERSION, STATE_FIELDS, initialState } = require('./state');
const { COMMAND_TYPES, applyCommands } = require('./commands');
const {
  SAVE_FORMAT,
  createSaveDocument,
  saveToJson,
  readSaveDocument,
  createReplayLog,
  readReplayLog,
} = require('./persistence');

function normalizeSeed(seed) {
  if (seed === undefined) return 0;
  if (typeof seed === 'number') {
    if (!Number.isSafeInteger(seed)) {
      fail('invalid-seed', 'seed must be a safe integer or a non-empty string');
    }
    return seed === 0 ? 0 : seed;
  }
  if (typeof seed === 'string') {
    if (seed.length === 0) {
      fail('invalid-seed', 'seed string must not be empty');
    }
    if (seed.length > 1024) {
      fail('invalid-seed', 'seed string must be at most 1024 characters');
    }
  } else {
    fail('invalid-seed', 'seed must be a safe integer or a non-empty string');
  }
  try {
    canonicalJson(seed);
  } catch (err) {
    if (err instanceof KernelError) {
      fail('invalid-seed', 'seed must be a safe integer or a well-formed string');
    }
    throw err;
  }
  return seed;
}

function wrap(initial) {
  let state = deepFreeze(initial);

  function apply(commands) {
    const before = state.journal.length;
    const next = applyCommands(state, commands);
    state = deepFreeze(next);
    return state.journal.slice(before).map((event) => cloneCanonical(event));
  }

  function applyEnvelope(envelope) {
    if (!isPlainObject(envelope)) {
      fail('invalid-envelope', 'envelope must be a plain object');
    }
    const keys = Object.keys(envelope);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (key !== 'contract' && key !== 'type' && key !== 'tick' && key !== 'commands') {
        fail('invalid-envelope', `envelope has unknown field ${key}`);
      }
    }
    if (envelope.contract !== 1) {
      fail('invalid-envelope', 'envelope contract must be 1');
    }
    if (envelope.type !== 'command') {
      fail('invalid-envelope', 'envelope type must be command');
    }
    if (!Number.isSafeInteger(envelope.tick) || envelope.tick < 0) {
      fail('invalid-tick', 'envelope tick must be a non-negative safe integer');
    }
    if (envelope.tick !== state.tick) {
      fail('tick-mismatch', `envelope tick ${envelope.tick} does not match kernel tick ${state.tick}`);
    }
    return apply(envelope.commands);
  }

  function exportState() {
    return cloneCanonical(state);
  }

  function stateHash() {
    return sha256Hex(canonicalJson(state));
  }

  function snapshot() {
    const copy = exportState();
    return {
      tick: copy.tick,
      stateHash: sha256Hex(canonicalJson(copy)),
      state: copy,
      events: cloneCanonical(copy.journal),
    };
  }

  function save() {
    return createSaveDocument(state);
  }

  function saveJson() {
    return saveToJson(state);
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    idStrategy: ID_STRATEGY,
    get tick() {
      return state.tick;
    },
    apply,
    applyEnvelope,
    exportState,
    stateHash,
    snapshot,
    save,
    saveJson,
  };
}

function createKernel(options = {}) {
  if (!isPlainObject(options)) {
    fail('invalid-options', 'options must be a plain object');
  }
  const optionKeys = Object.keys(options);
  for (let i = 0; i < optionKeys.length; i += 1) {
    if (optionKeys[i] !== 'seed') {
      fail('invalid-options', `unknown option ${optionKeys[i]}`);
    }
  }
  const seed = normalizeSeed(options.seed);
  return wrap(initialState(seed, createInitialRngState(seed)));
}

function loadKernel(input) {
  return wrap(readSaveDocument(input));
}

function replay(seed, batches) {
  const kernel = createKernel({ seed });
  if (!Array.isArray(batches)) {
    fail('invalid-replay', 'batches must be an array');
  }
  for (let i = 0; i < batches.length; i += 1) {
    if (!Object.hasOwn(batches, i) || !Array.isArray(batches[i])) {
      fail('invalid-replay', `batches[${i}] must be an array`);
    }
    kernel.apply(batches[i]);
  }
  return kernel;
}

function replayLog(input) {
  const log = readReplayLog(input);
  return replay(log.seed, log.batches);
}

module.exports = {
  SCHEMA_VERSION,
  ID_STRATEGY,
  RNG_ALGORITHM,
  STATE_FIELDS,
  COMMAND_TYPES,
  SAVE_FORMAT,
  KernelError,
  createKernel,
  loadKernel,
  replay,
  replayLog,
  createReplayLog,
  canonicalJson,
  sha256Hex,
  nextUint32,
};
