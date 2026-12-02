'use strict';

/**
 * The Last 100 tower-defense level descriptors (after Slice A).
 *
 * Separate levels, not an in-bunker tick. Outcomes are explicit host
 * records. This is not a combat simulator and is not playable.
 * Does not import the simulation kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_CAMPAIGN: 'invalid-campaign',
  UNKNOWN_LEVEL: 'unknown-level',
  ALREADY_IN_PROGRESS: 'already-in-progress',
  NOTHING_IN_PROGRESS: 'nothing-in-progress',
  LEVEL_MISMATCH: 'level-mismatch',
  UNKNOWN_OUTCOME: 'unknown-outcome',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
  BUNKER_TICK_FORBIDDEN: 'bunker-tick-forbidden',
});

const OUTCOMES = Object.freeze({
  VICTORY: 'victory',
  DEFEAT: 'defeat',
});

const DEFAULT_LEVELS = Object.freeze([
  {
    id: 'td.level.dust-gate',
    name: 'Dust Gate',
    entryCost: Object.freeze({ ammunition: true, power: true, gold: false }),
    waves: Object.freeze([
      Object.freeze({ id: 'wave.1', order: 1, stub: true }),
      Object.freeze({ id: 'wave.2', order: 2, stub: true }),
    ]),
  },
  {
    id: 'td.level.pump-yard',
    name: 'Pump Yard',
    entryCost: Object.freeze({ ammunition: true, power: true, gold: false }),
    waves: Object.freeze([
      Object.freeze({ id: 'wave.1', order: 1, stub: true }),
      Object.freeze({ id: 'wave.2', order: 2, stub: true }),
      Object.freeze({ id: 'wave.3', order: 3, stub: true }),
    ]),
  },
  {
    id: 'td.level.salt-ridge',
    name: 'Salt Ridge',
    entryCost: Object.freeze({ ammunition: true, power: true, gold: true }),
    waves: Object.freeze([
      Object.freeze({ id: 'wave.1', order: 1, stub: true }),
    ]),
  },
]);

class TowerDefenseError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'TowerDefenseError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new TowerDefenseError(code, message, details);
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

function normalizeEntryCost(raw, levelId) {
  assertPlainObject(raw, `${levelId}.entryCost`);
  return {
    ammunition: raw.ammunition === true,
    power: raw.power === true,
    gold: raw.gold === true,
  };
}

function normalizeWave(raw, index, levelId) {
  assertPlainObject(raw, `${levelId}.waves[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${levelId}.waves[${index}].id must be a non-empty string`);
  }
  if (raw.order !== index + 1) {
    fail(ERROR_CODES.INVALID_TABLE, `${levelId}.waves[${index}].order must be ${index + 1}`);
  }
  return {
    id: raw.id,
    order: raw.order,
    stub: true,
  };
}

function normalizeLevel(raw, index) {
  assertPlainObject(raw, `levels[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `levels[${index}].id must be a non-empty string`);
  }
  if (typeof raw.name !== 'string' || raw.name.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.name must be a non-empty string`);
  }
  if (!Array.isArray(raw.waves) || raw.waves.length === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.waves must be a non-empty array`);
  }
  const waves = [];
  for (let i = 0; i < raw.waves.length; i += 1) {
    waves.push(normalizeWave(raw.waves[i], i, raw.id));
  }
  return {
    id: raw.id,
    name: raw.name,
    separateLevel: true,
    inBunkerTick: false,
    combatSimulated: false,
    entryCost: normalizeEntryCost(raw.entryCost, raw.id),
    waves,
  };
}

function normalizeTable(table) {
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'tower-defense levels are not in Slice A');
  }
  if (table.separateLevels !== true) {
    fail(ERROR_CODES.INVALID_TABLE, 'separateLevels must be true');
  }
  if (table.inBunkerTickOnly === true) {
    fail(ERROR_CODES.BUNKER_TICK_FORBIDDEN, 'TD must not run as an in-bunker tick');
  }
  if (!Array.isArray(table.levels)) {
    fail(ERROR_CODES.INVALID_TABLE, 'table.levels must be an array');
  }

  const rawLevels = table.levels.length > 0 ? table.levels : DEFAULT_LEVELS;
  const levels = [];
  const levelsById = {};
  for (let i = 0; i < rawLevels.length; i += 1) {
    const level = normalizeLevel(rawLevels[i], i);
    if (levelsById[level.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate level ${level.id}`);
    levels.push(level);
    levelsById[level.id] = level;
  }

  return {
    includedInSliceA: false,
    notInSliceA: true,
    separateLevels: true,
    inBunkerTickOnly: false,
    combatSimulated: false,
    playableCombat: false,
    packLevelsEmpty: table.levels.length === 0,
    levels,
    levelsById,
  };
}

function emptyCampaign() {
  return {
    active: null,
    results: [],
    events: [],
  };
}

function copyCampaign(campaign) {
  assertPlainObject(campaign, 'campaign', ERROR_CODES.INVALID_CAMPAIGN);
  if (campaign.active !== null && campaign.active !== undefined) {
    assertPlainObject(campaign.active, 'campaign.active', ERROR_CODES.INVALID_CAMPAIGN);
  }
  if (!Array.isArray(campaign.results)) {
    fail(ERROR_CODES.INVALID_CAMPAIGN, 'campaign.results must be an array');
  }
  return {
    active: campaign.active ? clonePlain(campaign.active) : null,
    results: clonePlain(campaign.results),
    events: [],
  };
}

function snapshot(next) {
  return freezeDeep({
    active: next.active ? clonePlain(next.active) : null,
    results: clonePlain(next.results),
    events: clonePlain(next.events),
  });
}

function requireLevel(catalog, levelId) {
  if (typeof levelId !== 'string' || levelId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_LEVEL, 'levelId must be a non-empty string');
  }
  const level = catalog.levelsById[levelId];
  if (!level) fail(ERROR_CODES.UNKNOWN_LEVEL, `unknown level ${levelId}`, { levelId });
  return level;
}

function requireOutcome(outcome) {
  if (outcome !== OUTCOMES.VICTORY && outcome !== OUTCOMES.DEFEAT) {
    fail(ERROR_CODES.UNKNOWN_OUTCOME, 'outcome must be victory or defeat', { outcome });
  }
  return outcome;
}

/**
 * @param {object} table tower-defense content module
 */
function createTowerDefenseRules(table) {
  const catalog = normalizeTable(table);

  function createCampaign() {
    return snapshot(emptyCampaign());
  }

  function catalogLevels() {
    return freezeDeep(clonePlain(catalog.levels));
  }

  function levelOf(levelId) {
    return freezeDeep(clonePlain(requireLevel(catalog, levelId)));
  }

  function startLevel(campaign, input) {
    const next = copyCampaign(campaign);
    assertPlainObject(input, 'start', ERROR_CODES.INVALID_CAMPAIGN);
    const level = requireLevel(catalog, input.levelId);
    if (next.active) {
      fail(ERROR_CODES.ALREADY_IN_PROGRESS, `level ${next.active.levelId} is already in progress`, {
        levelId: next.active.levelId,
      });
    }
    next.active = {
      levelId: level.id,
      status: 'in-progress',
      combatSimulated: false,
      entryCost: clonePlain(level.entryCost),
      waves: clonePlain(level.waves),
    };
    next.events = [{
      type: 'td-level-started',
      levelId: level.id,
      combatSimulated: false,
    }];
    return snapshot(next);
  }

  function resolveLevel(campaign, input) {
    const next = copyCampaign(campaign);
    assertPlainObject(input, 'resolve', ERROR_CODES.INVALID_CAMPAIGN);
    if (!next.active) {
      fail(ERROR_CODES.NOTHING_IN_PROGRESS, 'no tower-defense level is in progress');
    }
    const level = requireLevel(catalog, input.levelId);
    if (next.active.levelId !== level.id) {
      fail(ERROR_CODES.LEVEL_MISMATCH, `in progress: ${next.active.levelId}`, {
        levelId: input.levelId,
        activeLevelId: next.active.levelId,
      });
    }
    const outcome = requireOutcome(input.outcome);
    const record = {
      levelId: level.id,
      outcome,
      combatSimulated: false,
      waves: clonePlain(level.waves),
      entryCost: clonePlain(level.entryCost),
    };
    next.results.push(record);
    next.active = null;
    next.events = [{
      type: 'td-level-resolved',
      levelId: level.id,
      outcome,
      combatSimulated: false,
    }];
    return snapshot(next);
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    separateLevels: true,
    inBunkerTickOnly: false,
    combatSimulated: false,
    playableCombat: false,
    packLevelsEmpty: catalog.packLevelsEmpty,
    levelIds: catalog.levels.map((level) => level.id),
    createCampaign,
    catalog: catalogLevels,
    levelOf,
    startLevel,
    resolveLevel,
  });
}

module.exports = {
  ERROR_CODES,
  OUTCOMES,
  DEFAULT_LEVELS,
  TowerDefenseError,
  createTowerDefenseRules,
};
