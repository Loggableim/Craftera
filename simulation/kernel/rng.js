'use strict';

const { sha256Hex } = require('./sha256');
const { canonicalJson } = require('./canonical');
const { KernelError, fail } = require('./errors');

/**
 * xoshiro128** seeded by SHA-256.
 * The running state is four uint32 values inside canonical world state.
 * A zero state would lock the generator; the seed hash is required to avoid it,
 * and a zero result is still replaced.
 */
const RNG_ALGORITHM = 'xoshiro128**';
const SEED_PREFIX = 'craftera-sim-seed-v1\0';

function normalizeSeed(seed) {
  if (seed === undefined) return 0;
  if (typeof seed === 'number' && Number.isSafeInteger(seed)) {
    return seed === 0 ? 0 : seed;
  }
  if (typeof seed !== 'string') {
    fail('invalid-seed', 'seed must be a safe integer or a non-empty string');
  }
  if (seed.length === 0) {
    fail('invalid-seed', 'seed string must not be empty');
  }
  if (seed.length > 1024) {
    fail('invalid-seed', 'seed string must be at most 1024 characters');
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

function seedLabel(seed) {
  return typeof seed === 'number' ? `n:${seed}` : `s:${seed}`;
}

function rotl(x, k) {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

/**
 * @param {number|string} seed
 * @returns {{algorithm: string, s: number[]}}
 */
function createInitialRngState(seed) {
  const hex = sha256Hex(SEED_PREFIX + seedLabel(seed));
  const s = [];
  for (let i = 0; i < 4; i += 1) {
    s.push(parseInt(hex.slice(i * 8, i * 8 + 8), 16) >>> 0);
  }
  if (s[0] === 0 && s[1] === 0 && s[2] === 0 && s[3] === 0) {
    s[0] = 1;
  }
  return {
    algorithm: RNG_ALGORITHM,
    s,
  };
}

/**
 * One xoshiro128** step. Does not mutate `s`.
 * @param {number[]} s
 * @returns {{value: number, state: number[]}}
 */
function nextUint32(s) {
  const s0 = s[0] >>> 0;
  const s1 = s[1] >>> 0;
  const s2 = s[2] >>> 0;
  const s3 = s[3] >>> 0;
  const result = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
  const t = (s1 << 9) >>> 0;
  const mixed2 = (s2 ^ s0) >>> 0;
  const mixed3 = (s3 ^ s1) >>> 0;
  const next1 = (s1 ^ mixed2) >>> 0;
  const next0 = (s0 ^ mixed3) >>> 0;
  const next2 = (mixed2 ^ t) >>> 0;
  const next3 = rotl(mixed3, 11);
  return {
    value: result,
    state: [next0, next1, next2, next3],
  };
}

/**
 * @param {number[]} s
 * @param {number} count
 * @returns {{values: number[], state: number[]}}
 */
function drawUint32s(s, count) {
  const values = [];
  let state = s;
  for (let i = 0; i < count; i += 1) {
    const next = nextUint32(state);
    values.push(next.value);
    state = next.state;
  }
  return { values, state };
}

module.exports = {
  RNG_ALGORITHM,
  SEED_PREFIX,
  normalizeSeed,
  seedLabel,
  createInitialRngState,
  nextUint32,
  drawUint32s,
};
