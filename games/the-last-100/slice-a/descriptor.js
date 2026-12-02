'use strict';

/**
 * Thin Slice A scenario descriptor.
 *
 * Loads frozen acceptance data. Future SIM-03+ hosts/modules can
 * `require` this file. It does not import the kernel, does not import
 * the content pack, and does not step a world.
 */

const contract = require('../../../simulation/contract.js');
const acceptanceData = require('./data/acceptance.json');

const OUT_OF_SCOPE = Object.freeze([
  'trade',
  'refugees',
  'td-levels',
  'speed-2x',
  'speed-5x',
  'leaderboard',
]);

const LABOR_KEYS = Object.freeze(['autofill', 'assign', 'jobLock']);

const FEATURE_KEYS = Object.freeze({
  trade: 'trade',
  refugees: 'refugees',
  tdLevels: 'td-levels',
  speed2x: 'speed-2x',
  speed5x: 'speed-5x',
  leaderboard: 'leaderboard',
});

const BIND_PACKAGES = Object.freeze(['SIM-03', 'SIM-04', 'SIM-08', 'SIM-08A', 'SIM-09']);

function fail(message) {
  throw new TypeError(message);
}

function assertPlainObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${label} must be a plain object`);
  }
}

function assertBoolean(value, label) {
  if (typeof value !== 'boolean') fail(`${label} must be a boolean`);
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(`${label} must be a non-empty string`);
  }
}

function assertStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`${label} must be a non-empty array`);
  }
  for (let i = 0; i < value.length; i += 1) {
    assertNonEmptyString(value[i], `${label}[${i}]`);
  }
}

function assertUniqueStrings(values, label) {
  const seen = new Set();
  for (let i = 0; i < values.length; i += 1) {
    if (seen.has(values[i])) fail(`${label} duplicate "${values[i]}"`);
    seen.add(values[i]);
  }
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) deepFreeze(value[i]);
    return value;
  }
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * @param {object} data
 * @returns {object} the same object after checks
 */
function validateSliceA(data) {
  assertPlainObject(data, 'descriptor');
  const required = [
    'schemaVersion',
    'id',
    'title',
    'status',
    'playable',
    'kernelStepsWorld',
    'contentPack',
    'time',
    'labor',
    'tutorial',
    'difficultyProfiles',
    'inScope',
    'outOfScope',
    'features',
    'plannedCommands',
    'plannedEvents',
    'bindsTo',
  ];
  for (let i = 0; i < required.length; i += 1) {
    if (!Object.prototype.hasOwnProperty.call(data, required[i])) {
      fail(`descriptor missing ${required[i]}`);
    }
  }

  if (data.schemaVersion !== 1) fail('descriptor.schemaVersion must be 1');
  if (data.id !== 'the-last-100.slice-a') fail('descriptor.id must be the-last-100.slice-a');
  assertNonEmptyString(data.title, 'descriptor.title');
  if (data.status !== 'acceptance-descriptor') {
    fail('descriptor.status must be acceptance-descriptor');
  }
  if (data.playable !== false) fail('descriptor.playable must be false');
  if (data.kernelStepsWorld !== false) fail('descriptor.kernelStepsWorld must be false');

  assertPlainObject(data.contentPack, 'descriptor.contentPack');
  assertNonEmptyString(data.contentPack.id, 'descriptor.contentPack.id');
  assertNonEmptyString(data.contentPack.path, 'descriptor.contentPack.path');
  if (data.contentPack.referencedAs !== 'strings-only') {
    fail('descriptor.contentPack.referencedAs must be strings-only');
  }

  assertPlainObject(data.time, 'descriptor.time');
  if (data.time.tickDurationHours !== 1) fail('descriptor.time.tickDurationHours must be 1');
  if (data.time.ticksPerDay !== 24) fail('descriptor.time.ticksPerDay must be 24');
  if (data.time.needsResolve !== 'daily') fail('descriptor.time.needsResolve must be daily');
  if (data.time.productionAdvances !== 'every-tick') {
    fail('descriptor.time.productionAdvances must be every-tick');
  }
  if (data.time.pauseAndOneXDoNotChangeOutcomes !== true) {
    fail('descriptor.time.pauseAndOneXDoNotChangeOutcomes must be true');
  }

  assertPlainObject(data.labor, 'descriptor.labor');
  for (let i = 0; i < LABOR_KEYS.length; i += 1) {
    const key = LABOR_KEYS[i];
    if (data.labor[key] !== true) fail(`descriptor.labor.${key} must be true`);
  }
  assertPlainObject(data.labor.contentFlags, 'descriptor.labor.contentFlags');
  assertNonEmptyString(data.labor.contentFlags.autofill, 'descriptor.labor.contentFlags.autofill');
  assertNonEmptyString(data.labor.contentFlags.assign, 'descriptor.labor.contentFlags.assign');
  assertNonEmptyString(data.labor.contentFlags.jobLock, 'descriptor.labor.contentFlags.jobLock');

  assertPlainObject(data.tutorial, 'descriptor.tutorial');
  if (data.tutorial.gated !== true) fail('descriptor.tutorial.gated must be true');
  if (data.tutorial.thenPlayerChoosesDifficulty !== true) {
    fail('descriptor.tutorial.thenPlayerChoosesDifficulty must be true');
  }
  if (!Array.isArray(data.tutorial.unlockSequence) || data.tutorial.unlockSequence.length === 0) {
    fail('descriptor.tutorial.unlockSequence must be a non-empty array');
  }
  const gateIds = [];
  for (let i = 0; i < data.tutorial.unlockSequence.length; i += 1) {
    const gate = data.tutorial.unlockSequence[i];
    assertPlainObject(gate, `descriptor.tutorial.unlockSequence[${i}]`);
    assertNonEmptyString(gate.id, `descriptor.tutorial.unlockSequence[${i}].id`);
    if (!Number.isInteger(gate.order) || gate.order !== i + 1) {
      fail(`descriptor.tutorial.unlockSequence[${i}].order must be ${i + 1}`);
    }
    assertStringArray(gate.unlocks, `descriptor.tutorial.unlockSequence[${i}].unlocks`);
    gateIds.push(gate.id);
  }
  assertUniqueStrings(gateIds, 'descriptor.tutorial.unlockSequence.id');

  if (!Array.isArray(data.difficultyProfiles) || data.difficultyProfiles.length === 0) {
    fail('descriptor.difficultyProfiles must be a non-empty array');
  }
  const profileIds = [];
  for (let i = 0; i < data.difficultyProfiles.length; i += 1) {
    const profile = data.difficultyProfiles[i];
    assertPlainObject(profile, `descriptor.difficultyProfiles[${i}]`);
    assertNonEmptyString(profile.id, `descriptor.difficultyProfiles[${i}].id`);
    if (profile.contentPack !== data.contentPack.id) {
      fail(`descriptor.difficultyProfiles[${i}].contentPack must match contentPack.id`);
    }
    if (profile.contentPackPath !== data.contentPack.path) {
      fail(`descriptor.difficultyProfiles[${i}].contentPackPath must match contentPack.path`);
    }
    assertNonEmptyString(profile.contentModule, `descriptor.difficultyProfiles[${i}].contentModule`);
    profileIds.push(profile.id);
  }
  assertUniqueStrings(profileIds, 'descriptor.difficultyProfiles.id');

  assertStringArray(data.inScope, 'descriptor.inScope');
  assertUniqueStrings(data.inScope, 'descriptor.inScope');
  assertStringArray(data.outOfScope, 'descriptor.outOfScope');
  assertUniqueStrings(data.outOfScope, 'descriptor.outOfScope');
  for (let i = 0; i < OUT_OF_SCOPE.length; i += 1) {
    if (!data.outOfScope.includes(OUT_OF_SCOPE[i])) {
      fail(`descriptor.outOfScope missing ${OUT_OF_SCOPE[i]}`);
    }
    if (data.inScope.includes(OUT_OF_SCOPE[i])) {
      fail(`descriptor.inScope must not include ${OUT_OF_SCOPE[i]}`);
    }
  }

  assertPlainObject(data.features, 'descriptor.features');
  const featureKeys = Object.keys(FEATURE_KEYS);
  for (let i = 0; i < featureKeys.length; i += 1) {
    const key = featureKeys[i];
    assertBoolean(data.features[key], `descriptor.features.${key}`);
    if (data.features[key] !== false) fail(`descriptor.features.${key} must be false`);
  }

  assertStringArray(data.plannedCommands, 'descriptor.plannedCommands');
  assertUniqueStrings(data.plannedCommands, 'descriptor.plannedCommands');
  assertStringArray(data.plannedEvents, 'descriptor.plannedEvents');
  assertUniqueStrings(data.plannedEvents, 'descriptor.plannedEvents');
  const bannedFragments = ['trade', 'refugee', 'td-', 'tower-defense', '2x', '5x', 'leaderboard'];
  const planned = data.plannedCommands.concat(data.plannedEvents);
  for (let i = 0; i < planned.length; i += 1) {
    const type = planned[i];
    for (let j = 0; j < bannedFragments.length; j += 1) {
      if (type.includes(bannedFragments[j])) {
        fail(`planned type ${type} is out of scope for Slice A`);
      }
    }
  }

  assertPlainObject(data.bindsTo, 'descriptor.bindsTo');
  for (let i = 0; i < BIND_PACKAGES.length; i += 1) {
    const pkg = BIND_PACKAGES[i];
    assertPlainObject(data.bindsTo[pkg], `descriptor.bindsTo.${pkg}`);
    assertStringArray(data.bindsTo[pkg].modules, `descriptor.bindsTo.${pkg}.modules`);
    assertStringArray(data.bindsTo[pkg].consumes, `descriptor.bindsTo.${pkg}.consumes`);
  }
  const later = ['SIM-08B', 'SIM-08C', 'SIM-13', 'SIM-14'];
  for (let i = 0; i < later.length; i += 1) {
    if (Object.prototype.hasOwnProperty.call(data.bindsTo, later[i])) {
      fail(`descriptor.bindsTo must not include ${later[i]}`);
    }
  }

  return data;
}

function loadSliceA() {
  return deepFreeze(validateSliceA(cloneJson(acceptanceData)));
}

const SLICE_A = loadSliceA();

const PLANNED_COMMAND_TYPES = Object.freeze(SLICE_A.plannedCommands.slice());
const PLANNED_EVENT_TYPES = Object.freeze(SLICE_A.plannedEvents.slice());

function assertPlannedCommand(command, index) {
  if (!command || typeof command.type !== 'string') {
    fail(`commands[${index}].type must be a non-empty string`);
  }
  if (!PLANNED_COMMAND_TYPES.includes(command.type)) {
    fail(`commands[${index}].type ${command.type} is not a Slice A planned command`);
  }
}

/**
 * Contract command envelope for planned Slice A types only.
 * Does not apply commands or advance a world.
 */
function plannedCommandEnvelope(tick, commands) {
  if (!Array.isArray(commands)) fail('commands must be an array');
  for (let i = 0; i < commands.length; i += 1) {
    assertPlannedCommand(commands[i], i);
  }
  return contract.createCommandEnvelope(tick, commands);
}

/**
 * Contract query envelope. Hosts may ask for a snapshot; this module
 * does not invent one.
 */
function plannedQueryEnvelope(tick, name) {
  if (name !== 'snapshot') fail('Slice A planned query name must be snapshot');
  return contract.createQueryEnvelope(tick, name);
}

module.exports = {
  OUT_OF_SCOPE,
  LABOR_KEYS,
  BIND_PACKAGES,
  PLANNED_COMMAND_TYPES,
  PLANNED_EVENT_TYPES,
  SLICE_A,
  validateSliceA,
  loadSliceA,
  plannedCommandEnvelope,
  plannedQueryEnvelope,
};
