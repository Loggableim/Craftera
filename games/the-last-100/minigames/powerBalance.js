'use strict';

/**
 * Power Balance scoring stub.
 *
 * Eight brownout steps. Each nudge (-1, 0, or 1) plus the seeded drift
 * moves a needle. Steps spent inside the green band are the score.
 * Fuel grants are a score table. No kernel writes.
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
  clampInt,
} = require('./shared');

const ID = 'power-balance';
const TIME_LIMIT = 8;
const NUDGE = 8;
const GREEN_MIN = -15;
const GREEN_MAX = 15;

const FUEL_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 3, amount: 0 }),
  Object.freeze({ minScore: 4, maxScore: 6, amount: 1 }),
  Object.freeze({ minScore: 7, maxScore: 8, amount: 2 }),
]);

const RATIONALE = rationale('Power Balance maps brownout needle steps onto fuel grants.');

function driftsFromSeed(seed) {
  const next = rngFor('power', seed);
  const drifts = [];
  for (let step = 0; step < TIME_LIMIT; step += 1) {
    drifts.push((next() % 25) - 12);
  }
  return drifts;
}

function readDrifts(options, seed) {
  if (options.drifts === undefined) {
    return { drifts: driftsFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.drifts) || options.drifts.length !== TIME_LIMIT) {
    fail(ERROR_CODES.INVALID_INPUT, `drifts must be ${TIME_LIMIT} integers`);
  }
  const drifts = [];
  for (let i = 0; i < options.drifts.length; i += 1) {
    const value = options.drifts[i];
    if (!Number.isInteger(value) || value < -100 || value > 100) {
      fail(ERROR_CODES.INVALID_INPUT, `drifts[${i}] must be an integer from -100 to 100`);
    }
    drifts.push(value);
  }
  return { drifts, boardSource: 'override' };
}

function fuelFor(score) {
  for (let i = 0; i < FUEL_TABLE.length; i += 1) {
    const row = FUEL_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return row.amount;
  }
  fail(ERROR_CODES.INVALID_STATE, `no fuel grant for score ${score}`);
  return 0;
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readDrifts(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    step: 0,
    needle: 0,
    greenSteps: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'steps',
    boardSource: board.boardSource,
    board: {
      drifts: board.drifts,
      greenMin: GREEN_MIN,
      greenMax: GREEN_MAX,
      nudge: NUDGE,
    },
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.step >= next.timeLimit) {
    fail(ERROR_CODES.TIME_EXPIRED, 'power step budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  if (input.type !== 'nudge') fail(ERROR_CODES.INVALID_INPUT, 'input.type must be nudge');
  if (input.direction !== -1 && input.direction !== 0 && input.direction !== 1) {
    fail(ERROR_CODES.INVALID_INPUT, 'direction must be -1, 0, or 1');
  }
  const drift = next.board.drifts[next.step];
  next.needle = clampInt(next.needle + drift + (input.direction * NUDGE), -100, 100);
  if (next.needle >= GREEN_MIN && next.needle <= GREEN_MAX) next.greenSteps += 1;
  next.inputs.push({ type: 'nudge', direction: input.direction });
  next.transcript.push(canonicalInput(input));
  next.step += 1;
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  if (!Number.isInteger(next.greenSteps) || next.greenSteps < 0 || next.greenSteps > next.step) {
    fail(ERROR_CODES.INVALID_STATE, 'power greenSteps do not match the steps played');
  }
  const score = next.greenSteps;
  const amount = fuelFor(score);
  const rewards = [];
  if (amount > 0) {
    rewards.push({
      kind: 'resource',
      resource: 'fuel',
      amount,
      label: 'generator-fuel',
    });
  }
  const transcript = transcriptDigest(ID, next.seed, next.transcript);
  return freezeDeep({
    gameId: ID,
    seed: next.seed,
    score,
    scoreScale: 'green-steps-0-8',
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
  TIME_LIMIT,
  FUEL_TABLE,
  GREEN_MIN,
  GREEN_MAX,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
