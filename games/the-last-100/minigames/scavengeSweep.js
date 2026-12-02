'use strict';

/**
 * Scavenge Sweep scoring stub.
 *
 * Eight timed lanes. Tap (`sweep`) or drag the published lane, or `pass`.
 * The step budget is the timer. Score maps through a grant table to
 * spare-parts (scrap) and food. No kernel writes.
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

const ID = 'scavenge-sweep';
const TIME_LIMIT = 8;
const LANES = 3;
const KINDS = Object.freeze(['food', 'spare-parts', 'food', 'spare-parts', 'hazard']);

const GRANT_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 19, resources: Object.freeze([]) }),
  Object.freeze({
    minScore: 20,
    maxScore: 49,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'scrap' }),
    ]),
  }),
  Object.freeze({
    minScore: 50,
    maxScore: 79,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'scrap' }),
      Object.freeze({ resource: 'food', amount: 1, label: 'food' }),
    ]),
  }),
  Object.freeze({
    minScore: 80,
    maxScore: 100,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 2, label: 'scrap' }),
      Object.freeze({ resource: 'food', amount: 2, label: 'food' }),
    ]),
  }),
]);

const RATIONALE = rationale('Scavenge Sweep maps a timed lane score onto spare-parts (scrap) and food.');

function spawnFromSeed(seed) {
  const next = rngFor('scavenge', seed);
  const spawns = [];
  for (let step = 0; step < TIME_LIMIT; step += 1) {
    spawns.push({
      step,
      lane: next() % LANES,
      kind: KINDS[next() % KINDS.length],
    });
  }
  return spawns;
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

function readSpawns(options, seed) {
  if (options.spawns === undefined) {
    return { spawns: spawnFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.spawns) || options.spawns.length !== TIME_LIMIT) {
    fail(ERROR_CODES.INVALID_INPUT, `spawns must be an array of ${TIME_LIMIT} lanes`);
  }
  const spawns = [];
  for (let i = 0; i < options.spawns.length; i += 1) {
    const row = options.spawns[i];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail(ERROR_CODES.INVALID_INPUT, `spawns[${i}] must be a plain object`);
    }
    if (row.step !== i) fail(ERROR_CODES.INVALID_INPUT, `spawns[${i}].step must be ${i}`);
    if (!Number.isInteger(row.lane) || row.lane < 0 || row.lane >= LANES) {
      fail(ERROR_CODES.INVALID_INPUT, `spawns[${i}].lane must be 0, 1, or 2`);
    }
    if (KINDS.indexOf(row.kind) === -1 && row.kind !== 'hazard') {
      fail(ERROR_CODES.INVALID_INPUT, `spawns[${i}].kind is not a scavenge lane`);
    }
    if (row.kind !== 'food' && row.kind !== 'spare-parts' && row.kind !== 'hazard') {
      fail(ERROR_CODES.INVALID_INPUT, `spawns[${i}].kind is not a scavenge lane`);
    }
    spawns.push({ step: i, lane: row.lane, kind: row.kind });
  }
  return { spawns, boardSource: 'override' };
}

function pointsFor(spawn, lane) {
  if (lane === null || lane !== spawn.lane) return { points: 0, outcome: 'miss' };
  if (spawn.kind === 'hazard') return { points: -5, outcome: 'hazard' };
  if (spawn.kind === 'food') return { points: 10, outcome: 'food' };
  return { points: 15, outcome: 'spare-parts' };
}

function resourcesForScore(score) {
  for (let i = 0; i < GRANT_TABLE.length; i += 1) {
    const row = GRANT_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return copyResources(row.resources);
  }
  fail(ERROR_CODES.INVALID_STATE, `no scavenge grant for score ${score}`);
  return [];
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const board = readSpawns(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    step: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'steps',
    boardSource: board.boardSource,
    board: { spawns: board.spawns },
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
    fail(ERROR_CODES.TIME_EXPIRED, 'scavenge step budget is spent');
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input must be a plain object');
  }
  rejectForbiddenInputKeys(input);
  const type = input.type;
  if (type !== 'sweep' && type !== 'drag' && type !== 'pass') {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be sweep, drag, or pass');
  }
  if (!Number.isInteger(input.step)) {
    fail(ERROR_CODES.INVALID_INPUT, 'input.step must be an integer');
  }
  if (input.step !== next.step) {
    fail(ERROR_CODES.STEP_OUT_OF_ORDER, 'input.step must be the next scavenge step', {
      expected: next.step,
      step: input.step,
    });
  }
  let lane = null;
  if (type !== 'pass') {
    if (!Number.isInteger(input.lane) || input.lane < 0 || input.lane >= LANES) {
      fail(ERROR_CODES.INVALID_INPUT, 'lane must be 0, 1, or 2');
    }
    lane = input.lane;
  }
  const spawn = next.board.spawns[next.step];
  const scored = pointsFor(spawn, lane);
  next.resolutions.push({
    step: next.step,
    type,
    lane,
    outcome: scored.outcome,
    points: scored.points,
  });
  next.inputs.push({
    type,
    step: input.step,
    lane: type === 'pass' ? null : lane,
  });
  next.transcript.push(canonicalInput(input));
  next.step += 1;
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  if (!Array.isArray(next.resolutions) || next.resolutions.length !== next.step) {
    fail(ERROR_CODES.INVALID_STATE, 'scavenge resolutions do not match step');
  }
  let raw = 0;
  for (let i = 0; i < next.resolutions.length; i += 1) raw += next.resolutions[i].points;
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
  GRANT_TABLE,
  RATIONALE,
  createGame,
  applyInput,
  finish,
};
