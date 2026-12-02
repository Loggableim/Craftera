'use strict';

/**
 * The Last 100 dynamic-difficulty stubs (after Slice A, post-tutorial).
 *
 * Survival pressure rises with elapsed ticks/days plus optional bunker
 * attraction (population, built rooms, wealth). Calm, standard, and harsh
 * seed different curves. Modifier tags (raid frequency, resource drain,
 * and related threat labels) are data only. This module does not apply
 * those tags to the kernel.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_PRESSURE: 'invalid-pressure',
  UNKNOWN_PROFILE: 'unknown-profile',
  INVALID_TICKS: 'invalid-ticks',
  TUTORIAL_INCOMPLETE: 'tutorial-incomplete',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const REQUIRED_PROFILES = Object.freeze(['calm', 'standard', 'harsh']);

const MODIFIER_KINDS = Object.freeze([
  'raidFrequency',
  'resourceDrain',
  'faultRate',
  'sabotageRisk',
  'diseasePressure',
]);

const MODIFIER_TAG_PREFIX = Object.freeze({
  raidFrequency: 'raid-frequency',
  resourceDrain: 'resource-drain',
  faultRate: 'fault-rate',
  sabotageRisk: 'sabotage-risk',
  diseasePressure: 'disease-pressure',
});

const BAND_IDS = Object.freeze(['quiet', 'watch', 'elevated', 'critical']);

const DEFAULT_PROFILES = Object.freeze([
  {
    id: 'calm',
    curve: Object.freeze({ base: 0.08, slopePerDay: 0.011, ceiling: 0.7 }),
  },
  {
    id: 'standard',
    curve: Object.freeze({ base: 0.18, slopePerDay: 0.015, ceiling: 0.9 }),
  },
  {
    id: 'harsh',
    curve: Object.freeze({ base: 0.32, slopePerDay: 0.022, ceiling: 1 }),
  },
]);

/** Weights for bunker attraction → roughly 0..0.45 with typical softcap gold. */
const ATTRACTION_WEIGHTS = Object.freeze({
  populationMax: 0.35,
  builtRoomsMax: 0.25,
  goldMax: 0.1,
  builtRoomsDenom: 16,
  goldSoftcap: 200,
});

class DynamicDifficultyError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'DynamicDifficultyError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new DynamicDifficultyError(code, message, details);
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

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function defaultCurveFor(id) {
  for (let i = 0; i < DEFAULT_PROFILES.length; i += 1) {
    if (DEFAULT_PROFILES[i].id === id) return DEFAULT_PROFILES[i].curve;
  }
  return null;
}

function normalizeCurve(raw, label) {
  assertPlainObject(raw, label);
  const base = raw.base;
  const slopePerDay = raw.slopePerDay;
  const ceiling = raw.ceiling;
  if (typeof base !== 'number' || !Number.isFinite(base) || base < 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.base must be a non-negative finite number`);
  }
  if (typeof slopePerDay !== 'number' || !Number.isFinite(slopePerDay) || slopePerDay < 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.slopePerDay must be a non-negative finite number`);
  }
  if (typeof ceiling !== 'number' || !Number.isFinite(ceiling) || ceiling <= 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.ceiling must be a positive finite number`);
  }
  if (ceiling < base) {
    fail(ERROR_CODES.INVALID_TABLE, `${label}.ceiling must be at least base`);
  }
  return { base, slopePerDay, ceiling };
}

function normalizeProfile(raw, index) {
  assertPlainObject(raw, `profiles[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `profiles[${index}].id must be a non-empty string`);
  }
  const fallback = defaultCurveFor(raw.id);
  const curveSource = raw.curve === undefined ? fallback : raw.curve;
  if (curveSource == null) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.curve must be a plain object`);
  }
  return { id: raw.id, curve: normalizeCurve(curveSource, `${raw.id}.curve`) };
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({
      includedInSliceA: false,
      ticksPerDay: 24,
      tickDurationHours: 1,
      appliesAfterTutorial: true,
    });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'dynamic difficulty stubs are not in Slice A');
  }
  if (table.appliesAfterTutorial === false) {
    fail(ERROR_CODES.INVALID_TABLE, 'dynamic difficulty applies after the tutorial');
  }
  const ticksPerDay = table.ticksPerDay === undefined ? 24 : table.ticksPerDay;
  const tickDurationHours = table.tickDurationHours === undefined ? 1 : table.tickDurationHours;
  if (!Number.isInteger(ticksPerDay) || ticksPerDay < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'ticksPerDay must be a positive integer');
  }
  if (!Number.isInteger(tickDurationHours) || tickDurationHours < 1) {
    fail(ERROR_CODES.INVALID_TABLE, 'tickDurationHours must be a positive integer');
  }

  const rawProfiles = Array.isArray(table.profiles) && table.profiles.length > 0
    ? table.profiles
    : DEFAULT_PROFILES;
  const profiles = {};
  const profileIds = [];
  for (let i = 0; i < rawProfiles.length; i += 1) {
    const profile = normalizeProfile(rawProfiles[i], i);
    if (profiles[profile.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate profile ${profile.id}`);
    profiles[profile.id] = profile;
    profileIds.push(profile.id);
  }
  for (let i = 0; i < REQUIRED_PROFILES.length; i += 1) {
    const id = REQUIRED_PROFILES[i];
    if (!profiles[id]) fail(ERROR_CODES.INVALID_TABLE, `missing difficulty profile ${id}`);
  }

  return { ticksPerDay, tickDurationHours, profiles, profileIds };
}

function bandIdAt(pressure) {
  if (pressure >= 0.75) return 'critical';
  if (pressure >= 0.5) return 'elevated';
  if (pressure >= 0.25) return 'watch';
  return 'quiet';
}

function modifiersFor(bandId) {
  const modifiers = {};
  const tags = [];
  for (let i = 0; i < MODIFIER_KINDS.length; i += 1) {
    const kind = MODIFIER_KINDS[i];
    const tag = `${MODIFIER_TAG_PREFIX[kind]}.${bandId}`;
    modifiers[kind] = tag;
    tags.push(tag);
  }
  return { modifiers, tags };
}

function clamp01(value) {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Pure bunker attraction score from population, built rooms, and gold.
 * Theoretical max is 0.7; with gold softcap typical strong bunkers land near ~0.45–0.6.
 *
 * @param {{ population?: number, capacity?: number, builtRoomCount?: number, gold?: number }} input
 * @returns {number}
 */
function attractionOf(input) {
  assertPlainObject(input, 'attraction', ERROR_CODES.INVALID_PRESSURE);
  const population = input.population === undefined ? 0 : input.population;
  const capacity = input.capacity === undefined ? 100 : input.capacity;
  const builtRoomCount = input.builtRoomCount === undefined ? 0 : input.builtRoomCount;
  const gold = input.gold === undefined ? 0 : input.gold;
  if (typeof population !== 'number' || !Number.isFinite(population) || population < 0) {
    fail(ERROR_CODES.INVALID_PRESSURE, 'attraction.population must be a non-negative finite number');
  }
  if (typeof capacity !== 'number' || !Number.isFinite(capacity) || capacity <= 0) {
    fail(ERROR_CODES.INVALID_PRESSURE, 'attraction.capacity must be a positive finite number');
  }
  if (typeof builtRoomCount !== 'number' || !Number.isFinite(builtRoomCount) || builtRoomCount < 0) {
    fail(ERROR_CODES.INVALID_PRESSURE, 'attraction.builtRoomCount must be a non-negative finite number');
  }
  if (typeof gold !== 'number' || !Number.isFinite(gold) || gold < 0) {
    fail(ERROR_CODES.INVALID_PRESSURE, 'attraction.gold must be a non-negative finite number');
  }

  const popShare = ATTRACTION_WEIGHTS.populationMax * clamp01(population / capacity);
  const roomsShare = ATTRACTION_WEIGHTS.builtRoomsMax
    * clamp01(builtRoomCount / ATTRACTION_WEIGHTS.builtRoomsDenom);
  const goldRatio = gold <= 0 ? 0 : gold / (gold + ATTRACTION_WEIGHTS.goldSoftcap);
  const goldShare = ATTRACTION_WEIGHTS.goldMax * goldRatio;
  return round4(popShare + roomsShare + goldShare);
}

function hasBunkerStats(input) {
  return input.population !== undefined
    || input.capacity !== undefined
    || input.builtRoomCount !== undefined
    || input.gold !== undefined;
}

function resolveAttraction(input) {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) return 0;
  if (typeof input.attraction === 'number') {
    if (!Number.isFinite(input.attraction) || input.attraction < 0) {
      fail(ERROR_CODES.INVALID_PRESSURE, 'attraction must be a non-negative finite number');
    }
    return round4(input.attraction);
  }
  if (!hasBunkerStats(input)) return 0;
  return attractionOf(input);
}

function timePressureValue(curve, tick, ticksPerDay) {
  const days = tick / ticksPerDay;
  return round4(curve.base + curve.slopePerDay * days);
}

function pressureValue(curve, tick, ticksPerDay, attraction) {
  const timePressure = timePressureValue(curve, tick, ticksPerDay);
  const added = attraction > 0 ? timePressure + attraction : timePressure;
  const capped = added > curve.ceiling ? curve.ceiling : added;
  return round4(capped);
}

function dayOf(tick, ticksPerDay) {
  return Math.floor(tick / ticksPerDay);
}

function copyPressure(state) {
  assertPlainObject(state, 'pressure', ERROR_CODES.INVALID_PRESSURE);
  if (!Number.isInteger(state.tick) || state.tick < 0) {
    fail(ERROR_CODES.INVALID_PRESSURE, 'pressure.tick must be a non-negative integer');
  }
  if (typeof state.profileId !== 'string' || state.profileId.trim() === '') {
    fail(ERROR_CODES.UNKNOWN_PROFILE, 'pressure.profileId must be a non-empty string');
  }
  return {
    tick: state.tick,
    profileId: state.profileId,
    postTutorial: state.postTutorial === true,
    events: [],
  };
}

function snapshot(next, catalog, attraction) {
  const profile = catalog.profiles[next.profileId];
  const attractionScore = attraction > 0 ? round4(attraction) : 0;
  const timePressure = timePressureValue(profile.curve, next.tick, catalog.ticksPerDay);
  const pressure = pressureValue(profile.curve, next.tick, catalog.ticksPerDay, attractionScore);
  const bandId = bandIdAt(pressure);
  const mods = modifiersFor(bandId);
  return freezeDeep({
    tick: next.tick,
    day: dayOf(next.tick, catalog.ticksPerDay),
    profileId: next.profileId,
    postTutorial: next.postTutorial === true,
    timePressure: round4(timePressure > profile.curve.ceiling ? profile.curve.ceiling : timePressure),
    attraction: attractionScore,
    pressure,
    bandId,
    modifiers: mods.modifiers,
    tags: mods.tags,
    appliedToKernel: false,
    events: clonePlain(next.events),
  });
}

/**
 * @param {object} [table] optional clock / curve table
 */
function createDynamicDifficultyRules(table) {
  const catalog = normalizeTable(table);

  function requireProfile(profileId) {
    if (typeof profileId !== 'string' || profileId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_PROFILE, 'profileId must be a non-empty string');
    }
    const profile = catalog.profiles[profileId];
    if (!profile) {
      fail(ERROR_CODES.UNKNOWN_PROFILE, `unknown difficulty profile ${profileId}`, { profileId });
    }
    return profile;
  }

  function requirePostTutorial(state) {
    if (state.postTutorial !== true) {
      fail(ERROR_CODES.TUTORIAL_INCOMPLETE, 'dynamic difficulty applies after the tutorial');
    }
  }

  function createPressure(input) {
    assertPlainObject(input, 'pressure', ERROR_CODES.INVALID_PRESSURE);
    if (input.postTutorial !== true) {
      fail(ERROR_CODES.TUTORIAL_INCOMPLETE, 'dynamic difficulty applies after the tutorial');
    }
    const profile = requireProfile(input.profileId);
    const tick = input.tick === undefined ? 0 : input.tick;
    if (!Number.isInteger(tick) || tick < 0) {
      fail(ERROR_CODES.INVALID_PRESSURE, 'pressure.tick must be a non-negative integer');
    }
    const attraction = resolveAttraction(input);
    return snapshot({
      tick,
      profileId: profile.id,
      postTutorial: true,
      events: [],
    }, catalog, attraction);
  }

  function setProfile(state, profileId, input) {
    const next = copyPressure(state);
    requirePostTutorial(next);
    const profile = requireProfile(profileId);
    next.profileId = profile.id;
    next.events = [{
      type: 'difficulty-profile-set',
      profileId: profile.id,
      tick: next.tick,
      appliedToKernel: false,
    }];
    return snapshot(next, catalog, resolveAttraction(input));
  }

  function advancePressure(state, input) {
    const next = copyPressure(state);
    requirePostTutorial(next);
    requireProfile(next.profileId);
    assertPlainObject(input, 'advance', ERROR_CODES.INVALID_PRESSURE);
    const ticks = input.ticks;
    if (!Number.isInteger(ticks) || ticks < 1) {
      fail(ERROR_CODES.INVALID_TICKS, 'ticks must be a positive integer', { ticks });
    }
    next.tick += ticks;
    const attraction = resolveAttraction(input);
    const preview = snapshot(next, catalog, attraction);
    next.events = [{
      type: 'pressure-advanced',
      tick: preview.tick,
      day: preview.day,
      profileId: preview.profileId,
      pressure: preview.pressure,
      bandId: preview.bandId,
      attraction: preview.attraction,
      appliedToKernel: false,
    }];
    return snapshot(next, catalog, attraction);
  }

  function currentPressure(state, input) {
    const next = copyPressure(state);
    requirePostTutorial(next);
    requireProfile(next.profileId);
    return snapshot(next, catalog, resolveAttraction(input));
  }

  function currentModifiers(state, input) {
    const now = currentPressure(state, input);
    return freezeDeep({
      profileId: now.profileId,
      bandId: now.bandId,
      modifiers: clonePlain(now.modifiers),
      tags: clonePlain(now.tags),
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    postTutorial: true,
    bunkerStrength: true,
    recoveryWindows: false,
    ticksPerDay: catalog.ticksPerDay,
    tickDurationHours: catalog.tickDurationHours,
    profileIds: REQUIRED_PROFILES.slice(),
    bandIds: BAND_IDS.slice(),
    modifierKinds: MODIFIER_KINDS.slice(),
    attractionWeights: freezeDeep(clonePlain(ATTRACTION_WEIGHTS)),
    attractionOf,
    createPressure,
    setProfile,
    advancePressure,
    currentPressure,
    currentModifiers,
    curveOf(profileId) {
      const profile = requireProfile(profileId);
      return freezeDeep(clonePlain(profile.curve));
    },
  });
}

module.exports = {
  ERROR_CODES,
  REQUIRED_PROFILES,
  MODIFIER_KINDS,
  BAND_IDS,
  DEFAULT_PROFILES,
  ATTRACTION_WEIGHTS,
  DynamicDifficultyError,
  attractionOf,
  createDynamicDifficultyRules,
};
