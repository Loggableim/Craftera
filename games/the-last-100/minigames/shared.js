'use strict';

/**
 * Shared helpers for Last 100 mini-game scoring stubs.
 * Deterministic seed + input log. No wall clock, no kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_SEED: 'invalid-seed',
  INVALID_STATE: 'invalid-state',
  INVALID_INPUT: 'invalid-input',
  UNKNOWN_GAME: 'unknown-game',
  TIME_EXPIRED: 'time-expired',
  STEP_OUT_OF_ORDER: 'step-out-of-order',
  UNKNOWN_NODE: 'unknown-node',
  DUPLICATE_LINK: 'duplicate-link',
});

const FORBIDDEN_INPUT_KEYS = Object.freeze([
  'speed',
  'wallClockFactor',
  'wallClock',
  'realTimeMs',
  'durationMs',
  'sku',
  'iap',
  'salary',
  'salaries',
]);

const OFFLINE_BONUS_RATIONALE = 'Offline bonus only. The score is a pure function of the seed and the input log, so the session can be replayed. Rewards change stocks or damage tags and can change simulated survival time, so ranked survival score must exclude them. The mini-game is optional and is not required to survive. Speed purchases are not an input.';

class MinigameError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MinigameError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new MinigameError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_INPUT, `${label} must be a plain object`);
  }
}

function clonePlain(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const copy = [];
    for (let i = 0; i < value.length; i += 1) copy.push(clonePlain(value[i]));
    return copy;
  }
  const copy = {};
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) copy[keys[i]] = clonePlain(value[keys[i]]);
  return copy;
}

function freezeDeep(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) freezeDeep(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) freezeDeep(value[keys[i]]);
  return value;
}

function normalizeSeed(seed) {
  if (typeof seed === 'number') {
    if (!Number.isInteger(seed)) {
      fail(ERROR_CODES.INVALID_SEED, 'seed must be an integer or a non-empty string');
    }
    return String(seed);
  }
  if (typeof seed === 'string' && seed.trim() !== '') return seed;
  fail(ERROR_CODES.INVALID_SEED, 'seed must be an integer or a non-empty string');
  return '';
}

function hashSeed(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function rngFor(label, seed) {
  return mulberry32(hashSeed(`${label}:${normalizeSeed(seed)}`));
}

function readOptions(options) {
  if (options === undefined) return {};
  assertPlainObject(options, 'options', ERROR_CODES.INVALID_INPUT);
  return options;
}

function optionalId(value, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    fail(ERROR_CODES.INVALID_INPUT, `${label} must be a non-empty string`);
  }
  return value;
}

function rejectForbiddenInputKeys(input) {
  const keys = Object.keys(input);
  for (let i = 0; i < keys.length; i += 1) {
    if (FORBIDDEN_INPUT_KEYS.indexOf(keys[i]) !== -1) {
      fail(ERROR_CODES.INVALID_INPUT, `input must not include ${keys[i]}`, { key: keys[i] });
    }
  }
}

function canonicalInput(input) {
  const keys = Object.keys(input).sort();
  const parts = [];
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const value = input[key];
    const kind = typeof value;
    if (value === null || (kind !== 'string' && kind !== 'number' && kind !== 'boolean')) {
      fail(ERROR_CODES.INVALID_INPUT, `input.${key} must be a string, number, or boolean`);
    }
    if (kind === 'number' && !Number.isFinite(value)) {
      fail(ERROR_CODES.INVALID_INPUT, `input.${key} must be finite`);
    }
    parts.push(`${key}:${String(value)}`);
  }
  return parts.join(',');
}

function toDigest(value) {
  const hex = value.toString(16);
  return hex.length >= 8 ? hex : (`00000000${hex}`).slice(-8);
}

function transcriptDigest(gameId, seed, transcript) {
  let text = `${gameId}|${seed}`;
  for (let i = 0; i < transcript.length; i += 1) text += `|${transcript[i]}`;
  return toDigest(hashSeed(text));
}

function rewardCanon(reward) {
  if (reward === null || typeof reward !== 'object' || Array.isArray(reward)) {
    fail(ERROR_CODES.INVALID_STATE, 'reward must be a plain object');
  }
  if (reward.kind === 'resource') {
    return `resource:${reward.resource}:${reward.amount}`;
  }
  if (reward.kind === 'item') {
    return `item:${reward.itemId || ''}:${reward.conditionId || ''}:${reward.instanceId || ''}`;
  }
  if (reward.kind === 'infra-damage') {
    return `infra:${reward.tag}:${reward.reduction}:${reward.assetId || ''}:${reward.edgeId || ''}`;
  }
  fail(ERROR_CODES.INVALID_STATE, `unsupported reward kind ${reward.kind}`, { kind: reward.kind });
  return '';
}

function resultDigest(gameId, seed, score, rewards, transcript) {
  let text = `${gameId}|${seed}|${score}|${transcript}`;
  for (let i = 0; i < rewards.length; i += 1) text += `|${rewardCanon(rewards[i])}`;
  return toDigest(hashSeed(text));
}

function rationale(prefix) {
  return `${prefix} ${OFFLINE_BONUS_RATIONALE}`;
}

function copyState(state, gameId) {
  assertPlainObject(state, 'state', ERROR_CODES.INVALID_STATE);
  if (state.gameId !== gameId) {
    fail(ERROR_CODES.INVALID_STATE, `state is not ${gameId}`);
  }
  return clonePlain(state);
}

function clampInt(value, lo, hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

module.exports = {
  ERROR_CODES,
  FORBIDDEN_INPUT_KEYS,
  OFFLINE_BONUS_RATIONALE,
  MinigameError,
  fail,
  assertPlainObject,
  clonePlain,
  freezeDeep,
  normalizeSeed,
  hashSeed,
  rngFor,
  readOptions,
  optionalId,
  rejectForbiddenInputKeys,
  canonicalInput,
  transcriptDigest,
  resultDigest,
  rationale,
  copyState,
  clampInt,
};
