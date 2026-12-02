'use strict';

/**
 * The Last 100 offline survival score and leaderboard payload.
 *
 * Ranked by simulated ticks survived, not wall-clock time or speed.
 * Payloads are local only: networkSubmit is false. No kernel. No store.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_RUN: 'invalid-run',
  INVALID_TICKS: 'invalid-ticks',
  SPEED_FORBIDDEN: 'speed-forbidden',
  NETWORK_FORBIDDEN: 'network-forbidden',
});

const FORBIDDEN_SCORE_KEYS = Object.freeze([
  'wallClockFactor',
  'speed',
  'selected',
  'realTimeMs',
  'wallClock',
  'durationMs',
]);

const CANONICAL_FIELDS = Object.freeze([
  'schemaVersion',
  'seed',
  'ticksSurvived',
  'dayLengthTicks',
]);

class ScoreError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ScoreError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new ScoreError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
  }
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

function fnv1a32(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function toDigest(value) {
  const hex = value.toString(16);
  const pad = hex.length >= 8 ? hex : (`00000000${hex}`).slice(-8);
  return pad;
}

function normalizeTable(table) {
  if (table === undefined) {
    return { dayLengthTicks: 24 };
  }
  assertPlainObject(table, 'table');
  const ticksPerDay = table.ticksPerDay !== undefined ? table.ticksPerDay : table.dayLengthTicks;
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'day length must be a positive integer');
  }
  return { dayLengthTicks: ticksPerDay };
}

function rejectSpeedInputs(input) {
  const keys = Object.keys(input);
  for (let i = 0; i < keys.length; i += 1) {
    if (FORBIDDEN_SCORE_KEYS.indexOf(keys[i]) !== -1) {
      fail(ERROR_CODES.SPEED_FORBIDDEN, `score must not take ${keys[i]}`, { key: keys[i] });
    }
  }
}

function requireNonNegativeInteger(value, label, code) {
  if (!Number.isInteger(value) || value < 0) {
    fail(code || ERROR_CODES.INVALID_TICKS, `${label} must be a non-negative integer`, { value });
  }
  return value;
}

function requirePositiveInteger(value, label, code) {
  if (!Number.isInteger(value) || value < 1) {
    fail(code || ERROR_CODES.INVALID_RUN, `${label} must be a positive integer`, { value });
  }
  return value;
}

function requireSeed(value) {
  if (Number.isInteger(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') return value;
  fail(ERROR_CODES.INVALID_RUN, 'seed must be an integer or non-empty string');
  return value;
}

function canonicalString(fields) {
  return `${fields.schemaVersion}|${fields.seed}|${fields.ticksSurvived}|${fields.dayLengthTicks}`;
}

function digestOf(fields) {
  return toDigest(fnv1a32(canonicalString(fields)));
}

/**
 * @param {object} [table] optional time content module
 */
function createScoreRules(table) {
  const config = normalizeTable(table);

  function scoreFromRun(input) {
    assertPlainObject(input, 'run', ERROR_CODES.INVALID_RUN);
    rejectSpeedInputs(input);
    const ticksSurvived = requireNonNegativeInteger(
      input.ticksSurvived,
      'ticksSurvived',
      ERROR_CODES.INVALID_TICKS,
    );
    const dayLengthTicks = input.dayLengthTicks === undefined
      ? config.dayLengthTicks
      : requirePositiveInteger(input.dayLengthTicks, 'dayLengthTicks');
    const seed = requireSeed(input.seed);
    const schemaVersion = requirePositiveInteger(input.schemaVersion, 'schemaVersion');
    if (input.entitlements !== undefined) {
      assertPlainObject(input.entitlements, 'entitlements', ERROR_CODES.INVALID_RUN);
    }

    const survivalDays = ticksSurvived / dayLengthTicks;
    const canonical = {
      schemaVersion,
      seed,
      ticksSurvived,
      dayLengthTicks,
    };
    return freezeDeep({
      ticksSurvived,
      dayLengthTicks,
      survivalDays,
      seed,
      schemaVersion,
      rankingKey: ticksSurvived,
      digest: digestOf(canonical),
    });
  }

  function buildLeaderboardPayload(input) {
    const score = scoreFromRun(input);
    const canonical = {
      schemaVersion: score.schemaVersion,
      seed: score.seed,
      ticksSurvived: score.ticksSurvived,
      dayLengthTicks: score.dayLengthTicks,
    };
    return freezeDeep({
      networkSubmit: false,
      submitted: false,
      ranking: 'simulated-survival-duration',
      score: {
        ticksSurvived: score.ticksSurvived,
        survivalDays: score.survivalDays,
        seed: score.seed,
        schemaVersion: score.schemaVersion,
        dayLengthTicks: score.dayLengthTicks,
        rankingKey: score.rankingKey,
      },
      canonical: canonicalString(canonical),
      digest: score.digest,
      signature: {
        stub: true,
        signed: false,
        algorithm: 'canonical-fnv32',
      },
    });
  }

  function submit() {
    fail(ERROR_CODES.NETWORK_FORBIDDEN, 'offline score builder does not submit to a backend');
  }

  return freezeDeep({
    networkSubmit: false,
    fakeBackendSuccess: false,
    ranking: 'simulated-survival-duration',
    defaultDayLengthTicks: config.dayLengthTicks,
    canonicalFields: CANONICAL_FIELDS.slice(),
    scoreFromRun,
    buildLeaderboardPayload,
    submit,
  });
}

module.exports = {
  ERROR_CODES,
  FORBIDDEN_SCORE_KEYS,
  CANONICAL_FIELDS,
  ScoreError,
  createScoreRules,
};
