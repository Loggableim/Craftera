'use strict';

/**
 * Raid Hold scoring stub.
 *
 * Five waves. Seed publishes pressure 1–3 per wave. Each step the host
 * (or Godot demo) chooses place_turret, reinforce, or hold_fire.
 * Score maps onto ammunition and spare-parts. No kernel writes.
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

const ID = 'raid-hold';
const TIME_LIMIT = 5;
const WAVE_COUNT = 5;
const CHOICES = Object.freeze(['place_turret', 'reinforce', 'hold_fire']);
const PRESSURES = Object.freeze([1, 2, 3]);

/** Points by choice × pressure. Max per wave 20 → 100 over five waves. */
const POINTS = Object.freeze({
  place_turret: Object.freeze({ 1: 10, 2: 16, 3: 20 }),
  reinforce: Object.freeze({ 1: 12, 2: 20, 3: 14 }),
  hold_fire: Object.freeze({ 1: 20, 2: 8, 3: -5 }),
});

const GRANT_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 19, resources: Object.freeze([]) }),
  Object.freeze({
    minScore: 20,
    maxScore: 49,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
    ]),
  }),
  Object.freeze({
    minScore: 50,
    maxScore: 79,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
      Object.freeze({ resource: 'ammunition', amount: 1, label: 'ammunition' }),
    ]),
  }),
  Object.freeze({
    minScore: 80,
    maxScore: 100,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 2, label: 'spare-parts' }),
      Object.freeze({ resource: 'ammunition', amount: 2, label: 'ammunition' }),
    ]),
  }),
]);

const RATIONALE = rationale(
  'Raid Hold maps five wave choices onto ammunition and spare-parts.',
);

function wavesFromSeed(seed) {
  const next = rngFor('raid', seed);
  const waves = [];
  for (let wave = 0; wave < WAVE_COUNT; wave += 1) {
    waves.push({
      wave,
      pressure: PRESSURES[next() % PRESSURES.length],
    });
  }
  return waves;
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

function readWaves(options, seed) {
  if (options.waves === undefined) {
    return { waves: wavesFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.waves) || options.waves.length !== WAVE_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, `waves must be an array of ${WAVE_COUNT} rows`);
  }
  const waves = [];
  for (let i = 0; i < options.waves.length; i += 1) {
    const row = options.waves[i];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail(ERROR_CODES.INVALID_INPUT, `waves[${i}] must be a plain object`);
    }
    const pressure = row.pressure;
    if (!Number.isInteger(pressure) || PRESSURES.indexOf(pressure) === -1) {
      fail(ERROR_CODES.INVALID_INPUT, `waves[${i}].pressure must be 1, 2, or 3`);
    }
    waves.push({ wave: i, pressure });
  }
  return { waves, boardSource: 'override' };
}

function resourcesForScore(score) {
  for (let i = 0; i < GRANT_TABLE.length; i += 1) {
    const row = GRANT_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return copyResources(row.resources);
  }
  fail(ERROR_CODES.INVALID_STATE, `no raid grant for score ${score}`);
  return [];
}

function pointsFor(choice, pressure) {
  const table = POINTS[choice];
  if (!table) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be place_turret, reinforce, or hold_fire');
  }
  return table[pressure];
}

function outcomeFor(choice, pressure, points) {
  if (choice === 'hold_fire' && pressure === 3) return 'breach';
  if (points >= 16) return 'held';
  if (points >= 10) return 'scarred';
  return 'strained';
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readWaves(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    step: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'steps',
    boardSource: board.boardSource,
    board: {
      waves: board.waves,
      waveCount: WAVE_COUNT,
    },
    resolutions: [],
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.step >= next.timeLimit) {
    fail(ERROR_CODES.TIME_EXPIRED, 'raid wave budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  const type = input.type;
  if (CHOICES.indexOf(type) === -1) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be place_turret, reinforce, or hold_fire');
  }
  if (!Number.isInteger(input.step)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.step must be an integer');
  }
  if (input.step !== next.step) {
    fail(ERROR_CODES.STEP_OUT_OF_ORDER, 'input.step must be the next raid step', {
      expected: next.step,
      step: input.step,
    });
  }
  if (!Number.isInteger(input.wave) || input.wave !== next.step) {
    fail(ERROR_CODES.INVALID_INPUT, 'wave must match the current step');
  }
  const pressure = next.board.waves[next.step].pressure;
  const points = pointsFor(type, pressure);
  const outcome = outcomeFor(type, pressure, points);
  next.resolutions.push({
    step: next.step,
    wave: input.wave,
    type,
    pressure,
    outcome,
    points,
  });
  next.inputs.push({
    type,
    step: input.step,
    wave: input.wave,
  });
  next.transcript.push(canonicalInput(input));
  next.step += 1;
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  if (next.step < next.timeLimit) {
    fail(ERROR_CODES.INVALID_STATE, 'raid requires five wave choices');
  }
  let raw = 0;
  for (let i = 0; i < next.resolutions.length; i += 1) {
    raw += next.resolutions[i].points;
  }
  const score = clampInt(raw, 0, 100);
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
  WAVE_COUNT,
  CHOICES,
  PRESSURES,
  POINTS,
  GRANT_TABLE,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
