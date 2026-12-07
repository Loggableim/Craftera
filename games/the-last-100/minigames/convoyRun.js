'use strict';

/**
 * Convoy Run scoring stub.
 *
 * Six wasteland route segments driven by an electric convoy vehicle.
 * Each segment takes one deterministic choice (safe, push, greed) or a
 * presenter-triggered timeout. Tracks battery (electric power), hull, and
 * cargo without creating any fuel resource. No kernel writes.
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

const ID = 'convoy-run';
const TIME_LIMIT = 6;
const SEGMENT_COUNT = 6;

const SEGMENT_KINDS = Object.freeze([
  'ash-flats',
  'wreck-pile',
  'raider-ambush',
  'solar-relay',
  'dust-squall',
  'bridge-chasm',
]);

const CHOICE_IDS = Object.freeze(['safe', 'push', 'greed']);

const VEHICLES = Object.freeze({
  'buggy-mk1': Object.freeze({
    id: 'buggy-mk1',
    name: 'Buggy Mk-I',
    unlockMode: 'starter',
    goldCost: 0,
    achievementRuns: 0,
    achievementMinHullPct: 0,
    powerCost: 6,
    batteryMax: 100,
    hullMax: 100,
    cargoCap: 6,
    timerSeconds: 6.5,
    armorBonus: 0,
  }),
  'ash-runner': Object.freeze({
    id: 'ash-runner',
    name: 'Ash Runner',
    unlockMode: 'gold',
    goldCost: 35,
    achievementRuns: 0,
    achievementMinHullPct: 0,
    powerCost: 5,
    batteryMax: 110,
    hullMax: 105,
    cargoCap: 8,
    timerSeconds: 8.0,
    armorBonus: 2,
  }),
  'volt-hauler': Object.freeze({
    id: 'volt-hauler',
    name: 'Volt Hauler',
    unlockMode: 'gold',
    goldCost: 60,
    achievementRuns: 0,
    achievementMinHullPct: 0,
    powerCost: 7,
    batteryMax: 120,
    hullMax: 125,
    cargoCap: 12,
    timerSeconds: 6.5,
    armorBonus: 4,
  }),
  'iron-vanguard': Object.freeze({
    id: 'iron-vanguard',
    name: 'Iron Vanguard',
    unlockMode: 'achievement',
    goldCost: 0,
    achievementRuns: 3,
    achievementMinHullPct: 75,
    powerCost: 6,
    batteryMax: 115,
    hullMax: 150,
    cargoCap: 10,
    timerSeconds: 7.5,
    armorBonus: 7,
  }),
});

const VEHICLE_IDS = Object.freeze([
  'buggy-mk1',
  'ash-runner',
  'volt-hauler',
  'iron-vanguard',
]);

const GRANT_TABLE = Object.freeze([
  Object.freeze({ minScore: 0, maxScore: 19, resources: Object.freeze([]) }),
  Object.freeze({
    minScore: 20,
    maxScore: 49,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 1, label: 'spare-parts' }),
      Object.freeze({ resource: 'metal', amount: 1, label: 'metal' }),
    ]),
  }),
  Object.freeze({
    minScore: 50,
    maxScore: 79,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 2, label: 'spare-parts' }),
      Object.freeze({ resource: 'metal', amount: 1, label: 'metal' }),
      Object.freeze({ resource: 'electronics', amount: 1, label: 'electronics' }),
    ]),
  }),
  Object.freeze({
    minScore: 80,
    maxScore: 100,
    resources: Object.freeze([
      Object.freeze({ resource: 'spare-parts', amount: 2, label: 'spare-parts' }),
      Object.freeze({ resource: 'metal', amount: 2, label: 'metal' }),
      Object.freeze({ resource: 'electronics', amount: 2, label: 'electronics' }),
      Object.freeze({ resource: 'construction-material', amount: 1, label: 'construction-material' }),
    ]),
  }),
]);

// Base deltas per segment kind and choice: { battery, hull, cargo }
const SEGMENT_OUTCOMES = Object.freeze({
  'ash-flats': Object.freeze({
    safe: Object.freeze({ battery: -10, hull: 0, cargo: 1 }),
    push: Object.freeze({ battery: -14, hull: -4, cargo: 2 }),
    greed: Object.freeze({ battery: -18, hull: -10, cargo: 3 }),
  }),
  'wreck-pile': Object.freeze({
    safe: Object.freeze({ battery: -11, hull: -3, cargo: 1 }),
    push: Object.freeze({ battery: -15, hull: -9, cargo: 2 }),
    greed: Object.freeze({ battery: -19, hull: -16, cargo: 3 }),
  }),
  'raider-ambush': Object.freeze({
    safe: Object.freeze({ battery: -14, hull: -6, cargo: 0 }),
    push: Object.freeze({ battery: -16, hull: -12, cargo: 2 }),
    greed: Object.freeze({ battery: -20, hull: -20, cargo: 3 }),
  }),
  'solar-relay': Object.freeze({
    safe: Object.freeze({ battery: 18, hull: 0, cargo: 0 }),
    push: Object.freeze({ battery: 10, hull: -4, cargo: 1 }),
    greed: Object.freeze({ battery: -6, hull: -10, cargo: 3 }),
  }),
  'dust-squall': Object.freeze({
    safe: Object.freeze({ battery: -12, hull: -2, cargo: 1 }),
    push: Object.freeze({ battery: -16, hull: -10, cargo: 2 }),
    greed: Object.freeze({ battery: -21, hull: -15, cargo: 3 }),
  }),
  'bridge-chasm': Object.freeze({
    safe: Object.freeze({ battery: -11, hull: -4, cargo: 1 }),
    push: Object.freeze({ battery: -17, hull: -11, cargo: 2 }),
    greed: Object.freeze({ battery: -20, hull: -18, cargo: 3 }),
  }),
});

const RATIONALE = rationale(
  'Convoy Run maps six electric-vehicle wasteland segments onto spare-parts, metal, electronics, and construction-material.',
);

function getVehicle(vehicleId) {
  const id = vehicleId === undefined || vehicleId === null ? 'buggy-mk1' : vehicleId;
  if (typeof id !== 'string' || !VEHICLES[id]) {
    fail(ERROR_CODES.INVALID_INPUT, `unknown convoy vehicle ${id}`);
  }
  return VEHICLES[id];
}

function segmentsFromSeed(seed) {
  const next = rngFor('convoy', seed);
  const segments = [];
  for (let i = 0; i < SEGMENT_COUNT; i += 1) {
    segments.push({
      segment: i,
      kind: SEGMENT_KINDS[next() % SEGMENT_KINDS.length],
    });
  }
  return segments;
}

function readSegments(options, seed) {
  if (options.segments === undefined) {
    return { segments: segmentsFromSeed(seed), boardSource: 'seed' };
  }
  if (!Array.isArray(options.segments) || options.segments.length !== SEGMENT_COUNT) {
    fail(ERROR_CODES.INVALID_INPUT, `segments must be an array of ${SEGMENT_COUNT}`);
  }
  const segments = [];
  for (let i = 0; i < options.segments.length; i += 1) {
    const row = options.segments[i];
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      fail(ERROR_CODES.INVALID_INPUT, `segments[${i}] must be a plain object`);
    }
    if (row.segment !== i) {
      fail(ERROR_CODES.INVALID_INPUT, `segments[${i}].segment must be ${i}`);
    }
    if (SEGMENT_KINDS.indexOf(row.kind) === -1) {
      fail(ERROR_CODES.INVALID_INPUT, `segments[${i}].kind is not a convoy segment`);
    }
    segments.push({ segment: i, kind: row.kind });
  }
  return { segments, boardSource: 'override' };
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

function resourcesForScore(score) {
  for (let i = 0; i < GRANT_TABLE.length; i += 1) {
    const row = GRANT_TABLE[i];
    if (score >= row.minScore && score <= row.maxScore) return copyResources(row.resources);
  }
  fail(ERROR_CODES.INVALID_STATE, `no convoy grant for score ${score}`);
  return [];
}

function resolveSegmentStep(kind, action, vehicle, currentBattery) {
  if (action === 'timeout') {
    const rawDamage = Math.max(6, 18 - vehicle.armorBonus);
    return {
      outcome: 'timeout',
      batteryDelta: -14,
      hullDelta: -rawDamage,
      cargoDelta: 0,
    };
  }
  const table = SEGMENT_OUTCOMES[kind] || SEGMENT_OUTCOMES['ash-flats'];
  const base = table[action] || table.safe;
  let hullDelta = base.hull;
  if (hullDelta < 0) {
    hullDelta = Math.min(0, hullDelta + vehicle.armorBonus);
  }
  let cargoDelta = base.cargo;
  let batteryDelta = base.battery;
  // Emergency limp mode when battery is already depleted.
  if (currentBattery <= 0 && batteryDelta < 0) {
    hullDelta -= 8;
    cargoDelta = Math.max(0, cargoDelta - 1);
  }
  return {
    outcome: action,
    batteryDelta,
    hullDelta,
    cargoDelta,
  };
}

function createGame(seed, options) {
  const normalized = normalizeSeed(seed);
  const opts = readOptions(options);
  const vehicle = getVehicle(opts.vehicleId);
  const board = readSegments(opts, normalized);
  return freezeDeep({
    gameId: ID,
    seed: normalized,
    vehicleId: vehicle.id,
    step: 0,
    timeLimit: TIME_LIMIT,
    timeUnit: 'steps',
    boardSource: board.boardSource,
    board: { segments: board.segments },
    battery: vehicle.batteryMax,
    batteryMax: vehicle.batteryMax,
    hull: vehicle.hullMax,
    hullMax: vehicle.hullMax,
    cargo: 0,
    cargoCap: vehicle.cargoCap,
    powerCost: vehicle.powerCost,
    wrecked: false,
    resolutions: [],
    inputs: [],
    transcript: [],
    optional: true,
    mandatoryForSurvival: false,
  });
}

function applyInput(state, input) {
  const next = copyState(state, ID);
  if (next.step >= next.timeLimit || next.wrecked) {
    fail(ERROR_CODES.TIME_EXPIRED, 'convoy run is already finished');
  }
  rejectForbiddenInputKeys(input);
  if (input.type !== 'choose' && input.type !== 'timeout') {
    fail(ERROR_CODES.INVALID_INPUT, 'input.type must be choose or timeout');
  }
  if (!Number.isInteger(input.step) || input.step !== next.step) {
    fail(ERROR_CODES.STEP_OUT_OF_ORDER, `input.step must be ${next.step}`);
  }
  let action = 'timeout';
  if (input.type === 'choose') {
    if (typeof input.choice !== 'string' || CHOICE_IDS.indexOf(input.choice) === -1) {
      fail(ERROR_CODES.INVALID_INPUT, 'input.choice must be safe, push, or greed');
    }
    action = input.choice;
  }
  const vehicle = getVehicle(next.vehicleId);
  const seg = next.board.segments[next.step];
  const stepResult = resolveSegmentStep(seg.kind, action, vehicle, next.battery);

  next.battery = clampInt(next.battery + stepResult.batteryDelta, 0, next.batteryMax);
  next.hull = clampInt(next.hull + stepResult.hullDelta, 0, next.hullMax);
  next.cargo = clampInt(next.cargo + stepResult.cargoDelta, 0, next.cargoCap);

  const wrecked = next.hull <= 0;
  next.wrecked = wrecked;

  next.resolutions.push({
    step: next.step,
    kind: seg.kind,
    type: input.type,
    choice: action,
    outcome: stepResult.outcome,
    batteryDelta: stepResult.batteryDelta,
    hullDelta: stepResult.hullDelta,
    cargoDelta: stepResult.cargoDelta,
    batteryAfter: next.battery,
    hullAfter: next.hull,
    cargoAfter: next.cargo,
  });

  const recorded = input.type === 'choose'
    ? { type: 'choose', choice: action, step: input.step }
    : { type: 'timeout', step: input.step };
  next.inputs.push(recorded);
  next.transcript.push(canonicalInput(input));
  next.step = wrecked ? next.timeLimit : next.step + 1;
  return freezeDeep(next);
}

function finish(state) {
  const next = copyState(state, ID);
  const cargoPct = next.cargoCap > 0 ? Math.floor((next.cargo * 100) / next.cargoCap) : 0;
  const hullPct = next.hullMax > 0 ? Math.floor((next.hull * 100) / next.hullMax) : 0;
  const batteryPct = next.batteryMax > 0 ? Math.floor((next.battery * 100) / next.batteryMax) : 0;
  let raw = Math.floor((cargoPct * 55 + hullPct * 35 + batteryPct * 10) / 100);
  if (next.wrecked || next.hull <= 0) {
    raw = Math.min(raw, 35);
  }
  const score = clampInt(raw, 0, 100);
  const resources = resourcesForScore(score);
  const rewards = resources.map((grant) => ({
    kind: 'resource',
    resource: grant.resource,
    amount: grant.amount,
    label: grant.label,
  }));
  const tDigest = transcriptDigest(ID, next.seed, next.transcript);
  const rDigest = resultDigest(ID, next.seed, score, rewards, tDigest);
  const cleanFinish = !next.wrecked && next.step >= next.timeLimit && hullPct >= 75;
  return freezeDeep({
    gameId: ID,
    seed: next.seed,
    vehicleId: next.vehicleId,
    score,
    scoreScale: 'points-0-100',
    rewards,
    leaderboardSafe: false,
    deterministic: true,
    optional: true,
    mandatoryForSurvival: false,
    appliedToKernel: false,
    leaderboardPolicy: 'offline-bonus-only',
    rationale: RATIONALE,
    transcriptDigest: tDigest,
    resultDigest: rDigest,
    summary: {
      stepsTaken: next.resolutions.length,
      timeLimit: next.timeLimit,
      vehicleId: next.vehicleId,
      powerCost: next.powerCost,
      battery: next.battery,
      batteryMax: next.batteryMax,
      batteryPct,
      hull: next.hull,
      hullMax: next.hullMax,
      hullPct,
      cargo: next.cargo,
      cargoCap: next.cargoCap,
      cargoPct,
      wrecked: next.wrecked,
      cleanFinish,
    },
  });
}

module.exports = {
  id: ID,
  TIME_LIMIT,
  SEGMENT_COUNT,
  SEGMENT_KINDS,
  CHOICE_IDS,
  VEHICLES,
  VEHICLE_IDS,
  GRANT_TABLE,
  getVehicle,
  createGame,
  applyInput,
  finish,
};
