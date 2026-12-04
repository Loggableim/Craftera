'use strict';

/**
 * SIM-01 integration contract for the Craftera simulation kernel.
 *
 * This module is the boundary between a future authoritative simulation
 * and every host (Node tests, Godot presentation). It validates message
 * envelopes only. It does not step a world, store save data, or apply
 * game rules.
 *
 * Decision: docs/adr/ADR-SIM-001-simulation-kernel.md
 */

// The kernel can ship by itself. The contract test checks these values against its protocol.
const SCHEMA_VERSION = 1;
const MESSAGE_TYPES = Object.freeze({
  COMMAND: 'command',
  QUERY: 'query',
  SNAPSHOT: 'snapshot',
  ERROR: 'error',
});
const DECISION_ID = 'ADR-SIM-001';

const HOST_ROLES = Object.freeze({
  NODE_IN_PROCESS: 'node-in-process',
  GODOT_IN_PROCESS: 'godot-in-process',
});

/** Hosts that may display or transport state but must not invent it. */
const NON_AUTHORITATIVE_ROLES = Object.freeze([
  'godot-presentation',
  'node-development-bridge',
]);

/**
 * Where future code lives. Paths are repository-relative.
 * `kernel` is not implemented in SIM-01.
 */
const PATHS = Object.freeze({
  contract: 'simulation/contract.js',
  kernel: 'simulation/kernel/',
  nodeHost: 'simulation/hosts/node/',
  godotHost: 'simulation/hosts/godot/',
  gameContent: 'games/<game-id>/content/',
  gamePresentation: 'games/<game-id>/presentation/',
  editorEngine: 'engine/',
  ugcGodotCompiler: 'runtime/godot/',
});

/** Generic layers that must not import game packs or the kernel. */
const GENERIC_LAYERS = Object.freeze([
  'engine',
  'runtime',
  'platform',
  'client',
  'studio',
  'ai',
  'server',
]);

const ID_STRATEGY = 'deterministic-counter-from-seed';

const CANONICAL_STATE_RULES = Object.freeze([
  'json-serializable',
  'object-keys-sorted-lexicographically',
  'array-order-significant',
  'no-undefined',
  'no-functions',
  'tick-integer',
  'rng-state-included',
]);

/** Built-ins the kernel must not import. Hosts may use them outside the kernel. */
const KERNEL_FORBIDDEN_BUILTINS = Object.freeze([
  'fs',
  'path',
  'child_process',
  'http',
  'net',
  'crypto',
]);

const SHA256_HEX = /^[0-9a-f]{64}$/;

function assertTick(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('tick must be a non-negative safe integer');
  }
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain object`);
  }
}

/**
 * @param {number} tick
 * @param {Array<{type: string, payload?: object}>} commands
 * @returns {{contract: number, type: string, tick: number, commands: object[]}}
 */
function createCommandEnvelope(tick, commands) {
  assertTick(tick);
  if (!Array.isArray(commands)) {
    throw new TypeError('commands must be an array');
  }
  const normalized = [];
  const length = commands.length;
  for (let index = 0; index < length; index += 1) {
    if (!Object.hasOwn(commands, index)) {
      throw new TypeError(`commands[${index}] is missing`);
    }
    const command = commands[index];
    if (!command || typeof command.type !== 'string' || command.type.trim() === '') {
      throw new TypeError(`commands[${index}].type must be a non-empty string`);
    }
    const payload = command.payload === undefined ? {} : command.payload;
    assertPlainObject(payload, `commands[${index}].payload`);
    normalized.push({ type: command.type, payload: structuredClone(payload) });
  }
  return {
    contract: SCHEMA_VERSION,
    type: MESSAGE_TYPES.COMMAND,
    tick,
    commands: normalized,
  };
}

/**
 * @param {number} tick
 * @param {string} name
 * @returns {{contract: number, type: string, tick: number, name: string}}
 */
function createQueryEnvelope(tick, name) {
  assertTick(tick);
  if (typeof name !== 'string' || name.trim() === '') {
    throw new TypeError('name must be a non-empty string');
  }
  return {
    contract: SCHEMA_VERSION,
    type: MESSAGE_TYPES.QUERY,
    tick,
    name,
  };
}

/**
 * Snapshot of authoritative state. `state` is transported, not interpreted.
 * @param {{tick: number, stateHash: string, state: object, events: object[]}} input
 */
function createSnapshotEnvelope(input) {
  if (!input || typeof input !== 'object') {
    throw new TypeError('snapshot input must be an object');
  }
  assertTick(input.tick);
  if (typeof input.stateHash !== 'string' || !SHA256_HEX.test(input.stateHash)) {
    throw new TypeError('stateHash must be a sha256 hex digest');
  }
  assertPlainObject(input.state, 'state');
  if (!Array.isArray(input.events)) {
    throw new TypeError('events must be an array');
  }
  return {
    contract: SCHEMA_VERSION,
    type: MESSAGE_TYPES.SNAPSHOT,
    tick: input.tick,
    stateHash: input.stateHash,
    state: structuredClone(input.state),
    events: structuredClone(input.events),
  };
}

/**
 * Transport error from an authoritative host. No world mutation.
 * @param {number} tick
 * @param {string} code
 * @param {string} message
 */
function createErrorEnvelope(tick, code, message) {
  assertTick(tick);
  if (typeof code !== 'string' || code.trim() === '') {
    throw new TypeError('code must be a non-empty string');
  }
  if (typeof message !== 'string') {
    throw new TypeError('message must be a string');
  }
  return {
    contract: SCHEMA_VERSION,
    type: MESSAGE_TYPES.ERROR,
    tick,
    code,
    message,
  };
}

/**
 * @param {string} role
 * @returns {'authoritative'|'non-authoritative'}
 */
function hostAuthority(role) {
  if (role === HOST_ROLES.NODE_IN_PROCESS || role === HOST_ROLES.GODOT_IN_PROCESS) {
    return 'authoritative';
  }
  if (NON_AUTHORITATIVE_ROLES.includes(role)) {
    return 'non-authoritative';
  }
  throw new TypeError(`unknown host role: ${role}`);
}

module.exports = {
  SCHEMA_VERSION,
  DECISION_ID,
  MESSAGE_TYPES,
  HOST_ROLES,
  NON_AUTHORITATIVE_ROLES,
  PATHS,
  GENERIC_LAYERS,
  ID_STRATEGY,
  CANONICAL_STATE_RULES,
  KERNEL_FORBIDDEN_BUILTINS,
  createCommandEnvelope,
  createQueryEnvelope,
  createSnapshotEnvelope,
  createErrorEnvelope,
  hostAuthority,
};
