'use strict';

/**
 * The Last 100 morale / wellbeing stubs (after Slice A).
 *
 * A ward holds a 0..100 mood meter. applyEvent tags (overwork, feast,
 * raid-scare) shift the meter across bands. Those tags are not applied
 * to the kernel. Not a clinical psychology model.
 */

const ERROR_CODES = Object.freeze({
  INVALID_TABLE: 'invalid-table',
  INVALID_WARD: 'invalid-ward',
  INVALID_MOOD: 'invalid-mood',
  UNKNOWN_EVENT: 'unknown-event',
  SLICE_A_FORBIDDEN: 'slice-a-forbidden',
});

const BAND_IDS = Object.freeze(['crushed', 'strained', 'steady', 'hopeful', 'buoyant']);

const DEFAULT_THRESHOLDS = Object.freeze({
  crushed: 0,
  strained: 20,
  steady: 40,
  hopeful: 60,
  buoyant: 80,
});

const DEFAULT_EVENTS = Object.freeze([
  {
    id: 'overwork',
    delta: -15,
    tags: Object.freeze(['morale.overwork']),
  },
  {
    id: 'feast',
    delta: 20,
    tags: Object.freeze(['morale.feast']),
  },
  {
    id: 'raid-scare',
    delta: -25,
    tags: Object.freeze(['morale.raid-scare']),
  },
]);

class MoraleError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {object} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'MoraleError';
    this.code = code;
    this.details = details;
  }
}

function fail(code, message, details) {
  throw new MoraleError(code, message, details);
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

function clampMood(mood) {
  if (mood < 0) return 0;
  if (mood > 100) return 100;
  return mood;
}

function bandAt(mood, thresholds) {
  if (mood >= thresholds.buoyant) return 'buoyant';
  if (mood >= thresholds.hopeful) return 'hopeful';
  if (mood >= thresholds.steady) return 'steady';
  if (mood >= thresholds.strained) return 'strained';
  return 'crushed';
}

function effectsFor(bandId) {
  return [`morale.${bandId}`];
}

function normalizeThresholds(raw) {
  const source = raw === undefined ? DEFAULT_THRESHOLDS : raw;
  assertPlainObject(source, 'thresholds');
  const crushed = source.crushed === undefined ? DEFAULT_THRESHOLDS.crushed : source.crushed;
  const strained = source.strained === undefined ? DEFAULT_THRESHOLDS.strained : source.strained;
  const steady = source.steady === undefined ? DEFAULT_THRESHOLDS.steady : source.steady;
  const hopeful = source.hopeful === undefined ? DEFAULT_THRESHOLDS.hopeful : source.hopeful;
  const buoyant = source.buoyant === undefined ? DEFAULT_THRESHOLDS.buoyant : source.buoyant;
  if (!Number.isInteger(crushed) || crushed !== 0) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.crushed must be 0');
  }
  if (!Number.isInteger(strained) || strained <= crushed) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.strained must be greater than crushed');
  }
  if (!Number.isInteger(steady) || steady <= strained) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.steady must be greater than strained');
  }
  if (!Number.isInteger(hopeful) || hopeful <= steady) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.hopeful must be greater than steady');
  }
  if (!Number.isInteger(buoyant) || buoyant <= hopeful || buoyant > 100) {
    fail(ERROR_CODES.INVALID_TABLE, 'thresholds.buoyant must be greater than hopeful and at most 100');
  }
  return { crushed, strained, steady, hopeful, buoyant };
}

function normalizeEvent(raw, index) {
  assertPlainObject(raw, `events[${index}]`);
  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    fail(ERROR_CODES.INVALID_TABLE, `events[${index}].id must be a non-empty string`);
  }
  if (!Number.isInteger(raw.delta) || raw.delta === 0) {
    fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.delta must be a non-zero integer`);
  }
  const tags = Array.isArray(raw.tags) ? raw.tags.slice() : [`morale.${raw.id}`];
  for (let i = 0; i < tags.length; i += 1) {
    if (typeof tags[i] !== 'string' || tags[i].trim() === '') {
      fail(ERROR_CODES.INVALID_TABLE, `${raw.id}.tags must be string tags`);
    }
  }
  return { id: raw.id, delta: raw.delta, tags };
}

function normalizeTable(table) {
  if (table === undefined) {
    return normalizeTable({ includedInSliceA: false, startingMood: 50 });
  }
  assertPlainObject(table, 'table');
  if (table.includedInSliceA === true) {
    fail(ERROR_CODES.SLICE_A_FORBIDDEN, 'morale stubs are not in Slice A');
  }
  const startingMood = table.startingMood === undefined ? 50 : table.startingMood;
  if (!Number.isInteger(startingMood) || startingMood < 0 || startingMood > 100) {
    fail(ERROR_CODES.INVALID_TABLE, 'startingMood must be an integer from 0 to 100');
  }
  const rawEvents = Array.isArray(table.events) && table.events.length > 0
    ? table.events
    : DEFAULT_EVENTS;
  const events = [];
  const eventsById = {};
  for (let i = 0; i < rawEvents.length; i += 1) {
    const event = normalizeEvent(rawEvents[i], i);
    if (eventsById[event.id]) fail(ERROR_CODES.INVALID_TABLE, `duplicate event ${event.id}`);
    events.push(event);
    eventsById[event.id] = event;
  }
  return {
    startingMood,
    thresholds: normalizeThresholds(table.thresholds),
    events,
    eventsById,
  };
}

function copyWard(ward) {
  assertPlainObject(ward, 'ward', ERROR_CODES.INVALID_WARD);
  if (!Number.isInteger(ward.mood) || ward.mood < 0 || ward.mood > 100) {
    fail(ERROR_CODES.INVALID_WARD, 'ward.mood must be an integer from 0 to 100');
  }
  return {
    mood: ward.mood,
    bandId: ward.bandId,
    events: [],
  };
}

function snapshot(next, catalog) {
  const bandId = bandAt(next.mood, catalog.thresholds);
  return freezeDeep({
    mood: next.mood,
    bandId,
    tags: effectsFor(bandId),
    appliedToKernel: false,
    events: clonePlain(next.events),
  });
}

/**
 * @param {object} [table] optional mood / event table
 */
function createMoraleRules(table) {
  const catalog = normalizeTable(table);

  function requireEvent(eventId) {
    if (typeof eventId !== 'string' || eventId.trim() === '') {
      fail(ERROR_CODES.UNKNOWN_EVENT, 'eventId must be a non-empty string');
    }
    const event = catalog.eventsById[eventId];
    if (!event) fail(ERROR_CODES.UNKNOWN_EVENT, `unknown event ${eventId}`, { eventId });
    return event;
  }

  function createWard(input) {
    const source = input === undefined ? {} : input;
    assertPlainObject(source, 'ward', ERROR_CODES.INVALID_WARD);
    const mood = source.mood === undefined ? catalog.startingMood : source.mood;
    if (!Number.isInteger(mood) || mood < 0 || mood > 100) {
      fail(ERROR_CODES.INVALID_MOOD, 'mood must be an integer from 0 to 100');
    }
    return snapshot({
      mood,
      events: [],
    }, catalog);
  }

  function applyEvent(ward, input) {
    const next = copyWard(ward);
    const eventId = typeof input === 'string' ? input : input && input.eventId;
    const event = requireEvent(eventId);
    const previousMood = next.mood;
    const previousBand = bandAt(previousMood, catalog.thresholds);
    next.mood = clampMood(next.mood + event.delta);
    const bandId = bandAt(next.mood, catalog.thresholds);
    next.events = [{
      type: previousBand === bandId ? 'morale-shifted' : 'morale-band-changed',
      eventId: event.id,
      delta: event.delta,
      mood: next.mood,
      previousMood,
      bandId,
      previousBandId: previousBand,
      tags: event.tags.slice(),
      appliedToKernel: false,
    }];
    return snapshot(next, catalog);
  }

  function currentMood(ward) {
    const next = copyWard(ward);
    return freezeDeep({
      mood: next.mood,
      bandId: bandAt(next.mood, catalog.thresholds),
      tags: effectsFor(bandAt(next.mood, catalog.thresholds)),
      appliedToKernel: false,
    });
  }

  return freezeDeep({
    notInSliceA: true,
    includedInSliceA: false,
    optionalSlice: true,
    appliedToKernel: false,
    clinicalPsychology: false,
    startingMood: catalog.startingMood,
    eventIds: catalog.events.map((item) => item.id),
    bandIds: BAND_IDS.slice(),
    thresholds: clonePlain(catalog.thresholds),
    createWard,
    applyEvent,
    currentMood,
    eventOf(eventId) {
      return freezeDeep(clonePlain(requireEvent(eventId)));
    },
  });
}

module.exports = {
  ERROR_CODES,
  BAND_IDS,
  DEFAULT_EVENTS,
  DEFAULT_THRESHOLDS,
  MoraleError,
  createMoraleRules,
};
