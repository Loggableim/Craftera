'use strict';

/**
 * The Last 100 tutorial-gated unlock and difficulty profile rules.
 *
 * Gates complete in order. Difficulty applies only after the tutorial.
 * Pack multipliers are applied even when they are 1.0.
 * Does not import the simulation kernel or tick a world.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_RUN: 'invalid-run',
  UNKNOWN_GATE: 'unknown-gate',
  UNKNOWN_PROFILE: 'unknown-profile',
  CANNOT_SKIP: 'cannot-skip',
  ALREADY_COMPLETE: 'already-complete',
  TUTORIAL_INCOMPLETE: 'tutorial-incomplete',
  TUTORIAL_ALREADY_COMPLETE: 'tutorial-already-complete',
  DIFFICULTY_NOT_SET: 'difficulty-not-set',
});

const PRESSURE_KEYS = Object.freeze([
  'resourceStockMultiplier',
  'faultRateMultiplier',
  'needDrainMultiplier',
]);

class ProgressionError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ProgressionError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new ProgressionError(code, message, details);
}

function assertPlainObject(value, label, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(code || ERROR_CODES.INVALID_TABLE, `${label} must be a plain object`);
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

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  const tutorial = table.tutorial;
  const difficulty = table.difficulty;
  assertPlainObject(tutorial, 'table.tutorial');
  assertPlainObject(difficulty, 'table.difficulty');
  if (tutorial.gatedUnlock !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'tutorial.gatedUnlock must be true');
  }
  if (tutorial.afterTutorialUseDifficultyProfile !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'tutorial.afterTutorialUseDifficultyProfile must be true');
  }
  if (difficulty.appliesAfterTutorial !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'difficulty.appliesAfterTutorial must be true');
  }
  if (difficulty.tutorialAlwaysRequired !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'difficulty.tutorialAlwaysRequired must be true');
  }
  if (difficulty.playerChosen !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'difficulty.playerChosen must be true');
  }
  if (!Array.isArray(tutorial.gates) || tutorial.gates.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'tutorial.gates must be a non-empty array');
  }

  const gates = [];
  const gatesById = {};
  for (let i = 0; i < tutorial.gates.length; i += 1) {
    const gate = tutorial.gates[i];
    assertPlainObject(gate, `tutorial.gates[${i}]`);
    if (typeof gate.id !== 'string' || gate.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `tutorial.gates[${i}].id must be a non-empty string`);
    }
    if (gate.order !== i + 1) {
      fail(ERROR_CODES.INVALID_TABLE, `tutorial.gates[${i}].order must be ${i + 1}`);
    }
    if (gatesById[gate.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate gate ${gate.id}`);
    if (!Array.isArray(gate.unlocks) || gate.unlocks.length === 0) {
      fail(ERROR_CODES.INVALID_TABLE, `${gate.id}.unlocks must be a non-empty array`);
    }
    const copy = { id: gate.id, order: gate.order, unlocks: gate.unlocks.slice() };
    gates.push(copy);
    gatesById[gate.id] = copy;
  }

  if (!Array.isArray(difficulty.profiles) || difficulty.profiles.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'difficulty.profiles must be a non-empty array');
  }
  const profiles = {};
  for (let i = 0; i < difficulty.profiles.length; i += 1) {
    const profile = difficulty.profiles[i];
    assertPlainObject(profile, `difficulty.profiles[${i}]`);
    if (typeof profile.id !== 'string' || profile.id.trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `difficulty.profiles[${i}].id must be a non-empty string`);
    }
    if (profiles[profile.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate profile ${profile.id}`);
    assertPlainObject(profile.startingPressure, `${profile.id}.startingPressure`);
    const pressure = {};
    for (let k = 0; k < PRESSURE_KEYS.length; k += 1) {
      const key = PRESSURE_KEYS[k];
      const value = profile.startingPressure[key];
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
        fail(ERROR_CODES.INVALID_TABLE, `${profile.id}.startingPressure.${key} must be a positive finite number`);
      }
      pressure[key] = value;
    }
    profiles[profile.id] = { id: profile.id, startingPressure: pressure };
  }
  for (const required of ['calm', 'standard', 'harsh']) {
    if (!profiles[required]) {
      fail(ERROR_CODES.INVALID_TABLE, `missing difficulty profile ${required}`);
    }
  }

  return { gates, gatesById, profiles };
}

function copyRun(run) {
  assertPlainObject(run, 'run', ERROR_CODES.INVALID_RUN);
  if (!Array.isArray(run.completedGateIds)) {
    fail(ERROR_CODES.INVALID_RUN, 'run.completedGateIds must be an array');
  }
  if (!Array.isArray(run.unlockedIds)) {
    fail(ERROR_CODES.INVALID_RUN, 'run.unlockedIds must be an array');
  }
  return {
    completedGateIds: run.completedGateIds.slice(),
    unlockedIds: run.unlockedIds.slice(),
    tutorialComplete: run.tutorialComplete === true,
    tutorialPhase: run.tutorialPhase !== false && run.tutorialComplete !== true,
    difficultyId: run.difficultyId == null ? null : run.difficultyId,
    startingPressure: run.startingPressure ? clonePlain(run.startingPressure) : null,
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    completedGateIds: next.completedGateIds.slice(),
    unlockedIds: next.unlockedIds.slice(),
    tutorialComplete: next.tutorialComplete === true,
    tutorialPhase: next.tutorialComplete !== true,
    difficultyId: next.difficultyId,
    startingPressure: next.startingPressure ? clonePlain(next.startingPressure) : null,
    events: clonePlain(next.events),
  });
}

function nextGate(catalog, completedGateIds) {
  return catalog.gates[completedGateIds.length] || null;
}

function pressureFromProfile(profile) {
  return {
    difficultyId: profile.id,
    resourceStockMultiplier: profile.startingPressure.resourceStockMultiplier,
    faultRateMultiplier: profile.startingPressure.faultRateMultiplier,
    needDrainMultiplier: profile.startingPressure.needDrainMultiplier,
    applied: true,
  };
}

/**
 * @param {{tutorial: object, difficulty: object}} table
 */
function createProgressionRules(table) {
  const catalog = normalizeTable(table);

  function createRun() {
    return snapshot({
      completedGateIds: [],
      unlockedIds: [],
      tutorialComplete: false,
      tutorialPhase: true,
      difficultyId: null,
      startingPressure: null,
      events: [],
    });
  }

  function completeGate(run, gateId) {
    const next = copyRun(run);
    if (typeof gateId !== 'string' || gateId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_GATE, 'gateId must be a non-empty string');
    }
    const gate = catalog.gatesById[gateId];
    if (!gate) fail(ERROR_CODES.UNKNOWN_GATE, `unknown gate ${gateId}`, { gateId });
    if (next.tutorialComplete) {
      fail(ERROR_CODES.TUTORIAL_ALREADY_COMPLETE, 'all tutorial gates are already complete');
    }
    if (next.completedGateIds.indexOf(gateId) !== -1) {
      fail(ERROR_CODES.ALREADY_COMPLETE, `gate ${gateId} is already complete`, { gateId });
    }
    const expected = nextGate(catalog, next.completedGateIds);
    if (!expected || expected.id !== gateId) {
      fail(ERROR_CODES.CANNOT_SKIP, `cannot skip to ${gateId}; next gate is ${expected ? expected.id : 'none'}`, {
        gateId,
        nextGateId: expected ? expected.id : null,
      });
    }
    next.completedGateIds.push(gate.id);
    for (let i = 0; i < gate.unlocks.length; i += 1) {
      if (next.unlockedIds.indexOf(gate.unlocks[i]) === -1) {
        next.unlockedIds.push(gate.unlocks[i]);
      }
    }
    next.tutorialComplete = next.completedGateIds.length === catalog.gates.length;
    next.tutorialPhase = !next.tutorialComplete;
    next.events = [{
      type: 'unlock-gate-completed',
      gateId: gate.id,
      order: gate.order,
      unlocks: gate.unlocks.slice(),
      tutorialComplete: next.tutorialComplete,
    }];
    return snapshot(next);
  }

  function setDifficulty(run, profileId) {
    const next = copyRun(run);
    if (typeof profileId !== 'string' || profileId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_PROFILE, 'profileId must be a non-empty string');
    }
    const profile = catalog.profiles[profileId];
    if (!profile) {
      fail(ERROR_CODES.UNKNOWN_PROFILE, `unknown difficulty profile ${profileId}`, { profileId });
    }
    if (!next.tutorialComplete) {
      fail(ERROR_CODES.TUTORIAL_INCOMPLETE, 'difficulty applies only after the tutorial', {
        profileId,
      });
    }
    const pressure = pressureFromProfile(profile);
    next.difficultyId = profile.id;
    next.startingPressure = pressure;
    next.events = [{
      type: 'difficulty-profile-set',
      difficultyId: profile.id,
      startingPressure: clonePlain(pressure),
    }];
    return snapshot(next);
  }

  function startingPressure(run) {
    const next = copyRun(run);
    if (!next.tutorialComplete) {
      fail(ERROR_CODES.TUTORIAL_INCOMPLETE, 'starting pressure applies after the tutorial');
    }
    if (!next.difficultyId || !next.startingPressure) {
      fail(ERROR_CODES.DIFFICULTY_NOT_SET, 'choose a difficulty profile first');
    }
    return freezeDeep(clonePlain(next.startingPressure));
  }

  function scaleStock(run, base) {
    if (typeof base !== 'number' || !Number.isFinite(base)) {
      fail(ERROR_CODES.INVALID_RUN, 'base stock must be a finite number');
    }
    const pressure = startingPressure(run);
    return base * pressure.resourceStockMultiplier;
  }

  function scaleFaultRate(run, base) {
    if (typeof base !== 'number' || !Number.isFinite(base)) {
      fail(ERROR_CODES.INVALID_RUN, 'base fault rate must be a finite number');
    }
    const pressure = startingPressure(run);
    return base * pressure.faultRateMultiplier;
  }

  function scaleNeedDrain(run, base) {
    if (typeof base !== 'number' || !Number.isFinite(base)) {
      fail(ERROR_CODES.INVALID_RUN, 'base need drain must be a finite number');
    }
    const pressure = startingPressure(run);
    return base * pressure.needDrainMultiplier;
  }

  function isUnlocked(run, id) {
    const next = copyRun(run);
    if (typeof id !== 'string' || id.trim() === '') {
      fail(ERROR_CODES.INVALID_RUN, 'unlock id must be a non-empty string');
    }
    return next.unlockedIds.indexOf(id) !== -1;
  }

  function nextGateId(run) {
    const next = copyRun(run);
    const gate = nextGate(catalog, next.completedGateIds);
    return gate ? gate.id : null;
  }

  return freezeDeep({
    gateIds: catalog.gates.map((gate) => gate.id),
    profileIds: ['calm', 'standard', 'harsh'],
    createRun,
    completeGate,
    setDifficulty,
    startingPressure,
    scaleStock,
    scaleFaultRate,
    scaleNeedDrain,
    isUnlocked,
    nextGateId,
  });
}

module.exports = {
  ERROR_CODES,
  PRESSURE_KEYS,
  ProgressionError,
  createProgressionRules,
};
