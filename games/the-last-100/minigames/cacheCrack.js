'use strict';

/**
 * Cache Crack scoring stub.
 *
 * Five lock dials. Seed publishes a target code [0-3]^5. Each correct dial
 * is +20. Score maps onto electronics, spare-parts, and construction-material.
 * Top band may include a one-time Gold find (amount 1). No kernel writes.
 */

const {
  ERROR_CODES,
  fail,
  freezeDeep,
  normalizeSeed,
  rngFor,
  readOptions,
  rejectForbiddenInputKeys,
  canonicalInput,
  transcriptDigest,
  resultDigest,
  rationale,
  copyState,
} = require('./shared');

const ID = 'cache-crack';
const DIAL_COUNT = 5;
const DIAL_MAX = 3;
const POINTS_PER_HIT = 20;

const GRANT_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 19, resources: Object.freeze([]) }),
  Object.freeze({
    minScore: 20,
    maxScore: 39,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
    ]),
  }),
  Object.freeze({
    minScore: 40,
    maxScore: 59,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
      Object.freeze({ resource: 'electronics', amount: 1, label: 'electronics' }),
    ]),
  }),
  Object.freeze({
    minScore: 60,
    maxScore: 79,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
      Object.freeze({ resource: 'electronics', amount: 1, label: 'electronics' }),
      Object.freeze({ resource: 'construction-material', amount: 1, label: 'construction-material' }),
    ]),
  }),
  Object.freeze({
    minScore: 80,
    maxScore: 100,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 2, label: 'spare-parts' }),
      Object.freeze({ resource: 'electronics', amount: 2, label: 'electronics' }),
      Object.freeze({ resource: 'construction-material', amount: 1, label: 'construction-material' }),
      Object.freeze({ resource: 'gold', amount: 1, label: 'gold-find' }),
    ]),
  }),
]);

const RATIONALE = rationale(
  'Cache Crack maps five dial matches onto electronics, spare-parts, construction-material, and an optional Gold find.',
);

function codeFromSeed(seed) {
  const next = rngFor('cache', seed);
  const code = [];
  for (let dial = 0; dial < DIAL_COUNT; dial += 1) {
    code.push(next() % (DIAL_MAX + 1));
  }
  return code;
}

function copyResources(resources) {
  const copy = [];
  for (let i = 0; i < resources.length; i += 1) {
    copy.push({
      resource: resources[i].resource,
      amount: resources[i].amount,
      label: resources[i].label,
    });
  }
  return copy;
}

function readCode(options, seed) {
  if (options.code === undefined) {
    return { code: codeFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.code) || options.code.length !== DIAL_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, `code must be an array of ${DIAL_COUNT} dials`);
  }
  const code = [];
  for (let i = 0; i < options.code.length; i += 1) {
    const value = options.code[i];
    if (!Number.isInteger(value) || value < 0 || value > DIAL_MAX) {
      fail(ERROR_CODES.INVALID_INPUT, `code[${i}] must be an integer from 0 to ${DIAL_MAX}`);
    }
    code.push(value);
  }
  return { code, boardSource: 'override' };
}

function resourcesForScore(score) {
  for (let i = 0; i < GRANT_TABLE.length; i += 1) {
    const row = GRANT_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return copyResources(row.resources);
  }
  fail(ERROR_CODES.INVALID_STATE, `no cache grant for score ${score}`);
  return [];
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readCode(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    step: 0,
    timeLimit: DIAL_COUNT,
    timeUnit: 'steps',
    confirmed: false,
    boardSource: board.boardSource,
    board: {
      code: board.code,
      dialMax: DIAL_MAX,
      dialCount: DIAL_COUNT,
    },
    dials: [null, null, null, null, null],
    resolutions: [],
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.confirmed || next.step >= next.timeLimit) {
    fail(ERROR_CODES.TIME_EXPIRED, 'cache dial budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  const type = input.type;
  if (type !== 'set' && type !== 'confirm') {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be set or confirm');
  }

  if (type === 'confirm') {
    next.confirmed = true;
    next.inputs.push({ type: 'confirm' });
    next.transcript.push(canonicalInput(input));
    return freezeDeep(next);
  }

  if (!Number.isInteger(input.step)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.step must be an integer');
  }
  if (input.step !== next.step) {
    fail(ERROR_CODES.STEP_OUT_OF_ORDER, 'input.step must be the next cache step', {
      expected: next.step,
      step: input.step,
    });
  }
  if (!Number.isInteger(input.dial) || input.dial < 0 || input.dial >= DIAL_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, 'dial must be 0 through 4');
  }
  if (input.dial !== next.step) {
    fail(ERROR_CODES.INVALID_INPUT, 'dial must match the current step');
  }
  if (!Number.isInteger(input.value) || input.value < 0 || input.value > DIAL_MAX) {
    fail(ERROR_CODES.INVALID_INPUT, `value must be an integer from 0 to ${DIAL_MAX}`);
  }
  const target = next.board.code[input.dial];
  const hit = input.value === target;
  next.dials[input.dial] = input.value;
  next.resolutions.push({
    step: next.step,
    dial: input.dial,
    value: input.value,
    target,
    hit,
    points: hit ? POINTS_PER_HIT : 0,
  });
  next.inputs.push({
    type: 'set',
    step: input.step,
    dial: input.dial,
    value: input.value,
  });
  next.transcript.push(canonicalInput(input));
  next.step += 1;
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  if (!next.confirmed && next.step < next.timeLimit) {
    fail(ERROR_CODES.INVALID_STATE, 'cache requires five dial sets or confirm');
  }
  let score = 0;
  for (let dial = 0; dial < DIAL_COUNT; dial += 1) {
    const value = next.dials[dial];
    if (value !== null && value === next.board.code[dial]) score += POINTS_PER_HIT;
  }
  const resources = resourcesForScore(score);
  const rewards = [];
  for (let i = 0; i < resources.length; i += 1) {
    rewards.push({
      kind: 'resource',
      resource: resources[i].resource,
      amount: resources[i].amount,
      label: resources[i].label,
    });
  }
  const transcript = transcriptDigest(ID, next.seed, next.transcript);
  return freezeDeep({
    gameId: ID,
    seed: next.seed,
    score,
    scoreScale: 'points-0-100',
    rewards,
    leaderboardSafe: false,
    rationale: RATIONALE,
    deterministic: true,
    boardSource: next.boardSource,
    optional: true,
    mandatoryForSurvival: false,
    appliedToKernel: false,
    playable: false,
    product: false,
    confirmed: next.confirmed === true,
    inputCount: next.inputs.length,
    timeLimit: next.timeLimit,
    timeUnit: next.timeUnit,
    stepsResolved: next.step,
    transcriptDigest: transcript,
    resultDigest: resultDigest(ID, next.seed, score, rewards, transcript),
  });
}

module.exports = {
  id: ID,
  DIAL_COUNT,
  DIAL_MAX,
  POINTS_PER_HIT,
  GRANT_TABLE,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
