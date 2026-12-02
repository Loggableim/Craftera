'use strict';

/**
 * The Last 100 simulation-speed entitlements.
 *
 * 1x is always free. 2x and 5x are offline entitlement flags (no store).
 * Speed is a wall-clock factor only. This API never takes or returns
 * simulation state, hashes, or ticks. Does not import the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_STATE: 'invalid-state',
  UNKNOWN_SPEED: 'unknown-speed',
  SPEED_LOCKED: 'speed-locked',
  STORE_FORBIDDEN: 'store-forbidden',
});

const SPEEDS = Object.freeze([1, 2, 5]);

const PRICES = Object.freeze({
  2: Object.freeze({
    speed: 2,
    eur: 0.99,
    sku: 'entitlement.speed-2x',
    permanent: true,
  }),
  5: Object.freeze({
    speed: 5,
    eur: 3.99,
    sku: 'entitlement.speed-5x',
    permanent: true,
    includes2x: true,
  }),
});

const ENTITLEMENT_KEYS = Object.freeze(['selected', 'unlocked2x', 'unlocked5x']);

class SpeedError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'SpeedError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new SpeedError(code, message, details);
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

function normalizeTable(table) {
  if (table === undefined) {
    return {
      pauseAndOneXDoNotChangeOutcomes: true,
      affects: 'wall-clock-pacing-only',
    };
  }
  assertPlainObject(table, 'table');
  if (table.pauseAndOneXDoNotChangeOutcomes !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'pause and 1x must not change outcomes');
  }
  const speeds = table.wallClockSpeeds;
  if (speeds !== undefined) {
    assertPlainObject(speeds, 'table.wallClockSpeeds');
    if (speeds.affects !== 'wall-clock-pacing-only') {
      fail(ERROR_CODES.INVALID_TABLE, 'speed may affect wall-clock pacing only');
    }
  }
  return {
    pauseAndOneXDoNotChangeOutcomes: true,
    affects: 'wall-clock-pacing-only',
  };
}

function requireSpeed(speed) {
  if (speed !== 1 && speed !== 2 && speed !== 5) {
    fail(ERROR_CODES.UNKNOWN_SPEED, 'speed must be 1, 2, or 5', { speed });
  }
  return speed;
}

function copyEntitlements(state) {
  assertPlainObject(state, 'entitlements', ERROR_CODES.INVALID_STATE);
  const selected = state.selected === undefined ? 1 : state.selected;
  requireSpeed(selected);
  return {
    selected,
    unlocked2x: state.unlocked2x === true,
    unlocked5x: state.unlocked5x === true,
  };
}

function snapshot(next) {
  return freezeDeep({
    selected: next.selected,
    unlocked2x: next.unlocked2x === true,
    unlocked5x: next.unlocked5x === true,
  });
}

function isUnlocked(next, speed) {
  if (speed === 1) return true;
  if (speed === 2) return next.unlocked2x === true || next.unlocked5x === true;
  if (speed === 5) return next.unlocked5x === true;
  return false;
}

/**
 * @param {object} [table] optional time content module
 */
function createSpeedRules(table) {
  const config = normalizeTable(table);

  function createEntitlements(input) {
    if (input === undefined) {
      return snapshot({ selected: 1, unlocked2x: false, unlocked5x: false });
    }
    return snapshot(copyEntitlements(input));
  }

  function unlock2x(state) {
    const next = copyEntitlements(state);
    next.unlocked2x = true;
    return snapshot(next);
  }

  function unlock5x(state) {
    const next = copyEntitlements(state);
    next.unlocked5x = true;
    next.unlocked2x = true;
    return snapshot(next);
  }

  function selectSpeed(state, speed) {
    const next = copyEntitlements(state);
    const chosen = requireSpeed(speed);
    if (!isUnlocked(next, chosen)) {
      fail(ERROR_CODES.SPEED_LOCKED, `${chosen}x is not unlocked`, { speed: chosen });
    }
    next.selected = chosen;
    return snapshot(next);
  }

  function wallClockFactor(speedOrState) {
    if (speedOrState !== null && typeof speedOrState === 'object') {
      return copyEntitlements(speedOrState).selected;
    }
    return requireSpeed(speedOrState);
  }

  function buyInStore() {
    fail(ERROR_CODES.STORE_FORBIDDEN, 'no store IAP in this module');
  }

  return freezeDeep({
    speeds: SPEEDS.slice(),
    prices: PRICES,
    speed1xAlwaysFree: true,
    fiveIncludesTwo: true,
    storeIntegrated: false,
    mutatesSimulation: false,
    artificialDelayToForcePurchase: false,
    pauseAndOneXDoNotChangeOutcomes: config.pauseAndOneXDoNotChangeOutcomes,
    affects: config.affects,
    paidSpeedsNotInSliceA: true,
    createEntitlements,
    unlock2x,
    unlock5x,
    selectSpeed,
    wallClockFactor,
    isUnlocked(state, speed) {
      return isUnlocked(copyEntitlements(state), requireSpeed(speed));
    },
    buyInStore,
  });
}

module.exports = {
  ERROR_CODES,
  SPEEDS,
  PRICES,
  ENTITLEMENT_KEYS,
  SpeedError,
  createSpeedRules,
};
